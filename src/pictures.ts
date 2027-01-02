import type { TFile } from "obsidian";

/** A picture and the note that shows it. `day` is YYYY-MM-DD, or null if unknown. */
export interface Picture {
	file: TFile;
	note: TFile;
	day: string | null;
}

const EXTENSIONS = ["avif", "bmp", "gif", "jpeg", "jpg", "png", "svg", "webp"];

// The name the Harian app gives to every photo.
const PHOTO = /^Foto (\d{4}-\d\d-\d\d) \d{6}\.webp$/;

export function isPicture(extension: string): boolean {
	return EXTENSIONS.includes(extension.toLowerCase());
}

export function isPhoto(name: string): boolean {
	return PHOTO.test(name);
}

/** The day at the start of a note's name, or else the day a photo was taken. */
export function dayInNames(noteBasename: string, pictureName: string): string | null {
	return /^(\d{4}-\d\d-\d\d)(?= |$)/.exec(noteBasename)?.[1] ?? PHOTO.exec(pictureName)?.[1] ?? null;
}

/** Newest first and undated last, with each file once. */
export function arrangePictures(pictures: Picture[]): Picture[] {
	const key = (p: Picture) => `${p.day ?? ""}/${p.file.name}`;
	const byPath = new Map<string, Picture>();
	for (const p of [...pictures].sort((a, b) => (key(a) < key(b) ? 1 : key(a) > key(b) ? -1 : 0))) {
		if (!byPath.has(p.file.path)) byPath.set(p.file.path, p);
	}
	return [...byPath.values()];
}
