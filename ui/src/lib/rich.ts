// Splits the book's tagged text into pieces the screen can show: words, emphasis, and links to other rules.
import {classUid, subclassUid} from "./refs.ts";
import {MOST} from "../dice/count.ts";
import {FORM, IN_TEXT, isRule, lookUp, plain, readDice, tagText, type Db, type Edition, type Ent, type Kind} from "../../../engine/index.ts";

/** "{@area}" and "{@book}" lead to another page of a book. Only the Grimoire has those pages. */
export interface Place { text: string; place: {tag: "area" | "book" | "adventure"; parts: string[]} }
/** Dice named by a text, such as "8d6". They can be taken into the hand. */
export interface Throw { text: string; dice: string }
export type Piece = {text: string} | Throw | Place | {em: "i" | "b" | "note"; kids: Piece[]} | {text: string; kind: Kind; uid: string; /** The place in a book a link leads to, where the book itself can be opened. */ place?: undefined; /** A word of the game the book didn't mark itself. */ soft?: boolean};

const KIND: Record<string, Kind> = {
	spell: "spell", item: "item", condition: "condition", status: "status", disease: "disease", feat: "feat", skill: "skill", sense: "sense", action: "action", variantrule: "variantrule",
	language: "language", itemMastery: "itemMastery", itemProperty: "itemProperty", optfeature: "optionalfeature", background: "background", race: "species", class: "class", psionic: "psionic", creature: "creature", reward: "reward", charoption: "charoption",
	trap: "trap", hazard: "hazard", object: "object", cult: "cult", boon: "boon", deck: "deck", card: "card", table: "table", recipe: "recipe", vehicle: "vehicle", vehupgrade: "upgrade", crochet: "pattern", deity: "deity", facility: "facility",
	classFeature: "classFeature", subclassFeature: "subclassFeature",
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
		if (tag === "area" || tag === "book" || tag === "adventure") { out.push({text, place: {tag, parts: body.split("|")}}); continue; }
		const dice = thrown(tag, body);
		if (dice) { out.push({text, dice}); continue; }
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

/** The dice a tag stands for, if the hand can hold them. */
function thrown (tag: string, body: string): string | undefined {
	const p = body.split("|").map(x => x.trim());
	const said = tag === "dice" || tag === "damage" ? p[0].split(";")[0] : tag === "scaledice" || tag === "scaledamage" ? p[2] : tag === "d20" || tag === "hit" ? `1d20${/^[+-]/.test(p[0]) ? p[0] : `+${p[0]}`}` : undefined;
	const got = said && readDice(said), n = got ? Object.values(got.dice).reduce((a, b) => a + b, 0) + (got.dice.d100 ?? 0) : 0;
	return got && n > 0 && n <= MOST ? said : undefined;
}

const CORE: Record<Edition, string> = {2014: "phb", 2024: "xphb"};
function inEdition (db: Db, edition: Edition, kind: Kind, name: string): {kind: Kind; uid: string} | undefined {
	const uid = `${name.trim().toLowerCase()}|${CORE[edition]}`;
	if (kind !== "variantrule" && db.get(kind, uid)) return {kind, uid};
	return kind === "variantrule" || kind === "status" ? lookUp(db, edition, name) : undefined;
}

/** A people whose branches are entries of their own, such as the elves of Zendikar. */
export const branches = (db: Db, e: any): Ent[] => ((e.tag ?? e.prop) === "race" ? db.all("species").filter(x => x.source === e.source && x._baseName === e.name) : []);
/** Entries that a chapter shows in full, such as a creature or a magic item. Some are named by the list they stand in. */
const PROP: Record<string, string> = {monster: "creature", raceFluff: "race", itemFluff: "item", monsterFluff: "creature", backgroundFluff: "background", vehicleUpgrade: "vehupgrade", optionalfeature: "optfeature", crochetPattern: "crochet"};
export function meant (db: Db, e: any): {kind: Kind; uid: string} | undefined {
	const tag = e.tag ?? PROP[e.prop] ?? String(e.prop ?? "").replace(/Fluff$/, "");
	if (tag === "subclass" || /^subclassFluff$/.test(e.prop ?? "")) { const uid = `${e.shortName ?? e.name}|${e.className}|${e.classSource ?? "phb"}|${e.source}`.toLowerCase(); return db.get("subclass", uid) ? {kind: "subclass", uid} : undefined; }
	const kind = KIND[PROP[tag] ?? tag];
	if (e.prop === "monsterFluff" && !db.get("creature", `${e.name}|${e.source}`.toLowerCase())) { const uid = `${e.name}|${e.source}`.toLowerCase(); return db.get("lore", uid) ? {kind: "lore", uid} : undefined; }
	const uid = kind && find(db, kind, kind === "deity" ? `${e.name}|${e.pantheon ?? ""}|${e.source ?? ""}` : kind === "card" ? `${e.name}|${e.set}|${e.source ?? ""}` : `${e.name}|${e.source ?? ""}`);
	return kind && uid ? {kind, uid} : undefined;
}

/** The entry a tag points at. References that leave out the book mean the 2014 one, and some 2024 names moved. */
function find (db: Db, kind: Kind, body: string): string | undefined {
	const [name, src, third] = body.split("|").map(x => x.trim().toLowerCase());
	const as = (uid: string) => (db.get(kind, uid) ? uid : undefined);
	if (kind === "classFeature") return as(classUid(body));
	if (kind === "subclassFeature") return as(subclassUid(body));
	if (kind === "card") return as(`${name}|${src}|${third || "dmg"}`);
	if (kind === "deity") return as(`${name}|${src || "forgotten realms"}|${third || "phb"}`);
	for (const s of [src, "phb", "dmg", "mm", "xphb", "xdmg", "xmm", "gos", "mtf", "hf"]) if (s && db.get(kind, `${name}|${s}`)) return `${name}|${s}`;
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
