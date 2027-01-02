import { App, TFile, TFolder, getLinkpath, normalizePath, moment as obsidianMoment } from "obsidian";
import { arrangePictures, dayInNames, isPhoto, isPicture, type Picture } from "./pictures";
import type { JournalFeedSettings } from "./settings";

// Obsidian bundles moment, but its type re-export loses the call signature
// under esModuleInterop; restore it with a one-time cast.
export const moment = obsidianMoment as unknown as typeof import("moment");
export type Moment = ReturnType<typeof moment>;

export function journalFolderPath(settings: JournalFeedSettings): string {
	return normalizePath(settings.journalFolder || "Journal");
}

export function todayBasename(settings: JournalFeedSettings): string {
	return moment().format(settings.dateFormat);
}

export function todayPath(settings: JournalFeedSettings): string {
	return `${journalFolderPath(settings)}/${todayBasename(settings)}.md`;
}

export function parseJournalDate(basename: string, settings: JournalFeedSettings): Moment | null {
	const m = moment(basename, settings.dateFormat, true);
	return m.isValid() ? m : null;
}

export function isJournalPath(path: string, settings: JournalFeedSettings): boolean {
	const folder = journalFolderPath(settings) + "/";
	if (!path.startsWith(folder) || !path.endsWith(".md")) return false;
	const rest = path.slice(folder.length, -3);
	if (rest.includes("/")) return false;
	return parseJournalDate(rest, settings) !== null;
}

/** Journal files sorted by date, newest first. Non-matching files are ignored. */
export function listJournalFiles(app: App, settings: JournalFeedSettings): TFile[] {
	const folder = app.vault.getFolderByPath(journalFolderPath(settings));
	if (!(folder instanceof TFolder)) return [];
	const dated: { file: TFile; date: Moment }[] = [];
	for (const child of folder.children) {
		if (!(child instanceof TFile) || child.extension !== "md") continue;
		const date = parseJournalDate(child.basename, settings);
		if (date) dated.push({ file: child, date });
	}
	dated.sort((a, b) => b.date.valueOf() - a.date.valueOf());
	return dated.map((d) => d.file);
}

/** What the gallery shows: every picture in the journal, or only Harian photos, but from any note. */
export function listPictures(app: App, settings: JournalFeedSettings): Picture[] {
	const pictures: Picture[] = [];
	for (const note of app.vault.getMarkdownFiles()) {
		const inJournal = isJournalPath(note.path, settings);
		if (settings.galleryShowsAll && !inJournal) continue;
		for (const { link } of app.metadataCache.getFileCache(note)?.embeds ?? []) {
			const file = app.metadataCache.getFirstLinkpathDest(getLinkpath(link), note.path);
			if (!file || !isPicture(file.extension) || !(settings.galleryShowsAll || isPhoto(file.name))) continue;
			const date = inJournal ? parseJournalDate(note.basename, settings) : null;
			pictures.push({ file, note, day: date?.format("YYYY-MM-DD") ?? dayInNames(note.basename, file.name) });
		}
	}
	return arrangePictures(pictures);
}

/** Create today's daily note (and the journal folder) if missing. Returns the file. */
export async function ensureTodayNote(app: App, settings: JournalFeedSettings): Promise<TFile> {
	const path = todayPath(settings);
	const existing = app.vault.getAbstractFileByPath(path);
	if (existing instanceof TFile) return existing;

	const folderPath = journalFolderPath(settings);
	if (!app.vault.getFolderByPath(folderPath)) {
		try {
			await app.vault.createFolder(folderPath);
		} catch (e) {
			// Folder may have been created concurrently; only rethrow if it's still missing.
			if (!app.vault.getFolderByPath(folderPath)) throw e;
		}
	}

	let content = "";
	if (settings.templatePath) {
		const template = app.vault.getAbstractFileByPath(normalizePath(settings.templatePath));
		if (template instanceof TFile) content = await app.vault.cachedRead(template);
	}
	try {
		return await app.vault.create(path, content);
	} catch (e) {
		// Race: another process (e.g. sync) created it between the check and now.
		const file = app.vault.getAbstractFileByPath(path);
		if (file instanceof TFile) return file;
		throw e;
	}
}
