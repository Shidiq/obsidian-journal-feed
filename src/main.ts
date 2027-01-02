import { MarkdownView, Plugin, WorkspaceLeaf, editorInfoField } from "obsidian";
import { hideAgenda } from "./agendaBlock";
import { GalleryView, VIEW_TYPE_GALLERY } from "./GalleryView";
import { JournalView, VIEW_TYPE_JOURNAL } from "./JournalView";
import { ensureTodayNote } from "./journalFiles";
import { DEFAULT_SETTINGS, JournalFeedSettings, JournalFeedSettingTab } from "./settings";

export default class JournalFeedPlugin extends Plugin {
	settings!: JournalFeedSettings;

	private settingsChanged = false;

	async onload(): Promise<void> {
		await this.loadSettings();

		this.registerView(VIEW_TYPE_JOURNAL, (leaf) => new JournalView(leaf, this));
		this.registerView(VIEW_TYPE_GALLERY, (leaf) => new GalleryView(leaf, this));

		// Obsidian marks text it loads from disk as "set".
		this.registerEditorExtension(
			hideAgenda(
				(state) => {
					const info = state.field(editorInfoField, false);
					return info instanceof MarkdownView && !!info.containerEl.closest(".journal-feed");
				},
				(tr) => tr.isUserEvent("set")
			)
		);

		this.addRibbonIcon("calendar-days", "Open journal feed", () => this.activateView(VIEW_TYPE_JOURNAL));

		this.addCommand({
			id: "open-journal-feed",
			name: "Open journal feed",
			callback: () => this.activateView(VIEW_TYPE_JOURNAL),
		});

		this.addCommand({
			id: "open-journal-gallery",
			name: "Open journal gallery",
			callback: () => this.activateView(VIEW_TYPE_GALLERY),
		});

		this.addCommand({
			id: "open-todays-daily-note",
			name: "Open today's daily note",
			callback: async () => {
				const file = await ensureTodayNote(this.app, this.settings);
				await this.app.workspace.getLeaf("tab").openFile(file);
			},
		});

		this.addSettingTab(new JournalFeedSettingTab(this.app, this));
	}

	async activateView(type: string): Promise<void> {
		const { workspace } = this.app;
		let leaf: WorkspaceLeaf | null = null;
		const existing = workspace.getLeavesOfType(type);
		if (existing.length > 0) {
			leaf = existing[0];
		} else {
			leaf = workspace.getLeaf("tab");
			await leaf.setViewState({ type, active: true });
		}
		workspace.revealLeaf(leaf);
	}

	async loadSettings(): Promise<void> {
		this.settings = Object.assign({}, DEFAULT_SETTINGS, await this.loadData());
	}

	async saveSettings(): Promise<void> {
		this.settingsChanged = true;
		await this.saveData(this.settings);
	}

	/** Rebuild open views if a setting changed since the last call. */
	applySettings(): void {
		if (!this.settingsChanged) return;
		this.settingsChanged = false;
		for (const leaf of this.app.workspace.getLeavesOfType(VIEW_TYPE_JOURNAL)) {
			if (leaf.view instanceof JournalView) void leaf.view.fullRefresh();
		}
		for (const leaf of this.app.workspace.getLeavesOfType(VIEW_TYPE_GALLERY)) {
			if (leaf.view instanceof GalleryView) leaf.view.refresh();
		}
	}
}
