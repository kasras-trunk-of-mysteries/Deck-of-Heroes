// Turns 5etools' tagged text into plain words, exactly as the book prints them.
import type {Ent} from "./loader/copy.ts";

// Tags whose visible text is not in the usual place (third part, else first)
const SHOW_FIRST = new Set([
	"filter", "book", "adventure", "area", "link", "5etools", "tip", "note", "i", "italic", "b", "bold", "u", "underline", "s", "strike",
	"sup", "sub", "kbd", "code", "color", "style", "highlight", "font", "footnote", "homebrew", "comic", "comicH1", "comicNote", "help", "loader", "unit",
]);
const SHOW_AT: Record<string, number> = {classFeature: 5, subclassFeature: 7, deity: 3, card: 3, quickref: 4};

/** The words a tag shows on the page. */
export function tagText (tag: string, body: string): string {
	const p = body.split("|");
	switch (tag) {
		case "dc": return `DC ${p[1] || p[0]}`;
		case "hit": return p[1] || (/^[+-]/.test(p[0]) ? p[0] : `+${p[0]}`);
		case "dice": case "damage": case "d20": case "initiative": return p[1] || p[0].replace(/;/g, "/");
		case "scaledice": case "scaledamage": return p[4] || p[2];
		case "chance": case "savingThrow": case "skillCheck": case "abilityCheck": return p[1] || (tag === "chance" ? `${p[0]} percent` : p[0]);
		case "coinflip": return p[0] || "flip a coin";
		case "h": return "Hit: ";
		case "recharge": return `(Recharge ${p[0] || 6}${p[0] && p[0] !== "6" ? "–6" : ""})`;
		case "atk": return "Attack:";
	}
	if (SHOW_FIRST.has(tag)) return p[0];
	return p[SHOW_AT[tag] ?? 2] || p[0];
}

const TAG = /\{@(\w+)(?: ((?:[^{}]|\{(?!@)[^{}]*\})*))?\}/g;

/** Strips every tag, innermost first. */
export function plain (s: string): string {
	for (let i = 0; i < 8 && s.includes("{@"); i++) s = s.replace(TAG, (_, tag: string, body = "") => tagText(tag, body));
	return s.replace(/ /g, " ").replace(/\s+/g, " ").trim();
}

export interface TextBit { head: string[]; text: string; table?: boolean }

/** Every piece of text in an entry tree, with the headings it stands under. References to other entries are left out. */
export function textBits (entries: any, head: string[] = [], out: TextBit[] = []): TextBit[] {
	if (entries == null) return out;
	if (typeof entries === "string" || typeof entries === "number") {
		const text = plain(String(entries));
		if (text) out.push({head, text});
		return out;
	}
	if (Array.isArray(entries)) {
		for (const e of entries) textBits(e, head, out);
		return out;
	}
	const h = entries.name ? [...head, plain(entries.name)] : head;
	if (entries.type === "table" || entries.rows) {
		for (const row of [entries.colLabels || [], ...(entries.rows || [])]) {
			for (const cell of Array.isArray(row) ? row : row.row || []) {
				const before = out.length;
				textBits(typeof cell === "object" && cell && !cell.entry && !cell.entries ? "" : cell, [...h, entries.caption || "table"], out);
				for (let i = before; i < out.length; i++) out[i].table = true;
			}
		}
		return out;
	}
	for (const k of ["entry", "entries", "items", "entriesHigherLevel"]) if (entries[k]) textBits(entries[k], h, out);
	return out;
}

/** Splits text into sentences without breaking on "vs.", "ft." or numbers. */
export function sentences (text: string): string[] {
	return text.split(/(?<=[.!?]["”)]?)\s+(?=[A-Z"“(•])/).map(s => s.trim()).filter(Boolean);
}

/** A short, stable fingerprint of an entry's rules, used to notice when a data update changes them. */
export function fingerprint (ent: Ent): string {
	const skip = new Set(["page", "srd", "srd52", "basicRules", "basicRules2024", "hasFluff", "hasFluffImages", "referenceSources", "otherSources", "additionalSources", "reprintedAs", "_versions", "_lists", "_kind", "_uid", "fluff", "foundrySystem"]);
	const norm = (x: any): any => Array.isArray(x) ? x.map(norm)
		: x && typeof x === "object" ? Object.fromEntries(Object.keys(x).filter(k => !skip.has(k)).sort().map(k => [k, norm(x[k])]))
			: x;
	const s = JSON.stringify(norm(ent));
	let a = 0x811c9dc5, b = 0x1b873593;
	for (let i = 0; i < s.length; i++) {
		const c = s.charCodeAt(i);
		a = Math.imul(a ^ c, 0x01000193);
		b = Math.imul(b ^ c, 0x5bd1e995) ^ (b >>> 13);
	}
	return (a >>> 0).toString(36).padStart(7, "0") + (b >>> 0).toString(36).padStart(7, "0");
}
