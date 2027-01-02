import assert from "node:assert/strict";
import { test } from "node:test";
import { arrangePictures, dayInNames, isPhoto, isPicture } from "../src/pictures.ts";

test("tells Harian photos from other pictures", () => {
	assert.ok(isPhoto("Foto 2027-01-01 142233.webp"));
	for (const name of ["Foto 2027-01-01 142233.png", "Foto 2027-01-01.webp", "x Foto 2027-01-01 142233.webp", "Gambar 2027-01-01 1.ink.svg"]) {
		assert.ok(!isPhoto(name), name);
	}
	assert.ok(isPicture("JPG"));
	assert.ok(!isPicture("pdf"));
});

test("dates a picture by its note first, then by its own name", () => {
	const photo = "Foto 2027-01-01 142233.webp";
	assert.equal(dayInNames("2026-12-30 Ide", photo), "2026-12-30");
	assert.equal(dayInNames("2026-12-30", photo), "2026-12-30");
	assert.equal(dayInNames("2026-12-301", photo), "2027-01-01");
	assert.equal(dayInNames("Ide", photo), "2027-01-01");
	assert.equal(dayInNames("Ide", "peta.png"), null);
});

test("sorts newest first, undated last, and shows a file once", () => {
	const picture = (name, day) => ({ file: { name, path: `assets/${name}` }, note: {}, day });
	const sorted = arrangePictures([
		picture("z.png", null),
		picture("a.png", "2026-12-30"),
		picture("b.png", "2027-01-02"),
		picture("a.png", "2027-01-01"),
		picture("c.png", "2027-01-02"),
	]);
	assert.deepEqual(sorted.map((p) => [p.file.name, p.day]), [
		["c.png", "2027-01-02"],
		["b.png", "2027-01-02"],
		["a.png", "2027-01-01"],
		["z.png", null],
	]);
});
