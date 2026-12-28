// Reads the downloaded rules data and returns one resolved, indexed database.
// Nothing is dropped here: excluded books are only marked, so the app can list them.
import {clone, getVersions, identity, mapStrings, resolveCopies, type Ent} from "./copy.ts";
import {curses} from "../derive/cursed.ts";
import {createVariants, selfInherit} from "./items.ts";
import {mergeSubraces} from "./species.ts";
import {withVariantVersions} from "./creatures.ts";

export type {Ent} from "./copy.ts";
export type ReadJson = (path: string) => Promise<any>;

export const DATA_VERSION = "2.42.0";

export type Shelf = "core" | "crossover" | "nonstandard" | "playtest";

export interface Book { source: string; name: string; published: string; group: string; shelf: Shelf }

// Books that 5etools marks as non-standard, limited to those with character options
const NONSTANDARD = new Set(["OGA", "LLK", "LR", "TTP", "AWM", "AitFR-AVT", "PL"]);
const CROSSOVER = new Set(["WoW"]);
// Sources that hold entries but have no line in books.json
const EXTRA_BOOKS: Record<string, [string, string]> = {
	EEPC: ["Elemental Evil Player's Companion", "2015-03-10"],
	UATheMysticClass: ["Unearthed Arcana: The Mystic Class", "2017-03-13"],
	TftYP: ["Tales from the Yawning Portal", "2017-04-04"], ESK: ["Essentials Kit", "2019-06-24"], RoTOS: ["The Rise of Tiamat Online Supplement", "2014-11-04"], EET: ["Elemental Evil: Trinkets", "2015-03-10"],
	DrDe: ["Dragon Delves", "2025-07-08"], VD: ["Vecna Dossier", "2022-06-09"], "HAT-LMI": ["Honor Among Thieves: Legendary Magic Items", "2023-03-31"],
	MCV2DC: ["Monstrous Compendium Volume 2: Dragonlance Creatures", "2022-12-05"], MCV3MC: ["Monstrous Compendium Volume 3: Minecraft Creatures", "2023-03-28"], MFF: ["Mordenkainen's Fiendish Folio", "2019-11-12"],
	MisMV1: ["Misplaced Monsters: Volume 1", "2023-05-03"], MisMV2: ["Misplaced Monsters: Volume 2", "2026-12-02"], SADS: ["Sapphire Anniversary Dice Set", "2019-12-12"], HFDoMM: ["Heroes' Feast: The Deck of Many Morsels", "2026-09-15"],
};
export const shelfOf = (source: string): Shelf =>
	/^X?UA/.test(source) ? "playtest"
		: CROSSOVER.has(source) ? "crossover"
			: source.startsWith("PS") || NONSTANDARD.has(source) ? "nonstandard"
				: "core";

export type Kind =
	| "class" | "subclass" | "classFeature" | "subclassFeature" | "species" | "background" | "feat" | "optionalfeature"
	| "spell" | "item" | "itemType" | "itemProperty" | "itemMastery" | "language" | "deity" | "charoption" | "reward"
	| "psionic" | "creature" | "skill" | "sense" | "condition" | "disease" | "status" | "action" | "variantrule"
	/** A section of a rulebook that explains a word of the game. */
	| "term"
	/** What a book tells about a family of creatures that has no stat block. */
	| "lore"
	/** A faction, guild, god, patron, company position, club, job or fellow student, cut out of a book's chapter. */
	| "group"
	/** A section of a chapter with rules a player uses: Bastions, downtime, life stories. */
	| "section"
	/** A room of a Bastion. */
	| "facility"
	/** Lycanthropy and vampirism as something a character has, put together from the Monster Manual's rule and the creature. */
	| "curse"
	/** What only the Omniscient Grimoire shows, see `more.ts`. */
	| "trap" | "hazard" | "object" | "cult" | "boon" | "deck" | "card" | "table" | "recipe" | "vehicle" | "upgrade" | "pattern";

export class Db {
	books = new Map<string, Book>();
	fluff = new Map<string, Ent>();
	itemEntries = new Map<string, Ent>();
	itemTypeExtras: Ent[] = [];
	private lists = new Map<Kind, Ent[]>();
	private index = new Map<string, Ent>();

	/** Registers entries and stamps each one with its kind and identity. The first of two equal identities wins. */
	add (kind: Kind, ents: Ent[], idKind: string = kind): void {
		const list = this.lists.get(kind) || [];
		for (const e of ents) {
			e._kind = kind;
			e._uid = identity(idKind, e);
			list.push(e);
			const key = `${kind}:${e._uid}`;
			if (!this.index.has(key)) this.index.set(key, e);
		}
		this.lists.set(kind, list);
	}
	/** What the hero on the table has of their own, on top of the books. `worn` says whose it is. */
	worn = "";
	private mine = new Map<Kind, Ent[]>();
	private mineIndex = new Map<string, Ent>();
	private lines: string[] = [];
	lay (worn: string, own: {kind: Kind; ent: Ent; also?: string[]; line?: string}[]): void {
		this.worn = worn;
		this.mine.clear(); this.mineIndex.clear();
		for (const l of this.lines) this.fluff.delete(l);
		this.lines = [];
		for (const {kind, ent, also, line} of own) {
			this.mine.set(kind, [...(this.mine.get(kind) ?? this.lists.get(kind) ?? []), ent]);
			for (const u of [ent._uid, ...(also ?? [])]) { const k = `${kind}:${u.toLowerCase()}`; if (!this.index.has(k)) this.mineIndex.set(k, ent); }
			if (line) { const k = `${kind}:${ent._uid}`; this.fluff.set(k, {entries: [line]} as unknown as Ent); this.lines.push(k); }
		}
	}
	all (kind: Kind): Ent[] { return this.mine.get(kind) ?? this.lists.get(kind) ?? []; }
	kinds (): Kind[] { return [...this.lists.keys()]; }
	/** Looks up by full identity, e.g. `get("feat", "alert|xphb")`. */
	/** An item changed by the Dungeon Master has a mark behind its uid. Here it is the book's own. */
	get (kind: Kind, uid: string): Ent | undefined { const k = `${kind}:${(kind === "item" ? uid.split("#")[0] : uid).toLowerCase()}`; return this.index.get(k) ?? (this.mineIndex.size ? this.mineIndex.get(k) : undefined); }
	need (kind: Kind, uid: string): Ent {
		const e = this.get(kind, uid);
		if (!e) throw new Error(`${kind} "${uid}" is not in the rules data`);
		return e;
	}
	bookName (source: string): string { return source === "own" ? "Made by you" : this.books.get(source)?.name ?? source; }
}

const PHB = "phb";
const parts = (uid: string) => uid.toLowerCase().split("|").map(s => s.trim());

/** `Name|Class|ClassSource|Level|Source` with 5etools' defaults filled in. */
export function classFeatureUid (uid: string): string {
	const [name, cls, clsSrc, level, src] = parts(uid);
	const cs = clsSrc || PHB;
	return [name, cls, cs, level, src || cs].join("|");
}
export function subclassFeatureUid (uid: string): string {
	const [name, cls, clsSrc, sc, scSrc, level, src] = parts(uid);
	const ss = scSrc || PHB;
	return [name, cls, clsSrc || PHB, sc, ss, level, src || ss].join("|");
}
/** `Name|Source`, with the default source for references that leave it out. */
export function simpleUid (uid: string, fallback = PHB): string {
	const [name, src] = parts(uid);
	return `${name}|${src || fallback}`;
}

/** Lists damage types as the 2024 books print them: "Bludgeoning, Piercing, and Slashing". */
function damageList (val: any): string {
	const names = [val].flat().map((v: any) => (typeof v === "string" ? v[0].toUpperCase() + v.slice(1) : ""));
	if (names.length < 3) return names.join(" and ");
	return `${names.slice(0, -1).join(", ")}, and ${names.at(-1)}`;
}

/** Some items share one text, e.g. "{#itemEntry Ring of Resistance|DMG}", with blanks for the item's own details. */
function fillSharedText (db: Db, item: Ent): void {
	if (!item.entries?.some((e: any) => typeof e === "string" && e.startsWith("{#itemEntry "))) return;
	item.entries = item.entries.flatMap((e: any) => {
		const m = typeof e === "string" ? /^\{#itemEntry ([^}]+)\}$/.exec(e) : null;
		if (!m) return [e];
		const shared = db.itemEntries.get(simpleUid(m[1], "dmg"));
		if (!shared) throw new Error(`${item.name}: shared text "${m[1]}" not found`);
		return mapStrings(clone(shared.entriesTemplate), s => s.replace(/\{\{([^}]+)\}\}/g, (_, expr: string) => {
			const words = expr.trim().split(/\s+/);
			const val = words.at(-1)!.split(".").slice(1).reduce((a: any, k) => a?.[k], item);
			if (val == null) throw new Error(`${item.name}: shared text needs "${expr}"`);
			return words.length > 1 ? damageList(val) : String(val);
		}));
	});
}

export interface LoadOptions { onProgress?: (done: number, total: number) => void }

export async function loadRules (read: ReadJson, opts: LoadOptions = {}): Promise<Db> {
	const [classIndex, spellIndex, classFluffIndex, creatureIndex] = await Promise.all([read("class/index.json"), read("spells/index.json"), read("class/fluff-index.json"), read("bestiary/index.json")]);
	const creatureFiles = Object.values<string>(creatureIndex).map(f => `bestiary/${f}`);
	const classFiles = Object.values<string>(classIndex).map(f => `class/${f}`);
	const spellFiles = Object.values<string>(spellIndex).map(f => `spells/${f}`);
	const classFluffFiles = Object.values<string>(classFluffIndex).map(f => `class/${f}`);
	const single = [
		"books.json", "adventures.json", "races.json", "backgrounds.json", "feats.json", "optionalfeatures.json",
		"items.json", "items-base.json", "magicvariants.json", "languages.json", "deities.json", "charcreationoptions.json",
		"rewards.json", "skills.json", "senses.json", "conditionsdiseases.json", "actions.json", "variantrules.json", "psionics.json",
		"fluff-races.json", "fluff-backgrounds.json", "generated/gendata-spell-source-lookup.json",
		"bestiary/template.json", "bastions.json", "chapters.json",
	];
	const wanted = [...single, ...classFiles, ...spellFiles, ...classFluffFiles, ...creatureFiles];
	let done = 0;
	const raw = new Map<string, any>();
	await Promise.all(wanted.map(async f => {
		raw.set(f, await read(f));
		opts.onProgress?.(++done, wanted.length);
	}));
	const file = (f: string) => raw.get(f);
	const gather = (files: string[], prop: string): Ent[] => files.flatMap(f => file(f)[prop] || []);

	const db = new Db();
	for (const b of [...file("books.json").book, ...file("adventures.json").adventure]) {
		if (!db.books.has(b.source)) db.books.set(b.source, {source: b.source, name: b.name, published: b.published, group: b.group, shelf: shelfOf(b.source)});
	}
	for (const [source, [name, published]] of Object.entries(EXTRA_BOOKS)) {
		if (!db.books.has(source)) db.books.set(source, {source, name, published, group: "other", shelf: shelfOf(source)});
	}

	// Classes
	for (const kind of ["class", "subclass", "classFeature", "subclassFeature"] as const) {
		const list = gather(classFiles, kind);
		resolveCopies(kind, list);
		db.add(kind, list);
	}

	// Species: merge subraces, then expand lineages and other versions
	const races = file("races.json");
	resolveCopies("race", races.race);
	resolveCopies("subrace", races.subrace);
	const species = mergeSubraces(races.race, races.subrace);
	db.add("species", species.flatMap(r => [r, ...getVersions("race", r)]), "race");

	const flat: [Kind, string, string][] = [
		["background", "backgrounds.json", "background"],
		["feat", "feats.json", "feat"],
		["optionalfeature", "optionalfeatures.json", "optionalfeature"],
		["language", "languages.json", "language"],
		["deity", "deities.json", "deity"],
		["charoption", "charcreationoptions.json", "charoption"],
		["reward", "rewards.json", "reward"],
		// Rewards that stand only in the running text of an adventure
		["reward", "chapters.json", "tale"],
		["skill", "skills.json", "skill"],
		["sense", "senses.json", "sense"],
		["condition", "conditionsdiseases.json", "condition"],
		["disease", "conditionsdiseases.json", "disease"],
		["status", "conditionsdiseases.json", "status"],
		["action", "actions.json", "action"],
		["variantrule", "variantrules.json", "variantrule"],
		["psionic", "psionics.json", "psionic"],
		["group", "chapters.json", "group"],
		["section", "chapters.json", "section"],
		["facility", "bastions.json", "facility"],
	];
	for (const [kind, f, prop] of flat) {
		const list: Ent[] = file(f)[prop] || [];
		resolveCopies(kind, list);
		db.add(kind, list.flatMap(e => [e, ...getVersions(kind, e)]));
	}

	// Spells carry the classes, subclasses, feats and so on that list them
	const spells = gather(spellFiles, "spell");
	resolveCopies("spell", spells);
	const lookup = file("generated/gendata-spell-source-lookup.json");
	for (const s of spells) s._lists = lookup[s.source.toLowerCase()]?.[s.name.toLowerCase()] || {};
	db.add("spell", spells);

	// Items
	const base = file("items-base.json");
	const itemFile = file("items.json");
	const variants: Ent[] = file("magicvariants.json").magicvariant;
	for (const kind of ["itemType", "itemProperty"] as const) {
		resolveCopies(kind, base[kind]);
		db.add(kind, base[kind]);
	}
	db.add("itemMastery", base.itemMastery);
	for (const e of base.itemEntry || []) db.itemEntries.set(`${e.name}|${e.source}`.toLowerCase(), e);
	db.itemTypeExtras = base.itemTypeAdditionalEntries || [];
	const pool = [...itemFile.item, ...itemFile.itemGroup, ...base.baseitem];
	for (const list of [base.baseitem, itemFile.item, itemFile.itemGroup]) resolveCopies("item", list, pool);
	for (const b of base.baseitem) b._isBase = true;
	for (const g of itemFile.itemGroup) g._isGroup = true;
	resolveCopies("magicvariant", variants);
	const plain = variants.map(v => clone(v));
	for (const v of variants) { selfInherit(v); v._isVariant = true; }
	for (const v of plain) v.source ??= v.inherits.source;
	db.add("item", [...itemFile.item, ...base.baseitem, ...itemFile.itemGroup, ...createVariants(base.baseitem, plain), ...variants]);

	for (const i of db.all("item")) fillSharedText(db, i);

	// Creatures: companions, familiars, animal shapes and everything a spell can summon
	const templates: Ent[] = file("bestiary/template.json").monsterTemplate;
	resolveCopies("template", templates);
	const creatures = gather(creatureFiles, "monster");
	resolveCopies("creature", creatures, creatures, templates);
	db.add("creature", creatures.flatMap(m => [m, ...getVersions("creature", withVariantVersions(m), templates)]));

	db.add("curse", curses(db));

	// Introductory lines for the cards
	const addFluff = (kind: string, list: Ent[], idKind: string) => {
		for (const f of list) db.fluff.set(`${kind}:${identity(idKind, f)}`, f);
	};
	addFluff("class", gather(classFluffFiles, "classFluff"), "class");
	addFluff("subclass", gather(classFluffFiles, "subclassFluff"), "subclass");
	addFluff("species", file("fluff-races.json").raceFluff, "race");
	addFluff("background", file("fluff-backgrounds.json").backgroundFluff, "background");
	return db;
}
