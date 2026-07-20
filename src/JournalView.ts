import { ItemView, TFile, WorkspaceLeaf, debounce } from "obsidian";
import { EmbeddedDay } from "./embed";
import { ensureTodayNote, isJournalPath, listJournalFiles, moment, parseJournalDate, todayPath } from "./journalFiles";
import type JournalFeedPlugin from "./main";

export const VIEW_TYPE_JOURNAL = "journal-feed-view";

export class JournalView extends ItemView {
	plugin: JournalFeedPlugin;

	private files: TFile[] = [];
	private sections: Map<string, EmbeddedDay> = new Map();
	private feedEl!: HTMLElement;
	private sentinelEl!: HTMLElement;
	private observer: IntersectionObserver | null = null;
	private isLoading = false;
	private currentTodayPath = "";

	private debouncedRefresh = debounce(() => void this.softRefresh(), 400, true);

	constructor(leaf: WorkspaceLeaf, plugin: JournalFeedPlugin) {
		super(leaf);
		this.plugin = plugin;
	}

	getViewType(): string {
		return VIEW_TYPE_JOURNAL;
	}

	getDisplayText(): string {
		return "Journal";
	}

	getIcon(): string {
		return "calendar-days";
	}

	async onOpen(): Promise<void> {
		this.contentEl.addClass("journal-feed");

		this.registerEvent(this.app.vault.on("create", (f) => this.maybeRefresh(f.path)));
		this.registerEvent(this.app.vault.on("delete", (f) => this.maybeRefresh(f.path)));
		this.registerEvent(
			this.app.vault.on("rename", (f, oldPath) => {
				this.maybeRefresh(f.path);
				this.maybeRefresh(oldPath);
			})
		);

		// Route focus to the embedded editor under the cursor so commands,
		// checkboxes and link clicks target the right file.
		this.registerDomEvent(this.contentEl, "focusin", (evt) => {
			const sectionEl = (evt.target as HTMLElement).closest?.(".jf-day");
			if (!sectionEl) return;
			for (const section of this.sections.values()) {
				if (section.sectionEl === sectionEl && section.leaf) {
					this.app.workspace.setActiveLeaf(section.leaf, { focus: false });
					break;
				}
			}
		});

		// Midnight rollover: when the date changes, rebuild so the new day appears on top.
		this.registerInterval(
			window.setInterval(() => {
				if (todayPath(this.plugin.settings) !== this.currentTodayPath) void this.fullRefresh();
			}, 60_000)
		);

		await this.fullRefresh();
	}

	async onClose(): Promise<void> {
		this.observer?.disconnect();
		this.observer = null;
		for (const section of this.sections.values()) section.destroy();
		this.sections.clear();
	}

	async fullRefresh(): Promise<void> {
		this.observer?.disconnect();
		for (const section of this.sections.values()) section.destroy();
		this.sections.clear();
		this.contentEl.empty();

		this.currentTodayPath = todayPath(this.plugin.settings);
		await ensureTodayNote(this.app, this.plugin.settings);
		this.files = listJournalFiles(this.app, this.plugin.settings);

		this.feedEl = this.contentEl.createDiv({ cls: "jf-feed" });
		this.sentinelEl = this.contentEl.createDiv({ cls: "jf-sentinel" });

		this.observer = new IntersectionObserver(
			(entries) => {
				if (entries.some((e) => e.isIntersecting)) void this.renderNextBatch();
			},
			{ root: this.contentEl, rootMargin: "600px" }
		);
		this.observer.observe(this.sentinelEl);

		await this.renderNextBatch();
	}

	/** Rendered sections always form a prefix of `this.files` (newest first). */
	private async renderNextBatch(): Promise<void> {
		if (this.isLoading) return;
		this.isLoading = true;
		try {
			let added = 0;
			for (const file of this.files) {
				if (this.sections.has(file.path)) continue;
				if (added >= this.plugin.settings.daysPerBatch) break;
				const sectionEl = this.feedEl.createDiv({ cls: "jf-day" });
				await this.mountSection(file, sectionEl);
				added++;
			}
			this.updateSentinel();
		} finally {
			this.isLoading = false;
		}
	}

	private async mountSection(file: TFile, sectionEl: HTMLElement): Promise<void> {
		const settings = this.plugin.settings;
		const header = sectionEl.createEl("h3", { cls: "jf-day-header" });
		const date = parseJournalDate(file.basename, settings);
		const diff = date ? moment().startOf("day").diff(date.clone().startOf("day"), "days") : NaN;
		const label = diff === 0 ? "Today" : diff === 1 ? "Yesterday" : date ? date.format(settings.headerFormat) : file.basename;
		header.createSpan({ text: label });
		if (date && (diff === 0 || diff === 1)) {
			header.createSpan({ cls: "jf-day-sub", text: date.format(settings.headerFormat) });
		}
		header.setAttribute("aria-label", "Open in its own tab");
		header.addEventListener("click", () => void this.app.workspace.getLeaf("tab").openFile(file));

		const bodyEl = sectionEl.createDiv({ cls: "jf-day-body" });
		const section = new EmbeddedDay(sectionEl, file.path);
		this.sections.set(file.path, section);
		await section.mount(this.app, bodyEl, file);
	}

	private updateSentinel(): void {
		const allRendered = this.files.every((f) => this.sections.has(f.path));
		this.sentinelEl.toggleClass("jf-sentinel-done", allRendered);
		this.sentinelEl.setText(allRendered ? "— end of journal —" : "");
		if (!allRendered && this.observer) {
			// Observer callbacks only fire on intersection *changes*; if the
			// sentinel never left the viewport (short feed, or new files arrived)
			// re-observing re-delivers the current state and keeps loading.
			this.observer.unobserve(this.sentinelEl);
			this.observer.observe(this.sentinelEl);
		}
	}

	private maybeRefresh(path: string): void {
		if (isJournalPath(path, this.plugin.settings)) this.debouncedRefresh();
	}

	/**
	 * Reconcile the feed with the vault without a full rebuild: drop sections
	 * whose file vanished, insert files that appeared inside the already
	 * rendered date range. Content edits need no action — embedded editors are
	 * live views of their files.
	 */
	private async softRefresh(): Promise<void> {
		this.files = listJournalFiles(this.app, this.plugin.settings);
		const newPaths = new Set(this.files.map((f) => f.path));

		for (const [path, section] of [...this.sections]) {
			if (!newPaths.has(path)) {
				section.destroy();
				this.sections.delete(path);
			}
		}

		// suffixRendered[i] = some file at index >= i is already rendered.
		const suffixRendered: boolean[] = new Array(this.files.length + 1).fill(false);
		for (let i = this.files.length - 1; i >= 0; i--) {
			suffixRendered[i] = suffixRendered[i + 1] || this.sections.has(this.files[i].path);
		}

		let anchorEl: HTMLElement | null = null;
		for (let i = 0; i < this.files.length; i++) {
			const file = this.files[i];
			const existing = this.sections.get(file.path);
			if (existing) {
				anchorEl = existing.sectionEl;
				continue;
			}
			if (!suffixRendered[i + 1]) break; // reached the unrendered tail
			const sectionEl = createDiv({ cls: "jf-day" });
			if (anchorEl) anchorEl.insertAdjacentElement("afterend", sectionEl);
			else this.feedEl.insertAdjacentElement("afterbegin", sectionEl);
			await this.mountSection(file, sectionEl);
			anchorEl = sectionEl;
		}
		this.updateSentinel();
	}
}
