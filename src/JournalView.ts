import { ItemView, Notice, TFile, WorkspaceLeaf, debounce } from "obsidian";
import { EmbeddedDay } from "./embed";
import { VIEW_TYPE_GALLERY } from "./GalleryView";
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
	private queue: Promise<void> = Promise.resolve();
	private closed = false;
	private currentTodayPath = "";

	private debouncedRefresh = debounce(() => void this.enqueue(() => this.softRefresh()), 400, true);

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
		this.addAction("images", "Open journal gallery", () => void this.plugin.activateView(VIEW_TYPE_GALLERY));

		this.registerEvent(this.app.vault.on("create", (f) => this.maybeRefresh(f.path)));
		this.registerEvent(this.app.vault.on("delete", (f) => this.maybeRefresh(f.path)));
		this.registerEvent(
			this.app.vault.on("rename", (f, oldPath) => {
				this.maybeRefresh(f.path);
				this.maybeRefresh(oldPath);
			})
		);

		// Route commands to the day being edited. Captured, so this runs before the
		// editor's own focus handler, which updates the mobile toolbar.
		this.registerDomEvent(
			this.contentEl,
			"focus",
			(evt) => {
				const sectionEl = (evt.target as HTMLElement).closest(".jf-day");
				const section = [...this.sections.values()].find((s) => s.sectionEl === sectionEl);
				if (!section) return;
				// Activating a leaf resets the active editor, so do it first.
				this.app.workspace.setActiveLeaf(this.leaf, { focus: false });
				section.activate();
			},
			{ capture: true }
		);

		// Obsidian saves open editors when it quits or goes to the background,
		// but only those in the workspace layout.
		const doc = this.contentEl.doc;
		this.registerDomEvent(doc, "visibilitychange", () => {
			if (doc.visibilityState === "hidden") void this.saveSections();
		});
		this.registerEvent(this.app.workspace.on("quit", (tasks) => tasks.addPromise(this.saveSections())));

		// Midnight rollover: when the date changes, rebuild so the new day appears on top.
		this.registerInterval(
			window.setInterval(() => {
				if (todayPath(this.plugin.settings) !== this.currentTodayPath) void this.fullRefresh();
			}, 60_000)
		);

		await this.fullRefresh();
	}

	async onClose(): Promise<void> {
		this.closed = true;
		await this.queue;
		this.observer?.disconnect();
		this.observer = null;
		await this.destroySections();
	}

	/** Everything that changes the feed awaits file loads, so it runs one task at a time. */
	private enqueue(task: () => Promise<void>): Promise<void> {
		this.queue = this.queue
			.then(() => (this.closed ? undefined : task()))
			.catch((e) => console.error("journal-feed: could not update the feed", e));
		return this.queue;
	}

	private async saveSections(): Promise<void> {
		await Promise.all([...this.sections.values()].map((s) => s.save()));
	}

	private async destroySections(): Promise<void> {
		const sections = [...this.sections.values()];
		this.sections.clear();
		await Promise.all(sections.map((s) => s.destroy()));
	}

	fullRefresh(): Promise<void> {
		return this.enqueue(() => this.rebuild());
	}

	private async rebuild(): Promise<void> {
		this.observer?.disconnect();
		await this.destroySections();
		this.contentEl.empty();

		this.currentTodayPath = todayPath(this.plugin.settings);
		try {
			await ensureTodayNote(this.app, this.plugin.settings);
		} catch (e) {
			console.error("journal-feed: could not create today's note", e);
			new Notice(`Journal Feed could not create ${this.currentTodayPath}`);
		}
		this.files = listJournalFiles(this.app, this.plugin.settings);

		this.feedEl = this.contentEl.createDiv({ cls: "jf-feed" });
		this.sentinelEl = this.contentEl.createDiv({ cls: "jf-sentinel" });

		this.observer = new IntersectionObserver(
			(entries) => {
				if (!entries.some((e) => e.isIntersecting)) return;
				// updateSentinel observes it again once the batch is in.
				this.observer?.unobserve(this.sentinelEl);
				void this.enqueue(() => this.renderNextBatch());
			},
			{ root: this.contentEl, rootMargin: "600px" }
		);

		await this.renderNextBatch();
	}

	/** Rendered sections always form a prefix of `this.files` (newest first). */
	private async renderNextBatch(): Promise<void> {
		const batch = this.files.filter((f) => !this.sections.has(f.path)).slice(0, this.plugin.settings.daysPerBatch);
		await Promise.all(batch.map((file) => this.mountSection(file, this.feedEl.createDiv({ cls: "jf-day" }))));
		this.updateSentinel();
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
		const section = new EmbeddedDay(this.app, sectionEl, file.path);
		this.sections.set(file.path, section);
		await section.mount(bodyEl, file);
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
				this.sections.delete(path);
				await section.destroy();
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
