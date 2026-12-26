// The chapters of every book and adventure, cut into the passages a reader looks for. Nothing of a file stays in memory but its words:
// a passage is found again by its number, counted from the front of its chapter.
import {plain} from "../text.ts";
import type {ReadJson} from "./load.ts";

export interface Tome { /** The file's name: "phb", "dsotdq". */ id: string; name: string; source: string; /** An adventure tells how a story goes. */ story: boolean; published: string; chapters: string[]; file: string }
/** A named passage. Its words are those that stand in no deeper passage of their own. */
export interface Passage { /** `phb/3/17`: the book, the chapter, and the how-manieth named passage of it. The chapter itself is 0. */ id: string; name: string; /** The passage it lies in. */ up: number; depth: number; text: string }

/** All books, then all adventures, in the order the release lists them. */
export async function tomes (read: ReadJson): Promise<Tome[]> {
	const [b, a] = await Promise.all([read("books.json"), read("adventures.json")]);
	const make = (story: boolean, dir: string) => (x: any): Tome => ({
		id: x.id.toLowerCase(), name: x.name, source: x.source, story, published: x.published, file: `${dir}/${dir}-${x.id.toLowerCase()}.json`,
		chapters: x.contents.map((c: any) => (c.ordinal ? `${{chapter: "Chapter", appendix: "Appendix", part: "Part", episode: "Episode", level: "Level", section: "Section"}[c.ordinal.type as string] ?? ""}${c.ordinal.identifier == null ? "" : ` ${c.ordinal.identifier}`}: ${c.name}`.trim() : c.name)),
	});
	return [...b.book.map(make(false, "book")), ...a.adventure.map(make(true, "adventure"))];
}
/** The chapters inside a book's file. */
export const chaptersOf = (file: any): any[] => (file.bookData ?? file.adventureData)?.[0]?.data ?? file.data;

const NAMED = new Set(["section", "entries", "inset", "insetReadaloud", "variant", "variantInner", "variantSub", undefined]);
/** Whether a piece of a chapter is a passage of its own. */
const isPassage = (x: any): boolean => !!x.name && !!x.entries && NAMED.has(x.type);
/** Keys that hold layout, addresses or pictures, never words. */
export const SILENT = new Set(["type", "style", "colStyles", "rowStyles", "source", "page", "id", "tag", "href", "hrefThumbnail", "width", "height", "maxWidth", "maxHeight", "mapRegions", "mapParent", "mapName", "grid", "imageType", "credit", "altText", "title", "data", "columns", "isStriped", "ordinal", "alias", "prop", "hash", "expectsLightBackground", "expectsDarkBackground", "roll", "classSource", "slotSize", "start"]);

/** Every passage of a book, in reading order. */
export function passages (tome: Tome, file: any): Passage[] {
	const out: Passage[] = [];
	chaptersOf(file).forEach((chapter, c) => {
		const first = out.length;
		const words: string[][] = [];
		const open = (x: any, up: number, depth: number): void => {
			const at = out.length;
			out.push({id: `${tome.id}/${c}/${at - first}`, name: plain(String(x.name ?? tome.chapters[c] ?? tome.name)), up, depth, text: ""});
			words[at - first] = [];
			for (const [k, v] of Object.entries(x)) if (k !== "name" && !SILENT.has(k)) walk(v, at, depth);
			out[at].text = words[at - first].join(" ");
		};
		const walk = (x: any, at: number, depth: number): void => {
			if (typeof x === "string") { const t = plain(x); if (t) words[at - first].push(t); } else if (typeof x === "number") words[at - first].push(String(x));
			else if (Array.isArray(x)) for (const y of x) walk(y, at, depth);
			else if (x && typeof x === "object") { if (x.type === "image" || x.type === "gallery") return; if (isPassage(x)) open(x, at, depth + 1); else for (const [k, v] of Object.entries(x)) if (!SILENT.has(k)) walk(v, at, depth); }
		};
		open(chapter, -1, 0);
	});
	return out;
}

export interface Page { tome: Tome; chapter: number; name: string; /** The passages it lies in, from the chapter down. */ up: {id: string; name: string}[]; entries: any[]; /** The passages right below it. */ kids: {id: string; name: string}[] }
/** One passage as it stands in the book, with everything in it. */
export function pageAt (tome: Tome, file: any, id: string): Page {
	const [, c, n] = id.split("/").map(Number), chapter = chaptersOf(file)[c], kids: {id: string; name: string}[] = [], trail: {id: string; name: string}[] = [];
	let count = -1, got: any, deep = -1, up: {id: string; name: string}[] = [];
	const go = (x: any, first = false): void => {
		if (Array.isArray(x)) { for (const y of x) go(y); return; }
		if (!x || typeof x !== "object") return;
		const is = first || isPassage(x);
		if (is) { count++; trail.push({id: `${tome.id}/${c}/${count}`, name: plain(String(x.name ?? tome.chapters[c] ?? tome.name))}); if (count === n) { got = x; deep = trail.length; up = trail.slice(0, -1); } else if (deep > 0 && trail.length === deep + 1) kids.push(trail.at(-1)!); }
		if (x.type !== "image" && x.type !== "gallery") for (const [k, v] of Object.entries(x)) if (k !== "name" && !SILENT.has(k)) go(v);
		if (is) { trail.pop(); if (x === got) deep = -1; }
	};
	go(chapter, true);
	if (!got) throw new Error(`${id} is not in ${tome.name}`);
	const entries = got.type === "table" || got.type === "list" ? [{...got, name: undefined}] : ["entries", "tables"].map(k => got[k]).find(Array.isArray) ?? [got];
	return {tome, chapter: c, name: n ? plain(String(got.name)) : tome.chapters[c] ?? plain(String(got.name)), up, entries, kids};
}
/** Which passage each address in a book stands in, for links such as "area 12". */
export function marksOf (tome: Tome, file: any): Map<string, string> {
	const marks = new Map<string, string>();
	chaptersOf(file).forEach((chapter, c) => {
		let count = -1;
		const go = (x: any, at: number, first = false): void => {
			if (Array.isArray(x)) { for (const y of x) go(y, at); return; }
			if (!x || typeof x !== "object") return;
			if (first || isPassage(x)) at = ++count;
			if (x.id) marks.set(x.id, `${tome.id}/${c}/${at}`);
			if (x.type !== "image" && x.type !== "gallery") for (const [k, v] of Object.entries(x)) if (k !== "name" && !SILENT.has(k)) go(v, at);
		};
		go(chapter, 0, true);
	});
	return marks;
}

export interface Found { row: number; at: number; whole: boolean; /** How many letters of the text it covers. */ len: number }
/** Words laid end to end, so that one look goes through a whole book. */
export class Words {
	readonly starts: number[] = [];
	readonly text: string;
	readonly low: string;
	constructor (texts: string[]) {
		let at = 0;
		for (const t of texts) { this.starts.push(at); at += t.length + 1; }
		this.text = texts.join("\n");
		this.low = soft(this.text);
	}
	private row (at: number): number { let a = 0, b = this.starts.length - 1; while (a < b) { const m = (a + b + 1) >> 1; if (this.starts[m] <= at) a = m; else b = m - 1; } return a; }
	/** The rows in which every word begins some word of the text, with the place of the first one. A row with the words side by side is `whole`. */
	find (typed: string[]): Found[] {
		const out: Found[] = [], lead = [...typed].sort((a, b) => b.length - a.length)[0], phrase = typed.join(" ");
		if (!lead) return out;
		for (let i = seek(this.low, lead, 0); i >= 0;) {
			const row = this.row(i), from = this.starts[row], to = row + 1 < this.starts.length ? this.starts[row + 1] : this.low.length;
			let ok = true;
			// Only this row is looked through, not the rest of the book
			const here = typed.length > 1 ? this.low.slice(from, to) : "";
			for (const w of typed) if (w !== lead && seek(here, w, 0) < 0) { ok = false; break; }
			if (ok) { const j = typed.length > 1 ? seek(here, phrase, 0) : 0; out.push({row, at: typed.length > 1 && j >= 0 ? from + j : i, whole: j >= 0, len: j >= 0 ? phrase.length : lead.length}); }
			i = to < this.low.length ? seek(this.low, lead, to) : -1;
		}
		return out;
	}
	/** Some words before and after a place, cut where words end. */
	around (at: number, row: number, before = 60, after = 130): {lead: string; hit: string} {
		const from = this.starts[row], to = row + 1 < this.starts.length ? this.starts[row + 1] - 1 : this.text.length;
		let a = Math.max(from, at - before), b = Math.min(to, at + after);
		if (a > from) { const s = this.text.indexOf(" ", a); a = s >= 0 && s < at ? s + 1 : at; }
		if (b < to) { const s = this.text.lastIndexOf(" ", b); if (s > at) b = s; }
		return {lead: `${a > from ? "… " : ""}${this.text.slice(a, at)}`, hit: `${this.text.slice(at, b)}${b < to ? " …" : ""}`};
	}
}
/** Small letters and straight quotes, one for one, so that a place in it is the same place in the text. */
export const soft = (s: string): string => { const l = s.toLowerCase(); return (l.length === s.length ? l : [...s].map(c => { const x = c.toLowerCase(); return x.length === c.length ? x : c; }).join("")).replace(/[’‘]/g, "'").replace(/[–—‑−]/g, "-"); };
/** The next place where a word begins like this. */
function seek (s: string, w: string, from: number): number {
	for (let i = s.indexOf(w, from); i >= 0; i = s.indexOf(w, i + 1)) { const c = i ? s.charCodeAt(i - 1) : 32; if (!((c >= 97 && c <= 122) || (c >= 48 && c <= 57) || c > 191)) return i; }
	return -1;
}
