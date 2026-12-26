import { EditorSelection, EditorState, StateField, Transaction, type Extension } from "@codemirror/state";
import { Decoration, EditorView } from "@codemirror/view";

export interface AgendaRange {
	from: number;
	to: number;
}

// Also matches damaged markers. A leading backslash is an escaped event title.
const ANY_MARKER = /\\?%%?[ \t]*calget:(?:start|end)(?:[ \t]*%%?)?/g;
const INTACT = "%% calget:start %%,%% calget:end %%";

/**
 * The whole lines of a note's CalGet agenda: the heading above it, the marked
 * block, and the notes heading below it. Null if there is no intact block, or
 * no line after it to write on.
 */
export function findAgendaRange(text: string): AgendaRange | null {
	const markers = [...text.matchAll(ANY_MARKER)].filter(([m]) => !m.startsWith("\\"));
	if (markers.map(([m]) => m).join() !== INTACT) return null;

	const startLine = text.lastIndexOf("\n", markers[0].index) + 1;
	const heading = /(?:^|\n)(#{1,6}[ \t][^\n]*\n)$/.exec(text.slice(0, startLine));
	const from = startLine - (heading?.[1].length ?? 0);

	const endLine = text.indexOf("\n", markers[1].index);
	if (endLine < 0) return null;
	const notes = /^\s*\n#{1,6}[ \t]+(?:Notes|Catatan)[ \t]*\r?(?=\n)/.exec(text.slice(endLine));
	return { from, to: endLine + (notes?.[0].length ?? 0) };
}

/** Hides the agenda in the editors `isActive` picks, and keeps edits out of it. */
export function hideAgenda(isActive: (state: EditorState) => boolean, isExternal: (tr: Transaction) => boolean): Extension {
	const locate = (state: EditorState) => (isActive(state) ? findAgendaRange(state.doc.toString()) : null);

	const hidden = StateField.define<AgendaRange | null>({
		create: locate,
		update: (range, tr) => (tr.docChanged ? locate(tr.state) : range),
		provide: (field) => [
			EditorView.decorations.from(field, (range) =>
				range ? Decoration.set(Decoration.replace({ block: true }).range(range.from, range.to)) : Decoration.none
			),
			EditorView.atomicRanges.of((view) => {
				const range = view.state.field(field);
				return range ? Decoration.set(Decoration.mark({}).range(range.from, range.to)) : Decoration.none;
			}),
		],
	});

	// The line breaks around the block are kept too, or text would join a hidden line.
	const protect = EditorState.changeFilter.of((tr) => {
		const range = tr.startState.field(hidden, false);
		return !range || isExternal(tr) || [Math.max(0, range.from - 1), range.to + 1];
	});

	// Undo would otherwise bring back an old agenda unseen.
	const keepOutOfUndo = EditorState.transactionExtender.of((tr) =>
		isActive(tr.startState) && isExternal(tr) ? { annotations: Transaction.addToHistory.of(false) } : null
	);

	// A cursor on a hidden line would swallow what is typed.
	const keepCursorOut = EditorState.transactionFilter.of((tr) => {
		if (!tr.docChanged && !tr.selection) return tr;
		const range = tr.state.field(hidden, false);
		if (!range) return tr;
		const inside = (pos: number) => pos >= range.from && pos <= range.to;
		const { ranges, mainIndex } = tr.newSelection;
		if (!ranges.some((r) => inside(r.anchor) || inside(r.head))) return tr;
		// A blocked Backspace must leave the cursor where it was.
		const goesUp = range.from > 0 && !tr.isUserEvent("delete") && tr.startState.selection.main.head > range.to;
		const move = (pos: number) => (!inside(pos) ? pos : goesUp ? range.from - 1 : range.to + 1);
		const selection = EditorSelection.create(
			ranges.map((r) => EditorSelection.range(move(r.anchor), move(r.head))),
			mainIndex
		);
		return [tr, { selection, sequential: true }];
	});

	return [hidden, protect, keepOutOfUndo, keepCursorOut];
}
