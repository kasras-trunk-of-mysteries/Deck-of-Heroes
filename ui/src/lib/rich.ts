// Splits the book's tagged text into pieces the screen can show: words, emphasis, and links to other rules.
import {FORM, IN_TEXT, isRule, lookUp, plain, tagText, type Db, type Edition, type Ent, type Kind} from "../../../engine/index.ts";

export type Piece = {text: string} | {em: "i" | "b" | "note"; kids: Piece[]} | {text: string; kind: Kind; uid: string; /** A word of the game the book didn't mark itself. */ soft?: boolean};

const KIND: Record<string, Kind> = {
	spell: "spell", item: "item", condition: "condition", status: "status", disease: "disease", feat: "feat", skill: "skill", sense: "sense", action: "action", variantrule: "variantrule",
	language: "language", itemMastery: "itemMastery", itemProperty: "itemProperty", optfeature: "optionalfeature", background: "background", race: "species", class: "class", psionic: "psionic", creature: "creature", reward: "reward", charoption: "charoption",
};
const EM: Record<string, "i" | "b" | "note"> = {i: "i", italic: "i", b: "b", bold: "b", note: "note"};

/** Finds "{@tag body}" with any tags nested inside it. With an edition, words of the game are linked once per paragraph to that edition's rule. */
export function pieces (s: string, db: Db, edition?: Edition, seen = new Set<string>()): Piece[] {
	const out: Piece[] = [];
	const words = (t: string) => {
		t = t.replace(/\u00a0/g, " ");
		let at = 0;
		if (edition) for (const m of t.matchAll(IN_TEXT)) {
			const rule = lookUp(db, edition, FORM[m[1].toLowerCase()] ?? m[1]);
			if (!rule || seen.has(rule.uid)) continue;
			seen.add(rule.uid);
			if (m.index > at) out.push({text: t.slice(at, m.index)});
			out.push({text: m[1], kind: rule.kind, uid: rule.uid, soft: true});
			at = m.index + m[1].length;
		}
		if (at < t.length) out.push({text: t.slice(at)});
	};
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
		if (EM[tag]) { out.push({em: EM[tag], kids: pieces(body, db, edition, seen)}); continue; }
		const said = tagText(tag, body), text = plain(said) + (/\s$/.test(said) ? " " : "");
		const kind = KIND[tag];
		// A rule of the game is read in the hero's own edition, whichever book mentions it
		const own = kind && edition && isRule(kind) ? inEdition(db, edition, kind, body.split("|")[0]) : undefined;
		const uid = own?.uid ?? (kind && find(db, kind, body));
		if (uid) seen.add(uid);
		out.push(kind && uid ? {text, kind: own?.kind ?? kind, uid} : {text});
	}
	words(s.slice(from));
	return out;
}

const CORE: Record<Edition, string> = {2014: "phb", 2024: "xphb"};
function inEdition (db: Db, edition: Edition, kind: Kind, name: string): {kind: Kind; uid: string} | undefined {
	const uid = `${name.trim().toLowerCase()}|${CORE[edition]}`;
	if (kind !== "variantrule" && db.get(kind, uid)) return {kind, uid};
	return kind === "variantrule" || kind === "status" ? lookUp(db, edition, name) : undefined;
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
