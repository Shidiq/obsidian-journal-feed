import assert from "node:assert/strict";
import { test } from "node:test";
import { EditorState, Transaction } from "@codemirror/state";
import { findAgendaRange, hideAgenda } from "../src/agendaBlock.ts";

const BLOCK = "%% calget:start %%\n- 09:00 Rapat\n%% calget:end %%";
const visible = (text) => {
	const range = findAgendaRange(text);
	return range && text.slice(0, range.from) + text.slice(range.to + 1);
};

test("hides the agenda and both headings", () => {
	assert.equal(visible(`## Agenda\n${BLOCK}\n\n## Catatan\nhalo\n`), "halo\n");
	assert.equal(visible(`## Jadwal\n${BLOCK}\n\n## Notes\n\nhi`), "\nhi");
	assert.equal(visible(`## Agenda\r\n${BLOCK}\r\n\r\n## Catatan\r\nhalo`), "halo");
});

test("keeps everything else", () => {
	assert.equal(visible(`---\na: 1\n---\n# Judul\n\n## Agenda\n${BLOCK}\n\n## Schedule\nx`), "---\na: 1\n---\n# Judul\n\n\n## Schedule\nx");
	assert.equal(visible(`teks\n${BLOCK}\nhalo\n## Catatan\nx`), "teks\nhalo\n## Catatan\nx");
	assert.equal(visible(`${BLOCK}\n## Catatan`), "## Catatan");
	assert.equal(visible(`${BLOCK}\n## Catatan rapat\nx`), "## Catatan rapat\nx");
});

test("hides nothing without one intact block and a line below it", () => {
	for (const text of ["", "## Catatan\nhalo", "%% calget:start %%\nx", `${BLOCK}\n${BLOCK}\n`, `${BLOCK.replace("end %%", "end %")}\n`, BLOCK]) {
		assert.equal(findAgendaRange(text), null, text);
	}
	assert.ok(findAgendaRange(BLOCK.replace("Rapat", "\\%\\% calget:end \\%\\%") + "\n"));
});

const HEAD = `## Agenda\n${BLOCK}\n\n## Catatan\n`;
const open = (doc, active = true) =>
	EditorState.create({ doc, extensions: hideAgenda(() => active, (tr) => tr.isUserEvent("set")) });
const after = (state, spec) => state.update(spec).state;

test("edits below the agenda work and never reach into it", () => {
	const state = open(`${HEAD}halo`);
	const at = HEAD.length;
	assert.equal(after(state, { changes: { from: at, insert: "x" } }).doc.toString(), `${HEAD}xhalo`);
	assert.equal(after(state, { changes: { from: at - 1, to: at } }).doc.toString(), `${HEAD}halo`);
	assert.equal(after(state, { changes: { from: 0, to: state.doc.length, insert: "" } }).doc.toString(), HEAD);
});

test("text above the agenda stays editable", () => {
	const state = open(`# Judul\n${HEAD}halo`);
	assert.equal(after(state, { changes: { from: 7, insert: "!" } }).doc.toString(), `# Judul!\n${HEAD}halo`);
	assert.equal(after(state, { changes: { from: 7, to: 8 } }).doc.toString(), `# Judul\n${HEAD}halo`);
});

test("updates from outside the editor pass", () => {
	const next = `${HEAD.replace("Rapat", "Kuliah")}halo`;
	const state = open(`${HEAD}halo`);
	const update = state.update({ changes: { from: 0, to: state.doc.length, insert: next }, userEvent: "set" });
	assert.equal(update.state.doc.toString(), next);
	assert.equal(update.annotation(Transaction.addToHistory), false);
});

test("the cursor and select-all stay out of the agenda", () => {
	const state = after(open(`${HEAD}halo`), { selection: { anchor: 0, head: HEAD.length + 4 } });
	assert.deepEqual([state.selection.main.from, state.selection.main.to], [HEAD.length, HEAD.length + 4]);
	const titled = after(open(`# Judul\n${HEAD}halo`), { selection: { anchor: HEAD.length + 8 } });
	assert.equal(after(titled, { selection: { anchor: 20 } }).selection.main.head, 7);
});

test("a blocked Backspace leaves the cursor in place", () => {
	const doc = `# Judul\n${HEAD}halo`;
	const start = doc.indexOf("halo");
	const state = after(open(doc), { selection: { anchor: start } });
	const next = after(state, { changes: { from: 8, to: start }, selection: { anchor: 8 }, userEvent: "delete.backward" });
	assert.deepEqual([next.doc.toString(), next.selection.main.head], [doc, start]);
});

test("other editors are left alone", () => {
	const state = open(`${HEAD}halo`, false);
	assert.equal(after(state, { changes: { from: 0, to: state.doc.length } }).doc.toString(), "");
});
