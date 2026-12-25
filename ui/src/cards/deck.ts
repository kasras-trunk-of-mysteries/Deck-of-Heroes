// What lies on the table for each big decision, built from the rules data.
import {closed, coins, lineageName, plain, readingOf, SIZE, suppliesOf, worldOf, type Character, type Choice, type Db, type Ent, type Kind, type Sheet, type Shelf} from "../../../engine/index.ts";
import {ABILITY_NAME, cap, printed, type Ability} from "../../../engine/index.ts";
import {subclassFeatureUid} from "../../../engine/loader/load.ts";
import {itemLine, spellLine} from "../lib/facts.ts";
import {firstLine} from "../lib/rich.ts";
import artList from "../../../art/art.json";
import familyList from "../../../art/family.json";

export interface DeckItem { /** What a card of the supplies stands for, and how many are in the pack. */ item?: {uid: string; spell?: string}; held?: number; sort?: Shelf; /** Its heading in the index, in place of the book. */ under?: string; /** Belongs to the world the campaign plays in. */ home?: boolean; id: string; title: string; line?: string; facts?: string[]; art?: string; blocked?: string; star?: string; kind?: Kind; uid?: string; /** Named when it isn't the edition's own Player's Handbook. */ book?: string; /** Words the search also looks at. */ also?: string }

const PICTURES = new Set(Object.keys(artList));
export const pictures = [...PICTURES];
export const artOf = (key?: string): string | undefined => (key && PICTURES.has(key) ? `/art/${key.replace("/", "-").replaceAll(" ", "-")}.webp` : undefined);
const FOCUS = new Map(Object.entries(artList as Record<string, {focus?: number}>).map(([k, a]) => [artOf(k), a.focus ?? 22]));
/** Which part of a picture stays in view when a card shows only a strip of it. */
export const focus = (url?: string): string => `50% ${FOCUS.get(url) ?? 22}%`;
const FAMILY = familyList as Record<string, string>;
/** The card's own picture, or the one it shares with its kin: a lineage in brackets with its species, a subclass with others of the same spirit. */
export const artFor = (kind: string, name: string, like?: string): string | undefined => {
	const full = `${kind}/${name.toLowerCase()}`, short = full.replace(/ \(.*/, "");
	return artOf(full) ?? artOf(FAMILY[full]) ?? artOf(short) ?? artOf(FAMILY[short]) ?? (like ? artFor(kind, like.split("|")[0]) : undefined);
};

const or = (x: string[]) => (x.length < 3 ? x.join(" or ") : `${x.slice(0, -1).join(", ")} or ${x.at(-1)}`);
/** What belongs to the campaign's world comes first, then the Player's Handbook, then the other books, each in order of name. */
const openFirst = (a: DeckItem, b: DeckItem) => Number(!!a.blocked) - Number(!!b.blocked) || Number(!!b.home) - Number(!!a.home) || Number(!!a.book) - Number(!!b.book) || a.title.localeCompare(b.title);
const edition = (db: Db, c: Character, kind: Kind): Ent[] => db.all(kind).filter(e => !closed(db, e, c));
const home = (c: Character, e: Ent): boolean | undefined => worldOf(c)?.books.includes(e.source) || undefined;
const core = (c: Character): string => (c.edition === "2024" ? "XPHB" : "PHB");
const book = (db: Db, c: Character, e: Ent): string | undefined => (e.source === core(c) ? undefined : db.bookName(e.source));
/** How many entries of this kind are put away: the other edition's, and older printings. */
export const putAway = (db: Db, c: Character, kind: Kind): number => db.all(kind).filter(e => !e._versionBase && closed(db, e, c)).length;

/** Plain answers to "What does your hero do when trouble comes?" and the classes each fits. Only a help for finding a card. */
export const LEANINGS: Record<string, string[]> = {
	"Fight up close": ["barbarian", "fighter", "monk", "paladin", "warrior", "death knight", "demon hunter", "warrior sidekick"],
	"Shoot from afar": ["fighter", "ranger", "rogue", "hunter", "artificer"],
	"Cast spells": ["wizard", "sorcerer", "warlock", "bard", "cleric", "druid", "artificer", "mage", "evoker", "priest", "shaman", "mystic", "spellcaster sidekick"],
	"Heal and protect": ["cleric", "druid", "bard", "paladin", "priest", "shaman", "evoker"],
	"Sneak and trick": ["rogue", "bard", "monk", "ranger", "expert sidekick"],
	"Call on beasts": ["druid", "ranger", "hunter"],
};
export function classDeck (db: Db, c: Character, likes?: Map<string, {likes: string; primary: string; complexity: string}>): DeckItem[] {
	return edition(db, c, "class").map(e => {
		const l = likes?.get(e.name.toLowerCase());
		return {
			home: home(c, e), id: e._uid, title: e.name, kind: "class" as Kind, uid: e._uid, art: artFor("class", e.name), book: book(db, c, e),
			line: firstLine(db.fluff.get(`class:${e._uid}`)),
			facts: l ? [`Likes ${l.likes.toLowerCase()}`, l.primary, `Complexity: ${l.complexity.toLowerCase()}`] : e.isSidekick ? ["Follows another hero", "Starts from any creature's stat block"] : [or((e.primaryAbility ?? []).flatMap((a: any) => Object.keys(a)).map((a: string) => ABILITY_NAME[a as Ability])), e.hd ? `Hit Die d${e.hd.faces}` : ""].filter(Boolean),
		};
	}).sort(openFirst);
}

export function speciesDeck (db: Db, c: Character): DeckItem[] {
	return edition(db, c, "species").filter(e => !e._versionBase).map(e => ({
		home: home(c, e), id: e._uid, title: e.name, kind: "species" as Kind, uid: e._uid, art: artFor("species", e.name, e._like), book: book(db, c, e),
		line: firstLine(db.fluff.get(`species:${e._uid}`)),
		facts: [`${or(e.size.map((s: string) => SIZE[s] ?? "Small, later Medium"))}, speed ${typeof e.speed === "number" ? e.speed : e.speed.walk}`],
	})).sort(openFirst);
}

export function backgroundDeck (db: Db, c: Character): DeckItem[] {
	const cls = c.levels[0] ? db.get("class", c.levels[0].cls) : undefined;
	const wants: string[] = (cls?.primaryAbility ?? []).flatMap((a: any) => Object.keys(a));
	return edition(db, c, "background").map(e => {
		const from: Ability[] = e.ability?.[0]?.choose?.weighted?.from ?? [];
		const feat = Object.entries(e.feats?.[0] ?? {}).find(([, v]) => v === true)?.[0];
		return {
			home: home(c, e), id: e._uid, title: e.name, kind: "background" as Kind, uid: e._uid, art: artFor("background", e.name, e._like), book: book(db, c, e),
			line: firstLine(db.fluff.get(`background:${e._uid}`)),
			facts: [from.map(a => ABILITY_NAME[a]).join(", "), Object.keys(e.skillProficiencies?.[0] ?? {}).map(cap).join(", "), feat && db.get("feat", feat) ? printed(db.need("feat", feat)) : ""].filter(Boolean),
			star: cls && from.some(a => wants.includes(a)) ? `Raises ${ABILITY_NAME[from.find(a => wants.includes(a))!]}` : undefined,
		};
	}).sort(openFirst);
}

/** A scroll shows the school of its spell, everything else the picture of its kind. */
const SCHOOL_ART: Record<string, string> = {A: "theme/abjuration", C: "theme/genie", D: "theme/divination", E: "theme/enchantress", V: "theme/fire", I: "theme/illusion", N: "theme/bones", T: "theme/alchemy"};
const supplyArt = (e: Ent, sort: Shelf, spell?: Ent): string | undefined => (spell ? artOf(SCHOOL_ART[spell.school]) : sort === "scroll" ? artOf("theme/books") : (sort === "potion" && /healing|rejuvenation|vitality|heroism|health|longevity/i.test(e.name) ? artOf("theme/mirror") : undefined) ?? (/bomb|grenade|dynamite|gunpowder|fire|acid|orb of/i.test(e.name) && sort === "other" ? artOf("theme/fire") : undefined) ?? artOf(`supply/${sort}`));
/** Everything that gets used up. What the hero carries lies in front, then the plain and cheap before the rare. */
export function supplyDeck (db: Db, c: Character, s: Sheet): DeckItem[] {
	const held = new Map<string, number>();
	for (const g of s.gear) held.set(g.key, (held.get(g.key) ?? 0) + g.qty);
	const RARE = ["none", "unknown", "common", "uncommon", "rare", "very rare", "legendary", "artifact"];
	const deck = suppliesOf(db, c, e => !closed(db, e, c)).map(({key, uid, spell, ent, shelf}): DeckItem & {rank: number} => {
		const n = held.get(key) ?? 0, magic = ent.rarity && !["none", "unknown"].includes(ent.rarity);
		const r = spell ? readingOf(s, c, ent, spell) : undefined;
		const facts = spell ? [spellLine(spell), [r!.dc && `Save DC ${r!.dc}`, r!.hit && `+${r!.hit} to hit`].filter(Boolean).join(", "), r!.mine ? (r!.check ? `DC ${r!.check} check to cast it` : "") : "Not on your spell list"]
			: [magic ? cap(ent.rarity) : "", ent.value != null && !magic ? coins(ent.value) : ""];
		return {
			id: key, title: ent.name, kind: spell ? "spell" : "item", uid: spell ? spell._uid : uid, item: {uid, spell: spell?._uid}, sort: shelf, held: n || undefined, home: home(c, spell ?? ent), book: book(db, c, spell ?? ent), art: supplyArt(ent, shelf, spell),
			line: firstLine(spell ?? ent) || itemLine(db, ent), facts: facts.filter(Boolean) as string[], star: n ? `${n} in your pack` : undefined, under: spell ? (spell.level ? `Level ${spell.level}` : "Cantrips") : magic ? cap(ent.rarity) : "Without magic",
			rank: spell ? spell.level * 2 + (r!.mine ? 0 : 100) : ent.name === "Potion of Healing" ? -1 : RARE.indexOf(ent.rarity ?? "none"),
		};
	});
	return deck.sort((a, b) => Number(!!b.held) - Number(!!a.held) || a.rank - b.rank || a.title.localeCompare(b.title));
}

/** Subclasses, lineages, sizes and gear packages. */
export function choiceDeck (db: Db, choice: Choice): DeckItem[] {
	return choice.options.map(o => {
		const e = o.kind && o.uid ? db.get(o.kind, o.uid) : undefined;
		if (choice.kind === "subclass") return {id: o.id, title: o.label, kind: "subclass", uid: o.uid, art: artFor("subclass", o.label), blocked: o.blocked, line: subclassLine(db, e!), book: o.note && !/^Player's Handbook/.test(o.note) ? o.note : undefined};
		if (choice.kind === "lineage") return {id: o.id, title: o.label, kind: "species", uid: o.uid, blocked: o.blocked, line: lineageLine(e!)};
		if (choice.kind === "gear") return {id: o.id, title: o.label, blocked: o.blocked, facts: o.lines};
		return {id: o.id, title: o.label, blocked: o.blocked, line: cap(o.lines?.[0]?.charAt(0) ?? "") + (o.lines?.[0]?.slice(1) ?? "")};
	});
}
/** The book opens each subclass with one line in italics, then an introduction. */
function subclassLine (db: Db, e: Ent): string {
	const uid = String(e.subclassFeatures[0]).split("|");
	const f = db.get("subclassFeature", subclassFeatureUid(String(e.subclassFeatures[0])));
	void uid;
	// "3rd-level Rune Knight feature" says nothing about it, so the next line is used
	return firstLine(f, 60, /^\d+\w\w-level .+ feature$/);
}
/** What sets this lineage apart: the sentences of the traits it changes. */
function lineageLine (e: Ent): string {
	const t = e.entries.find((x: any) => /Lineage|Legacy|Ancestry|Variable Trait|Fey Step|Shifting|Revelation/.test(x.name ?? "") && /[(;]/.test(x.name)) ?? e.entries.find((x: any) => /Lineage|Legacy|Ancestry|Resistance/.test(x.name ?? ""));
	return firstLine(t, 170) || plain(lineageName(e));
}
