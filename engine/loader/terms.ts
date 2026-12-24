// The words of the game, each with the rule that explains it in the hero's own edition. The 2024 book has a glossary, which the data
// holds as rules of their own. The 2014 book explains its words in its chapters, so those sections are looked up here.
import type {Ent} from "./copy.ts";
import type {Db, Kind} from "./load.ts";
import type {Edition} from "../model.ts";

interface Term { name: string; /** Chapter and sections, each somewhere inside the one before. */ at: string[]; book?: "dmg"; /** Without its named subsections. */ own?: boolean; /** Other words that lead here. */ words?: string[] }
const t = (name: string, at: string, more: Partial<Term> = {}): Term => ({name, at: at.split(" > "), ...more});

export const TERMS: Record<Edition, Term[]> = {
	2014: [
		t("Ability Check", "Using Ability Scores > Ability Checks", {own: true, words: ["check"]}),
		t("Ability Modifier", "Using Ability Scores > Ability Scores and Modifiers", {words: ["ability score"]}),
		t("Advantage and Disadvantage", "Using Ability Scores > Advantage and Disadvantage", {words: ["advantage", "disadvantage"]}),
		t("Proficiency Bonus", "Using Ability Scores > Proficiency Bonus", {words: ["proficiency"]}),
		t("Passive Perception", "Using Ability Scores > Hiding > Passive Perception"),
		t("Passive Check", "Using Ability Scores > Ability Checks > Passive Checks"),
		t("Saving Throw", "Using Ability Scores > Saving Throws", {words: ["save"]}),
		t("Armor Class", "Using Ability Scores > Dexterity > Armor Class", {words: ["ac"]}),
		t("Carrying Capacity", "Using Ability Scores > Lifting and Carrying"),
		t("Initiative", "Combat > Initiative"),
		t("Your Turn", "Combat > Your Turn", {own: true}),
		t("Action", "Combat > Actions in Combat"),
		t("Bonus Action", "Combat > Bonus Actions"),
		t("Reaction", "Combat > Reactions"),
		t("Attack Roll", "Combat > Making an Attack > Attack Rolls"),
		t("Melee Attack", "Combat > Melee Attacks", {words: ["unarmed strike", "reach"]}),
		t("Ranged Attack", "Combat > Ranged Attacks", {words: ["weapon range"]}),
		t("Cover", "Combat > Cover", {words: ["half cover", "three quarters cover", "total cover"]}),
		t("Difficult Terrain", "Combat > Movement and Position > Difficult Terrain"),
		t("Creature Size", "Combat > Creature Size", {words: ["size"]}),
		t("Hit Points", "Combat > Damage and Healing > Hit Points", {words: ["hit point", "hit point maximum"]}),
		t("Healing", "Combat > Damage and Healing > Healing"),
		t("Temporary Hit Points", "Combat > Damage and Healing > Temporary Hit Points", {words: ["temporary hit point"]}),
		t("Critical Hit", "Combat > Damage Rolls > Critical Hits"),
		t("Damage Roll", "Combat > Damage Rolls", {own: true}),
		t("Damage Types", "Combat > Damage Rolls > Damage Types", {words: ["damage type"]}),
		t("Resistance and Vulnerability", "Combat > Damage Resistance and Vulnerability", {words: ["resistance", "vulnerability"]}),
		t("Dropping to 0 Hit Points", "Combat > Dropping to 0 Hit Points"),
		t("Death Saving Throw", "Combat > Dropping to 0 Hit Points > Death Saving Throws", {words: ["death save"]}),
		t("Stable", "Combat > Dropping to 0 Hit Points > Stabilizing a Creature"),
		t("Hit Dice", "Step-by-Step Characters > Hit Points and Hit Dice", {words: ["hit die", "hit point dice", "hit point die"]}),
		t("Speed", "Adventuring > Movement > Speed", {own: true}),
		t("Climbing, Swimming, and Crawling", "Adventuring > Climbing, Swimming, and Crawling", {words: ["climb speed", "climbing", "swim speed", "swimming", "crawling"]}),
		t("Flying", "Combat > Flying Movement", {words: ["fly speed", "hover"]}),
		t("Jumping", "Adventuring > Jumping", {words: ["long jump", "high jump"]}),
		t("Falling", "Adventuring > The Environment > Falling"),
		t("Vision and Light", "Adventuring > Vision and Light", {own: true, words: ["bright light", "dim light", "darkness", "lightly obscured", "heavily obscured"]}),
		t("Short Rest", "Adventuring > Resting > Short Rest"),
		t("Long Rest", "Adventuring > Resting > Long Rest"),
		t("Alignment", "Personality and Background > Character Details > Alignment", {own: true}),
		t("Spell Level", "Spellcasting > What is a Spell? > Spell Level"),
		t("Prepared Spell", "Spellcasting > Known and Prepared Spells", {words: ["spells known", "prepared"]}),
		t("Spell Slot", "Spellcasting > What is a Spell? > Spell Slots"),
		t("Cantrip", "Spellcasting > Cantrips"),
		t("Ritual", "Spellcasting > Rituals"),
		t("Casting Time", "Spellcasting > Casting a Spell > Casting Time"),
		t("Spell Range", "Spellcasting > Casting a Spell > Range"),
		t("Components", "Spellcasting > Casting a Spell > Components"),
		t("Duration", "Spellcasting > Casting a Spell > Duration"),
		t("Target", "Spellcasting > Casting a Spell > Targets"),
		t("Area of Effect", "Spellcasting > Areas of Effect", {words: ["cone", "cube", "cylinder", "line", "sphere"]}),
		t("Spell Save DC", "Spellcasting > Casting a Spell > Saving Throws"),
		t("Spell Attack", "Spellcasting > Casting a Spell > Attack Rolls"),
		t("School of Magic", "Spellcasting > The Schools of Magic"),
		t("Attunement", "Treasure > Magic Items > Attunement", {book: "dmg"}),
		t("Charges", "Treasure > Activating an Item > Charges", {book: "dmg"}),
	],
	2024: [
		t("Ability Modifier", "Chapter 1: Playing the Game > The Six Abilities > Ability Modifiers", {words: ["ability score"]}),
		t("Proficiency Bonus", "Chapter 1: Playing the Game > Proficiency", {own: true}),
		t("Your Turn", "Chapter 1: Playing the Game > Combat > Your Turn", {own: true}),
		t("Dropping to 0 Hit Points", "Chapter 1: Playing the Game > Damage and Healing > Dropping to 0 Hit Points"),
		t("Death Saving Throw", "Chapter 1: Playing the Game > Dropping to 0 Hit Points > Death Saving Throws", {words: ["death save"]}),
		t("Temporary Hit Points", "Chapter 1: Playing the Game > Damage and Healing > Temporary Hit Points", {words: ["temporary hit point"]}),
		t("Weapon Mastery", "Chapter 6: Equipment > Weapons > Mastery Properties", {own: true, words: ["mastery property", "mastery"]}),
		t("Spell Level", "Chapter 7: Spells > Casting Spells > Spell Level", {own: true}),
		t("Prepared Spell", "Chapter 7: Spells > Gaining Spells > Preparing Spells", {words: ["prepared"]}),
		t("Spell Slot", "Chapter 7: Spells > Spell Level > Spell Slots"),
		t("Casting Time", "Chapter 7: Spells > Casting Spells > Casting Time"),
		t("Spell Range", "Chapter 7: Spells > Casting Spells > Range"),
		t("Components", "Chapter 7: Spells > Casting Spells > Components"),
		t("Duration", "Chapter 7: Spells > Casting Spells > Duration"),
		t("Spell Save DC", "Chapter 7: Spells > Casting Spells > Effects > Saving Throws"),
		t("Charges", "Chapter 7: Treasure > Activating a Magic Item > Charges", {book: "dmg"}),
	],
};
/** Short forms the 2024 glossary lists under a longer name. */
const SHORT: Record<string, string> = {"half cover": "cover", "three quarters cover": "cover", "total cover": "cover", "hit dice": "hit point dice", "hit die": "hit point dice", "hit point die": "hit point dice", "hit point": "hit points", ac: "armor class", save: "saving throw", "damage type": "damage types", "spell attack roll": "spell attack"};

/** The first name is a chapter. The others may lie deeper than one level, and a name can occur twice, so every match is tried. */
const sectionAt = (data: any[], at: string[]): any => {
	const inside = (x: any, name: string): any[] => (Array.isArray(x) ? x.flatMap(y => inside(y, name)) : x && typeof x === "object" ? [...(x.name === name && x.entries ? [x] : []), ...inside(x.entries, name), ...inside(x.items, name)] : []);
	const follow = (here: any, rest: string[]): any => {
		if (!rest.length) return here;
		for (const next of inside([here.entries, here.items], rest[0])) { const got = follow(next, rest.slice(1)); if (got) return got; }
		return undefined;
	};
	const chapter = data.find(c => c.name === at[0]);
	return chapter && follow(chapter, at.slice(1));
};

/** Files needed besides the rules themselves. */
export const TERM_BOOKS = {phb: "book/book-phb.json", xphb: "book/book-xphb.json", dmg: "book/book-dmg.json", xdmg: "book/book-xdmg.json"};

/** Adds the sections of the rulebooks that explain a word. Fails if one of them has moved. */
export function addTerms (db: Db, books: Record<keyof typeof TERM_BOOKS, any>): void {
	for (const [edition, list] of Object.entries(TERMS) as [Edition, Term[]][]) {
		const core = edition === "2024" ? "xphb" : "phb", rules = edition === "2024" ? "xdmg" : "dmg";
		db.add("term", list.map((x): Ent => {
			const s = sectionAt(books[x.book ? rules : core].bookData[0].data, x.at);
			if (!s) throw new Error(`The rulebook's section "${x.at.join(" > ")}" has moved.`);
			return {name: x.name, source: core.toUpperCase(), entries: x.own ? s.entries.filter((e: any) => typeof e === "string" || !e.name) : s.entries, _words: x.words ?? []};
		}));
	}
}

const RULE_KINDS: Kind[] = ["term", "condition", "status", "variantrule", "action", "sense", "disease"];
/** Kinds whose text is a rule of the game rather than something a hero has. They are read in the hero's own edition. */
export const isRule = (kind: Kind): boolean => RULE_KINDS.includes(kind) || kind === "skill" || kind === "itemProperty" || kind === "itemMastery";

const maps = new WeakMap<Db, Record<Edition, Map<string, {kind: Kind; uid: string; name: string}>>>();
const bare = (s: string): string => s.toLowerCase().replace(/ \[.*\]$/, "").replace(/[-–]/g, " ").trim();
function mapOf (db: Db, edition: Edition): Map<string, {kind: Kind; uid: string; name: string}> {
	let had = maps.get(db);
	if (!had) {
		had = {2014: new Map(), 2024: new Map()};
		for (const [ed, src] of [["2014", ["PHB"]], ["2024", ["XPHB"]]] as [Edition, string[]][]) {
			const m = had[ed];
			const put = (word: string, e: Ent) => { if (!m.has(word)) m.set(word, {kind: e._kind, uid: e._uid, name: e.name.replace(/ \[.*\]$/, "")}); };
			// What the 2014 book calls a variant isn't one of its words, except for Inspiration
			const list = [...RULE_KINDS, "skill" as Kind].flatMap(k => db.all(k).filter(e => src.includes(e.source) && (ed === "2024" || k !== "variantrule" || e.name === "Inspiration")));
			for (const e of list) put(bare(e.name), e);
			for (const e of list) for (const w of e._words ?? []) put(w, e);
			// The older book has no entry of its own for this sense
			for (const e of db.all("sense")) if (ed === "2014" && e.source === "MM") put(bare(e.name), e);
		}
		maps.set(db, had);
	}
	return had[edition];
}

/** The rule that explains a word in this edition, or nothing if its books have none. */
export function lookUp (db: Db, edition: Edition, word: string): {kind: Kind; uid: string; name: string} | undefined {
	const m = mapOf(db, edition), w = bare(word);
	for (const x of [w, SHORT[w], w.replace(/ies$/, "y"), w.replace(/s$/, "")]) { const got = x ? m.get(x) : undefined; if (got) return got; }
	return undefined;
}

/** Every word this edition explains, by name. */
export const glossary = (db: Db, edition: Edition): {kind: Kind; uid: string; name: string}[] => [...new Map([...mapOf(db, edition).values()].map(x => [x.uid + x.kind, x])).values()].sort((a, b) => a.name.localeCompare(b.name));

/** Words that are linked wherever the book's text uses them. Only ones that can't mean anything else in a sentence. */
export const IN_TEXT = new RegExp(`\\b(${[
	"bonus actions?", "reactions?", "(?:death )?saving throws?", "ability checks?", "attack rolls?", "spell attacks?", "(?:dis)?advantage(?= (?:on|to|against|with|when|if|while)\\b)", "short rests?", "long rests?", "concentration", "concentrating",
	"difficult terrain", "temporary hit points?", "hit (?:point )?(?:dice|die)", "proficiency bonus", "spell slots?", "cantrips?", "ritual", "armor class", "initiative", "opportunity attacks?", "critical hits?",
	"(?:half|three-quarters|total) cover", "unarmed strikes?", "(?:dim|bright) light", "(?:lightly|heavily) obscured", "heroic inspiration", "resistance(?= to\\b)", "vulnerability(?= to\\b)", "attunement",
	"blinded", "charmed", "deafened", "frightened", "grappled", "incapacitated", "invisible", "paralyzed", "petrified", "poisoned", "prone", "restrained", "stunned", "unconscious", "exhaustion", "surprised",
	"darkvision", "blindsight", "truesight", "tremorsense",
].join("|")})\\b`, "gi");
/** Forms of a word that its rule goes by another name for. */
export const FORM: Record<string, string> = {concentrating: "concentration"};
