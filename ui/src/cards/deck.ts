// What lies on the table for each big decision, built from the rules data.
import {closed, lineageName, plain, SIZE, type Character, type Choice, type Db, type Ent, type Kind} from "../../../engine/index.ts";
import {ABILITY_NAME, cap, printed, type Ability} from "../../../engine/index.ts";
import {firstLine} from "../lib/rich.ts";
import artList from "../../../art/art.json";

export interface DeckItem { id: string; title: string; line?: string; facts?: string[]; art?: string; blocked?: string; star?: string; kind?: Kind; uid?: string }

const PICTURES = new Set(Object.keys(artList));
export const pictures = [...PICTURES];
export const artOf = (key: string): string | undefined => (PICTURES.has(key) ? `/art/${key.replace("/", "-").replaceAll(" ", "-")}.webp` : undefined);
const FOCUS = new Map(Object.entries(artList as Record<string, {focus?: number}>).map(([k, a]) => [artOf(k), a.focus ?? 22]));
/** Which part of a picture stays in view when a card shows only a strip of it. */
export const focus = (url?: string): string => `50% ${FOCUS.get(url) ?? 22}%`;
export const artFor = (kind: string, name: string): string | undefined => artOf(`${kind}/${name.toLowerCase()}`);

const or = (x: string[]) => (x.length < 3 ? x.join(" or ") : `${x.slice(0, -1).join(", ")} or ${x.at(-1)}`);
const openFirst = (a: DeckItem, b: DeckItem) => Number(!!a.blocked) - Number(!!b.blocked) || a.title.localeCompare(b.title);
const edition = (db: Db, c: Character, kind: Kind): Ent[] => db.all(kind).filter(e => { const why = closed(db, e, c); return !why || (why === "Not reviewed yet" && e.source === (c.edition === "2024" ? "XPHB" : "PHB")); });

export function classDeck (db: Db, c: Character, likes?: Map<string, {likes: string; primary: string; complexity: string}>): DeckItem[] {
	return edition(db, c, "class").map(e => {
		const l = likes?.get(e.name.toLowerCase());
		return {
			id: e._uid, title: e.name, kind: "class" as Kind, uid: e._uid, art: artFor("class", e.name), blocked: closed(db, e, c),
			line: firstLine(db.fluff.get(`class:${e._uid}`)),
			facts: l ? [`Likes ${l.likes.toLowerCase()}`, l.primary, `Complexity: ${l.complexity.toLowerCase()}`] : undefined,
		};
	}).sort(openFirst);
}

export function speciesDeck (db: Db, c: Character): DeckItem[] {
	return edition(db, c, "species").filter(e => !e._versionBase).map(e => ({
		id: e._uid, title: e.name, kind: "species" as Kind, uid: e._uid, art: artFor("species", e.name), blocked: closed(db, e, c),
		line: firstLine(db.fluff.get(`species:${e._uid}`)),
		facts: [`${or(e.size.map((s: string) => SIZE[s]))}, speed ${typeof e.speed === "number" ? e.speed : e.speed.walk}`],
	})).sort(openFirst);
}

export function backgroundDeck (db: Db, c: Character): DeckItem[] {
	const cls = c.levels[0] ? db.get("class", c.levels[0].cls) : undefined;
	const wants: string[] = (cls?.primaryAbility ?? []).flatMap((a: any) => Object.keys(a));
	return edition(db, c, "background").map(e => {
		const from: Ability[] = e.ability?.[0]?.choose?.weighted?.from ?? [];
		const feat = Object.keys(e.feats?.[0] ?? {})[0];
		return {
			id: e._uid, title: e.name, kind: "background" as Kind, uid: e._uid, art: artFor("background", e.name), blocked: closed(db, e, c),
			line: firstLine(db.fluff.get(`background:${e._uid}`)),
			facts: [from.map(a => ABILITY_NAME[a]).join(", "), Object.keys(e.skillProficiencies?.[0] ?? {}).map(cap).join(", "), feat ? printed(db.need("feat", feat)) : ""].filter(Boolean),
			star: cls && from.some(a => wants.includes(a)) ? `Raises ${ABILITY_NAME[from.find(a => wants.includes(a))!]}` : undefined,
		};
	}).sort(openFirst);
}

/** Subclasses, lineages, sizes and gear packages. */
export function choiceDeck (db: Db, choice: Choice): DeckItem[] {
	return choice.options.map(o => {
		const e = o.kind && o.uid ? db.get(o.kind, o.uid) : undefined;
		if (choice.kind === "subclass") return {id: o.id, title: o.label, kind: "subclass", uid: o.uid, art: artFor("subclass", o.label), blocked: o.blocked, line: subclassLine(db, e!)};
		if (choice.kind === "lineage") return {id: o.id, title: o.label, kind: "species", uid: o.uid, blocked: o.blocked, line: lineageLine(e!)};
		if (choice.kind === "gear") return {id: o.id, title: o.label, blocked: o.blocked, facts: o.lines};
		return {id: o.id, title: o.label, blocked: o.blocked, line: cap(o.lines?.[0]?.charAt(0) ?? "") + (o.lines?.[0]?.slice(1) ?? "")};
	});
}
/** The book opens each subclass with one line in italics, then an introduction. */
function subclassLine (db: Db, e: Ent): string {
	const uid = String(e.subclassFeatures[0]).split("|");
	const f = db.all("subclassFeature").find(x => x.name === uid[0] && x.className === e.className && x.classSource === e.classSource && x.subclassShortName === e.shortName && x.source === e.source && x.level === Number(uid[5]));
	return firstLine(f, 60);
}
/** What sets this lineage apart: the sentences of the traits it changes. */
function lineageLine (e: Ent): string {
	const t = e.entries.find((x: any) => /Lineage|Legacy|Ancestry/.test(x.name ?? "") && x.name.includes("(")) ?? e.entries.find((x: any) => /Lineage|Legacy|Ancestry|Resistance/.test(x.name ?? ""));
	return firstLine(t, 170) || plain(lineageName(e));
}
