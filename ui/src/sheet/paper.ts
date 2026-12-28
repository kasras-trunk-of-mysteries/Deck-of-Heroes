// Writes a hero into the official character sheet and puts the full texts behind it. The boxes stay fillable, so Hit Points can be kept on a tablet.
import fontkit from "@pdf-lib/fontkit";
import {PDFArray, PDFDict, PDFDocument, PDFHexString, PDFName, PDFNumber, PDFRef, PDFTextField, TextAlignment, drawTextField, rgb, type PDFPage} from "pdf-lib";
import type {Box, Copy, Part} from "./official.ts";
import {plainName} from "./official.ts";

export interface Fonts { text: Uint8Array; bold: Uint8Array }
/** Draws words as a picture, for letters the font lacks: a name in Persian or Japanese is written by the browser itself. */
export type Painter = (text: string, width: number, height: number, size: number) => Promise<Uint8Array>;

// The trimming of fonts in fontkit loses letters, so they go in whole. `tools/pens.py` made them small and plain
const WHOLE = {subset: false};
const INK = rgb(.09, .1, .22), LEAD = 1.13, PAD = 2;
/** How far a line's letters stand above its foot, and how much of a line is letters, as parts of the font size. */
const RISE = .78;

export async function boxesOf (doc: PDFDocument): Promise<Box[]> {
	const pages = doc.getPages(), at = new Map<PDFDict, number>();
	for (const [i, p] of pages.entries()) for (const a of p.node.Annots()?.asArray() ?? []) at.set(doc.context.lookup(a, PDFDict), i);
	return doc.getForm().getFields().flatMap(f => f.acroField.getWidgets().map((w): Box => { const r = w.getRectangle(); return {name: f.getName(), page: at.get(w.dict) ?? 0, x: r.x, y: r.y, w: r.width, h: r.height, tick: f.constructor.name === "PDFCheckBox" || "isChecked" in f, lines: f instanceof PDFTextField && f.isMultiline()}; }));
}

// ---------------------------------------------------------------- fitting words into a box

export function wrap (text: string, wide: (s: string) => number, width: number): string[] {
	const out: string[] = [];
	for (const line of text.split("\n")) {
		let now = "";
		for (const word of line.split(" ")) {
			const more = now ? `${now} ${word}` : word;
			if (!now || wide(more) <= width) { now = more; continue; }
			out.push(now); now = word;
		}
		out.push(now);
	}
	return out;
}
/** The first of the texts that fits, as large as it fits. If none does, the last one is cut and says so. */
export function fit (texts: string[], width: number, height: number, wide: (s: string, size: number) => number, most: number, least: number, many: boolean): {lines: string[]; size: number} {
	for (const [i, t] of texts.entries()) {
		const small = i < texts.length - 1 ? Math.max(least, Math.min(most, 7)) : least;
		for (let size = most; size >= small - .01; size -= .25) {
			const lines = many ? wrap(t, s => wide(s, size), width) : [t];
			if (lines.length * size * LEAD <= height + size * .2 && lines.every(l => wide(l, size) <= width)) return {lines, size};
		}
	}
	const t = texts.at(-1) ?? "", lines = many ? wrap(t, s => wide(s, least), width) : [t], room = many ? Math.max(1, Math.floor(height / least / LEAD)) : 1, cut = lines.slice(0, room);
	let last = cut[cut.length - 1];
	while (last && wide(`${last}…`, least) > width) last = last.slice(0, -1);
	cut[cut.length - 1] = `${last.replace(/[\s,;]+$/, "")}…`;
	return {lines: cut, size: least};
}

export interface Line { runs: {text: string; bold: boolean}[]; gap: number }
/** Paragraphs as lines: the name in bold, then as many whole sentences as `most` letters allow. */
export function flowLines (parts: Part[], most: number, width: number, wide: (s: string, bold: boolean) => number): Line[] {
	const out: Line[] = [];
	for (const p of parts) {
		let said = "", n = 0;
		for (const s of p.more) { if (said.length + s.length > most) break; said += `${said ? " " : ""}${s}`; n++; }
		// Whoever reads half a rule has to know that there is more
		if (said && n < p.more.length) said += "\u00a0…";
		const words = [...p.head.split(" ").map((text, i, l) => ({text: i === l.length - 1 && said ? `${text}.` : text, bold: true})), ...(said ? said.split(/[ \n\t]+/).map(text => ({text, bold: false})) : [])];
		let now: Line = {runs: [], gap: .28}, used = 0;
		for (const w of words) {
			const last = now.runs.at(-1), blank = last ? wide(" ", false) : 0, size = wide(w.text, w.bold);
			if (last && used + blank + size > width) { out.push(now); now = {runs: [{...w}], gap: 0}; used = size; continue; }
			if (last?.bold === w.bold) last.text += ` ${w.text}`; else now.runs.push({text: `${last ? " " : ""}${w.text}`, bold: w.bold});
			used += blank + size;
		}
		out.push(now);
	}
	return out;
}
const pour = (lines: Line[], heights: number[], size: number): Line[][] | null => {
	const out: Line[][] = heights.map(() => []);
	let at = 0, used = 0;
	for (const l of lines) {
		let need = size * (LEAD + (out[at].length ? l.gap : 0));
		while (used + need > heights[at]) { if (++at >= heights.length) return null; used = 0; need = size * LEAD; }
		out[at].push(l); used += need;
	}
	return out;
};
/** As much text as can be read without a magnifying glass, and rather only the names than anything smaller. */
export function fill (parts: Part[], room: {w: number; h: number}[], wide: (s: string, size: number, bold: boolean) => number): {size: number; boxes: Line[][]; whole: boolean} {
	const width = Math.min(...room.map(r => r.w)), heights = room.map(r => r.h);
	for (const most of [900, 600, 420, 300, 210, 140, 0]) for (let size = 9; size >= (most ? 7 : 5); size -= .5) {
		const boxes = pour(flowLines(parts, most, width, (s, b) => wide(s, size, b)), heights, size);
		if (boxes) return {size, boxes, whole: true};
	}
	for (let n = parts.length - 1; ; n--) {
		const boxes = pour(flowLines([...parts.slice(0, n), {head: `and ${parts.length - n} more, on the next pages`, more: []}], 0, width, (s, b) => wide(s, 5, b)), heights, 5);
		if (boxes || !n) return {size: 5, boxes: boxes ?? heights.map(() => []), whole: false};
	}
}

// ---------------------------------------------------------------- writing

/** Boxes with a single big number stand in the middle of their frame, everything else begins on the left. */
const middle = (b: Box): boolean => !b.lines && b.h < 40 && (b.w < 58 || b.w < 70 && b.h > 18);

async function write (blank: Uint8Array, copy: Copy, nth: number, fonts: Fonts, paint: Painter | null, picture: Uint8Array | null): Promise<PDFDocument> {
	const doc = await PDFDocument.load(blank);
	doc.registerFontkit(fontkit);
	const text = await doc.embedFont(fonts.text, WHOLE), bold = await doc.embedFont(fonts.bold, WHOLE);
	// A line is as wide as its letters, whatever the size, so each word is measured once
	const seen = [new Map<string, number>(), new Map<string, number>()], wide = (s: string, size: number, heavy = false): number => { const m = seen[Number(heavy)]; let w = m.get(s); if (w == null) m.set(s, w = (heavy ? bold : text).widthOfTextAtSize(s, 1000)); return w * size / 1000; };
	const has = new Set(text.getCharacterSet()), knows = (s: string) => [...s].every(c => c === "\n" || has.has(c.codePointAt(0)!));
	const form = doc.getForm(), boxes = await boxesOf(doc), pages = doc.getPages();
	const byName = new Map(boxes.map(b => [plainName(b.name), b])), box = (n: string): Box => { const b = byName.get(plainName(n)); if (!b) throw new Error(`The character sheet has no box "${n}"`); return b; };

	for (const f of form.getFields()) if (f instanceof PDFTextField) { if (f.getMaxLength() !== undefined) f.setMaxLength(undefined); }
	for (const [name, value] of Object.entries(copy.text)) {
		const b = box(name), texts = [value].flat().filter(Boolean);
		if (!texts.length) continue;
		const field = form.getTextField(b.name), width = b.w - PAD * 2, height = b.h - (b.lines ? 2 : 0);
		if (!texts.every(knows)) {
			if (paint) { pages[b.page].drawImage(await doc.embedPng(await paint(texts.at(-1)!, b.w, b.h, b.lines ? 8.5 : Math.min(13, b.h * .74))), {x: b.x, y: b.y, width: b.w, height: b.h}); continue; }
			texts.forEach((t, i) => { texts[i] = [...t].map(c => (knows(c) ? c : "?")).join(""); });
		}
		const {lines, size} = fit(texts, width, height, wide, b.lines ? 9 : Math.min(middle(b) ? 19 : 13, b.h * .82), b.lines ? 5.5 : 4.5, b.lines);
		field.setText(lines.join("\n"));
		const mid = middle(b), foot = b.lines ? b.h - 1 - size * RISE : (b.h - size * .64) / 2;
		field.updateAppearances(text, (_f, _w, font) => drawTextField({x: 0, y: 0, width: b.w, height: b.h, borderWidth: 0, color: undefined, borderColor: undefined, padding: 0, textColor: INK, font: font.name, fontSize: size,
			textLines: lines.map((l, i) => { const w = wide(l, size); return {text: l, encoded: font.encodeText(l), width: w, height: size, x: mid ? (b.w - w) / 2 : PAD, y: foot - i * size * LEAD}; })}));
		// Whoever types into the box later gets a letter every PDF reader has
		field.acroField.setDefaultAppearance(`/Helv ${b.lines ? 8 : 0} Tf 0 g`);
		if (mid) field.acroField.setQuadding(TextAlignment.Center);
	}
	for (const name of copy.ticks) form.getCheckBox(box(name).name).check();

	for (const flow of copy.flows) {
		// A very wide box reads better in two columns
		const into = flow.boxes.map(box).flatMap(b => (b.w > 300 ? [{...b, w: b.w / 2 - 4}, {...b, x: b.x + b.w / 2 + 4, w: b.w / 2 - 4}] : [b]));
		const parts = flow.parts.map(p => ({head: clean(p.head, knows), more: p.more.map(m => clean(m, knows))}));
		if (!parts.length) continue;
		const {size, boxes: filled} = fill(parts, into.map(b => ({w: b.w - PAD * 2, h: b.h - 2})), wide);
		for (const [i, b] of into.entries()) {
			let y = b.y + b.h - 1 - size * RISE;
			for (const [k, l] of filled[i].entries()) {
				if (k) y -= size * (LEAD + l.gap);
				let x = b.x + PAD;
				for (const r of l.runs) { const font = r.bold ? bold : text; pages[b.page].drawText(r.text, {x, y, size, font, color: INK}); x += wide(r.text, size, r.bold); }
			}
		}
	}
	if (picture) {
		// Three buttons for the portrait lie on top of each other in the official file. A plain picture is the same everywhere
		const b = boxes.find(x => /^character image/i.test(x.name));
		if (b) { const img = await doc.embedPng(picture), k = Math.min(b.w / img.width, b.h / img.height); pages[b.page].drawImage(img, {x: b.x + (b.w - img.width * k) / 2, y: b.y + (b.h - img.height * k) / 2, width: img.width * k, height: img.height * k}); }
	}
	// Two boxes of the same name would always show the same thing
	if (nth) for (const [f] of form.acroForm.getFields()) f.setPartialName(`${f.getPartialName() ?? "box"} ${nth + 1}`);
	return doc;
}
const clean = (s: string, knows: (s: string) => boolean): string => (knows(s) ? s : [...s].map(c => (knows(c) ? c : /[“”„]/.test(c) ? "\"" : " ")).join(""));

/** Moves a page over with its boxes. pdf-lib copies the boxes but forgets that they form a form. */
function adopt (to: PDFDocument, from: PDFDocument, pages: PDFPage[]): void {
	const ctx = to.context, form = to.catalog.getOrCreateAcroForm(), had = from.catalog.getAcroForm()?.dict, roots = new Set<PDFRef>();
	for (const page of pages) {
		const annots = page.node.Annots();
		for (const ref of annots?.asArray() ?? []) {
			if (!(ref instanceof PDFRef)) continue;
			const w = ctx.lookup(ref, PDFDict);
			w.set(PDFName.of("P"), page.ref);
			let top = ref, d = w;
			for (let up = d.get(PDFName.of("Parent")); up instanceof PDFRef; up = d.get(PDFName.of("Parent"))) { top = up; d = ctx.lookup(up, PDFDict); }
			// A push button does nothing here, and some readers draw it over the portrait
			if (d.lookup(PDFName.of("FT"))?.toString() === "/Btn" && (Number(d.lookup(PDFName.of("Ff"))?.toString() ?? 0) & 65536)) { annots!.remove(annots!.indexOf(ref)!); continue; }
			if (d.has(PDFName.of("FT")) || d.has(PDFName.of("Kids"))) roots.add(top);
		}
	}
	for (const r of roots) form.addField(r);
	if (had && !form.dict.has(PDFName.of("DR"))) for (const k of ["DR", "DA"]) { const v = had.get(PDFName.of(k)); if (v) form.dict.set(PDFName.of(k), copyInto(to, from, v)); }
}
function copyInto (to: PDFDocument, from: PDFDocument, v: any): any {
	const seen = new Map<PDFRef, PDFRef>();
	const go = (x: any): any => {
		if (x instanceof PDFRef) { let r = seen.get(x); if (!r) { r = to.context.nextRef(); seen.set(x, r); to.context.assign(r, go(from.context.lookup(x))); } return r; }
		if (x instanceof PDFDict) { const d = to.context.obj({}) as PDFDict; for (const [k, y] of x.entries()) d.set(k, go(y)); return d; }
		if (x instanceof PDFArray) { const a = to.context.obj([]) as PDFArray; for (const y of x.asArray()) a.push(go(y)); return a; }
		if (x?.dict instanceof PDFDict && x.contents) { const c = x.clone(to.context); for (const [k, y] of x.dict.entries()) c.dict.set(k, go(y)); return c; }
		return x?.clone ? x.clone(to.context) : x;
	};
	return go(v);
}

/** The table of contents that a phone jumps through gets the sheet as its first line. */
function listFirst (doc: PDFDocument, page: PDFPage, title: string): void {
	const outlines = doc.catalog.lookupMaybe(PDFName.of("Outlines"), PDFDict), first = outlines?.get(PDFName.of("First"));
	if (!outlines || !(first instanceof PDFRef)) return;
	const ref = doc.context.nextRef(), item = doc.context.obj({Title: PDFHexString.fromText(title), Parent: doc.catalog.get(PDFName.of("Outlines"))!, Next: first, Dest: [page.ref, PDFName.of("Fit")]});
	doc.context.assign(ref, item);
	doc.context.lookup(first, PDFDict).set(PDFName.of("Prev"), ref);
	outlines.set(PDFName.of("First"), ref);
	const n = outlines.lookupMaybe(PDFName.of("Count"), PDFNumber); if (n) outlines.set(PDFName.of("Count"), PDFNumber.of(n.asNumber() + 1));
}

export interface Bundle { blank: Uint8Array; copies: Copy[]; fonts: Fonts; rest?: Uint8Array | null; paint?: Painter | null; picture?: Uint8Array | null; title: string }
export async function paper ({blank, copies, fonts, rest, paint = null, picture = null, title}: Bundle): Promise<Uint8Array> {
	const out = rest ? await PDFDocument.load(rest) : await PDFDocument.create();
	let at = 0, first: PDFPage | undefined;
	for (const [i, copy] of copies.entries()) {
		// Once written and read again, so that the letters used are really in the file before its pages move
		const nth = copies.slice(0, i).filter(c => c.pages.some(p => copy.pages.includes(p))).length;
		const from = await PDFDocument.load(await (await write(blank, copy, nth, fonts, paint, i ? null : picture)).save({updateFieldAppearances: false}));
		const pages = await out.copyPages(from, copy.pages);
		for (const p of pages) { out.insertPage(at++, p); first ??= p; }
		adopt(out, from, pages);
	}
	if (first) listFirst(out, first, "Character sheet");
	out.setTitle(title, {showInWindowTitleBar: true});
	return out.save({updateFieldAppearances: false});
}
