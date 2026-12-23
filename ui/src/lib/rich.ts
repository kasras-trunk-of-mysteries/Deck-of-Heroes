// Splits the book's tagged text into pieces the screen can show: words, emphasis, and links to other rules.
import {plain, tagText, type Db, type Ent, type Kind} from "../../../engine/index.ts";

export type Piece = {text: string} | {em: "i" | "b" | "note"; kids: Piece[]} | {text: string; kind: Kind; uid: string};

const KIND: Record<string, Kind> = {
	spell: "spell", item: "item", condition: "condition", status: "status", disease: "disease", feat: "feat", skill: "skill", sense: "sense", action: "action", variantrule: "variantrule",
	language: "language", itemMastery: "itemMastery", itemProperty: "itemProperty", optfeature: "optionalfeature", background: "background", race: "species", class: "class", psionic: "psionic", creature: "creature", reward: "reward", charoption: "charoption",
};
const EM: Record<string, "i" | "b" | "note"> = {i: "i", italic: "i", b: "b", bold: "b", note: "note"};

/** Finds "{@tag body}" with any tags nested inside it. */
export function pieces (s: string, db: Db): Piece[] {
	const out: Piece[] = [];
	const words = (t: string) => { if (t) out.push({text: t.replace(/\u00a0/g, " ")}); };
	let from = 0;
	for (let at = s.indexOf("{@"); at >= 0; at = s.indexOf("{@", from)) {
		words(s.slice(from, at));
		let depth = 0, end = at;
		for (; end < s.length; end++) {
			if (s[end] === "{") depth++;
			else if (s[end] === "}" && !--depth) break;
		}
		const inner = s.slice(at + 2, end);
		const gap = inner.search(/\s/);
		const tag = gap < 0 ? inner : inner.slice(0, gap), body = gap < 0 ? "" : inner.slice(gap + 1);
		from = end + 1;
		if (EM[tag]) { out.push({em: EM[tag], kids: pieces(body, db)}); continue; }
		const said = tagText(tag, body), text = plain(said) + (/\s$/.test(said) ? " " : "");
		const kind = KIND[tag];
		const uid = kind && find(db, kind, body);
		out.push(kind && uid ? {text, kind, uid} : {text});
	}
	words(s.slice(from));
	return out;
}

/** The entry a tag points at. References that leave out the book mean the 2014 one, and some 2024 names moved. */
function find (db: Db, kind: Kind, body: string): string | undefined {
	const [name, src] = body.split("|").map(x => x.trim().toLowerCase());
	for (const s of [src, "phb", "dmg", "mm", "xphb", "xdmg", "xmm"]) if (s && db.get(kind, `${name}|${s}`)) return `${name}|${s}`;
	return undefined;
}

/** The first sentences of an entry's introduction, for the front of a card. */
export function firstLine (ent: Ent | undefined, max = 150, skip?: RegExp): string {
	let found = "";
	const walk = (x: any): void => {
		if (found) return;
		if (typeof x === "string") { const t = plain(x); if (!skip?.test(t)) found = t; }
		else if (Array.isArray(x)) x.forEach(walk);
		else if (x && typeof x === "object") { walk(x.entries); walk(x.items); walk(x.entry); }
	};
	walk(ent?.entries);
	const parts = found.split(/(?<=[.!?])\s+/);
	let line = parts.shift() ?? "";
	while (parts.length && `${line} ${parts[0]}`.length <= max) line += ` ${parts.shift()}`;
	return line;
}
