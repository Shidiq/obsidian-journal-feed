import { App, Component, MarkdownRenderer, MarkdownView, TFile, WorkspaceLeaf, WorkspaceSplit } from "obsidian";
import { findAgendaRange } from "./agendaBlock";

/**
 * One day section in the feed: header + an embedded markdown editor bound to
 * the day's file. All semi-private API usage (detached WorkspaceSplit
 * construction) is contained here; if it breaks on a future Obsidian update
 * the section degrades to a read-only render instead of crashing the view.
 */
export class EmbeddedDay {
	leaf: WorkspaceLeaf | null = null;
	private fallback: Component | null = null;
	private editorInfo: MarkdownView | null = null;

	constructor(private readonly app: App, readonly sectionEl: HTMLElement, readonly path: string) {}

	async mount(host: HTMLElement, file: TFile): Promise<void> {
		const { app } = this;
		try {
			// The split is detached: never part of the workspace layout, so it is
			// not persisted to workspace.json and never appears as a tab.
			const split = new (WorkspaceSplit as unknown as new (ws: unknown, dir: string) => WorkspaceSplit)(
				app.workspace,
				"vertical"
			);
			const leaf = app.workspace.createLeafInParent(split, 0);
			this.leaf = leaf;
			const containerEl: HTMLElement =
				(split as unknown as { containerEl?: HTMLElement }).containerEl ??
				(leaf as unknown as { containerEl: HTMLElement }).containerEl;
			host.appendChild(containerEl);
			await leaf.openFile(file, { active: false, state: { mode: "source" } });
		} catch (e) {
			console.error("journal-feed: embedded editor failed, falling back to read-only render", e);
			this.leaf?.detach();
			this.leaf = null;
			host.empty();
			const comp = new Component();
			comp.load();
			this.fallback = comp;
			const el = host.createDiv({ cls: "jf-fallback" });
			const text = await app.vault.cachedRead(file);
			const agenda = findAgendaRange(text);
			const shown = agenda ? text.slice(0, agenda.from) + text.slice(agenda.to) : text;
			await MarkdownRenderer.render(app, shown, el, file.path, comp);
		}
	}

	/** Point editor commands and the mobile toolbar at this day. */
	activate(): void {
		const view = this.leaf?.view;
		if (!(view instanceof MarkdownView)) return;
		// Obsidian ignores a MarkdownView here, as it expects one to be in the active leaf. This hides its class.
		this.editorInfo ??= new Proxy(view, { getPrototypeOf: () => Object.prototype });
		this.app.workspace.activeEditor = this.editorInfo;
	}

	/** Write unsaved edits to disk. Does nothing if there are none. */
	async save(): Promise<void> {
		const view = this.leaf?.view;
		if (view instanceof MarkdownView) await view.save();
	}

	/** Resolves once unsaved edits are on disk. */
	async destroy(): Promise<void> {
		const { leaf } = this;
		this.leaf = null;
		if (this.editorInfo && this.app.workspace.activeEditor === this.editorInfo) this.app.workspace.activeEditor = null;
		this.fallback?.unload();
		this.fallback = null;
		this.sectionEl.remove();
		// Emptied first, or every day would land in "Undo close tab".
		await leaf?.setViewState({ type: "empty" });
		leaf?.detach();
	}
}
