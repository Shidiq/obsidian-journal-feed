import { App, ButtonComponent, ExtraButtonComponent, ItemView, Menu, Modal, WorkspaceLeaf, debounce } from "obsidian";
import { listPictures, moment } from "./journalFiles";
import type JournalFeedPlugin from "./main";
import type { Picture } from "./pictures";

export const VIEW_TYPE_GALLERY = "journal-feed-gallery";

/** The pictures in the notes, newest first, grouped by month. */
export class GalleryView extends ItemView {
	private listEl!: HTMLElement;
	private choices: { button: ButtonComponent; showsAll: boolean }[] = [];
	private shown = "";

	private debouncedRefresh = debounce(() => this.refresh(), 400, true);

	constructor(leaf: WorkspaceLeaf, private readonly plugin: JournalFeedPlugin) {
		super(leaf);
	}

	getViewType(): string {
		return VIEW_TYPE_GALLERY;
	}

	getDisplayText(): string {
		return "Journal gallery";
	}

	getIcon(): string {
		return "images";
	}

	async onOpen(): Promise<void> {
		this.contentEl.addClass("jf-gallery");
		const choicesEl = this.contentEl.createDiv({ cls: "jf-choices" });
		this.addChoice(choicesEl, "Photos", false);
		this.addChoice(choicesEl, "All journal images", true);
		this.listEl = this.contentEl.createDiv();

		// "resolved" covers every change to notes and new files; the rest is for the pictures themselves.
		this.registerEvent(this.app.metadataCache.on("resolved", this.debouncedRefresh));
		this.registerEvent(this.app.vault.on("modify", this.debouncedRefresh));
		this.registerEvent(this.app.vault.on("rename", this.debouncedRefresh));
		this.registerEvent(this.app.vault.on("delete", this.debouncedRefresh));
		this.refresh();
	}

	async onClose(): Promise<void> {
		this.debouncedRefresh.cancel();
	}

	private addChoice(parent: HTMLElement, text: string, showsAll: boolean): void {
		const button = new ButtonComponent(parent).setButtonText(text).onClick(() => {
			this.plugin.settings.galleryShowsAll = showsAll;
			this.refresh();
			// Not saveSettings: the feed does not depend on this, so it need not rebuild.
			void this.plugin.saveData(this.plugin.settings);
		});
		this.choices.push({ button, showsAll });
	}

	refresh(): void {
		const { galleryShowsAll } = this.plugin.settings;
		const pictures = listPictures(this.app, this.plugin.settings);
		const state = JSON.stringify([
			galleryShowsAll,
			pictures.map((p) => [this.app.vault.getResourcePath(p.file), p.note.path, p.day]),
		]);
		if (state === this.shown) return;
		this.shown = state;

		for (const { button, showsAll } of this.choices) {
			button.buttonEl.toggleClass("mod-cta", showsAll === galleryShowsAll);
			button.buttonEl.setAttribute("aria-pressed", String(showsAll === galleryShowsAll));
		}

		// Swapped in one go, so the scroll position stays.
		const listEl = createDiv();
		if (pictures.length === 0) {
			listEl.createEl("p", {
				cls: "jf-gallery-empty",
				text: galleryShowsAll ? "No images in the journal yet." : "No photos from the Harian app yet.",
			});
		}
		let month: string | undefined;
		let gridEl = listEl;
		pictures.forEach((picture, index) => {
			const ofPicture = picture.day?.slice(0, 7) ?? "";
			if (ofPicture !== month) {
				month = ofPicture;
				listEl.createEl("h3", { text: month ? moment(month, "YYYY-MM").format("MMMM YYYY") : "No date" });
				gridEl = listEl.createDiv({ cls: "jf-grid" });
			}
			const thumbEl = gridEl.createEl("button", { cls: "jf-thumb" });
			createPicture(this.app, thumbEl, picture);
			thumbEl.addEventListener("click", () => new PictureModal(this.app, this.plugin, pictures, index).open());
		});
		this.listEl.replaceWith(listEl);
		this.listEl = listEl;
	}
}

function createPicture(app: App, parent: HTMLElement, { file }: Picture): void {
	parent.createEl("img", {
		attr: { loading: "lazy", decoding: "async", alt: file.basename, src: app.vault.getResourcePath(file) },
	});
}

/** One picture on the whole screen, with the others beside it. */
class PictureModal extends Modal {
	private stripEl!: HTMLElement;
	// The file menu can open a tab, which would stay hidden behind this.
	private readonly leafChange = this.app.workspace.on("active-leaf-change", () => this.close());

	constructor(
		app: App,
		private readonly plugin: JournalFeedPlugin,
		private readonly pictures: Picture[],
		private index: number
	) {
		super(app);
	}

	onOpen(): void {
		this.modalEl.addClass("jf-viewer");
		this.stripEl = this.contentEl.createDiv({ cls: "jf-strip" });
		for (const picture of this.pictures) createPicture(this.app, this.stripEl.createDiv({ cls: "jf-page" }), picture);

		const barEl = this.contentEl.createDiv({ cls: "jf-viewer-bar" });
		const previous = new ExtraButtonComponent(barEl).setIcon("chevron-left").setTooltip("Previous").onClick(() => this.show(this.index - 1));
		const next = new ExtraButtonComponent(barEl).setIcon("chevron-right").setTooltip("Next").onClick(() => this.show(this.index + 1));
		new ButtonComponent(barEl)
			.setButtonText("Open note")
			.onClick(() => void this.app.workspace.getLeaf("tab").openFile(this.pictures[this.index].note));
		// Obsidian's own file menu, which has "Share" on phones and "Reveal in Finder" on a Mac.
		new ButtonComponent(barEl)
			.setIcon("more-horizontal")
			.setTooltip("More options")
			.onClick((evt) => {
				const menu = new Menu();
				this.app.workspace.trigger("file-menu", menu, this.pictures[this.index].file, "journal-feed-gallery");
				menu.showAtMouseEvent(evt);
			});

		const update = () => {
			const { day, note } = this.pictures[this.index];
			this.setTitle(day ? moment(day, "YYYY-MM-DD").format(this.plugin.settings.headerFormat) : note.basename);
			previous.setDisabled(this.index === 0);
			next.setDisabled(this.index === this.pictures.length - 1);
		};
		this.stripEl.addEventListener("scroll", () => {
			this.index = Math.round(this.stripEl.scrollLeft / this.stripEl.clientWidth);
			update();
		});
		this.scope.register([], "ArrowLeft", () => this.show(this.index - 1));
		this.scope.register([], "ArrowRight", () => this.show(this.index + 1));
		update();
		this.show(this.index);
	}

	onClose(): void {
		this.app.workspace.offref(this.leafChange);
		this.contentEl.empty();
	}

	/** Returns false, which tells a key scope that the key was handled. */
	private show(index: number): false {
		this.stripEl.scrollLeft = index * this.stripEl.clientWidth;
		return false;
	}
}
