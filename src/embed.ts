import { App, Component, MarkdownRenderer, TFile, WorkspaceLeaf, WorkspaceSplit } from "obsidian";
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

	constructor(readonly sectionEl: HTMLElement, readonly path: string) {}

	async mount(app: App, host: HTMLElement, file: TFile): Promise<void> {
		try {
			// The split is detached: never part of the workspace layout, so it is
			// not persisted to workspace.json and never appears as a tab.
			const split = new (WorkspaceSplit as unknown as new (ws: unknown, dir: string) => WorkspaceSplit)(
				app.workspace,
				"vertical"
			);
			const leaf = app.workspace.createLeafInParent(split, 0);
			const containerEl: HTMLElement =
				(split as unknown as { containerEl?: HTMLElement }).containerEl ??
				(leaf as unknown as { containerEl: HTMLElement }).containerEl;
			host.appendChild(containerEl);
			await leaf.openFile(file, { active: false, state: { mode: "source" } });
			this.leaf = leaf;
		} catch (e) {
			console.error("journal-feed: embedded editor failed, falling back to read-only render", e);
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

	destroy(): void {
		this.leaf?.detach();
		this.leaf = null;
		this.fallback?.unload();
		this.fallback = null;
		this.sectionEl.remove();
	}
}
