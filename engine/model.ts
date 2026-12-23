// The saved character (decisions only) and the finished sheet (everything worked out from them).
import type {Kind} from "./loader/load.ts";
import type {Ent} from "./loader/copy.ts";

export type Ability = "str" | "dex" | "con" | "int" | "wis" | "cha";
export const ABILITIES: Ability[] = ["str", "dex", "con", "int", "wis", "cha"];
export const ABILITY_NAME: Record<Ability, string> = {str: "Strength", dex: "Dexterity", con: "Constitution", int: "Intelligence", wis: "Wisdom", cha: "Charisma"};
export type Edition = "2014" | "2024";
export type Scores = Partial<Record<Ability, number>>;

// ---------------------------------------------------------------- saved file

export interface Character {
	v: 1;
	id: string;
	created: string;
	updated: string;
	edition: Edition;
	name: string;
	/** One entry per level taken, in order. `hp` is a rolled result; without it the fixed value is used. */
	levels: {cls: string; hp?: number}[];
	species?: string;
	background?: string;
	abilities: {method: "array" | "points" | "dice"; scores: Scores; dice?: number[][]};
	/** Every other decision, by choice id. */
	picks: Record<string, string[]>;
	/** Gear added by hand. `paid` is what it cost in copper; a gift has none. */
	gear: {uid: string; qty: number; paid?: number}[];
	/** Starting gear given up, by the same id the sheet shows. */
	dropped?: string[];
	coins?: number;
	worn?: {armor?: string; shield?: boolean};
	/** Magic items the hero is attuned to. */
	attuned?: string[];
	details: {alignment?: string; player?: string; looks?: string; story?: string; trinket?: string; notes?: string; portrait?: string};
	/** Table rules switched on for this character. */
	table?: {mixed?: boolean; books?: string[]};
	/** Which steps the player has confirmed, for the wax seals. */
	sealed?: string[];
}

export function newCharacter (edition: Edition, id: string, now: string): Character {
	return {v: 1, id, created: now, updated: now, edition, name: "", levels: [], abilities: {method: "array", scores: {}}, picks: {}, gear: [], details: {}};
}

// ---------------------------------------------------------------- worked-out sheet

/** Where something comes from: tap it to read the rule. */
export interface Src { label: string; kind?: Kind; uid?: string }
export interface Part { label: string; value: number; src?: Src }
/** A number that can show its working. */
export interface Num { value: number; parts: Part[] }

export type ChoiceKind =
	| "subclass" | "lineage" | "size" | "feat" | "skill" | "tool" | "language" | "skillOrTool" | "expertise" | "ability" | "points"
	| "spell" | "cantrip" | "option" | "gear" | "mastery" | "damage" | "save" | "list";

export interface Option {
	id: string;
	label: string;
	note?: string;
	/** Named when it isn't the edition's own Player's Handbook. */
	book?: string;
	/** What a gear package holds, item by item. */
	lines?: string[];
	kind?: Kind;
	uid?: string;
	/** The named block inside the entry that this option stands for. */
	part?: string;
	/** Why it can't be taken. Shown on a face-down card. */
	blocked?: string;
	/** The rules text itself recommends it. */
	recommended?: boolean;
}

export type Step = "class" | "species" | "background" | "abilities" | "languages" | "features" | "spells" | "gear";

export interface Choice {
	id: string;
	kind: ChoiceKind;
	title: string;
	ask: string;
	/** How many to take. For "points", how many points to spread. */
	count: number;
	options: Option[];
	picked: string[];
	/** Saved picks that no longer fit, with the reason. */
	lost: {id: string; why: string}[];
	/** For "points": the most one ability can take. */
	each?: number;
	/** Not needed to finish the character. */
	optional?: boolean;
	/** Rule text for changing the pick later. */
	swap?: {count: number; when: "level" | "rest"; quote: string};
	step: Step;
	level: number;
	from: Src;
}

export interface FeatureNumber { label: string; num: Num; plus?: boolean; note?: string; /** Printed right after the number, such as "d4" in 2d4. */ unit?: string }
export interface Feature {
	uid: string;
	kind: Kind;
	name: string;
	ent: Ent;
	/** "Fighter 5", "Elf", "Soldier" and so on. */
	from: string;
	level: number;
	numbers: FeatureNumber[];
	/** Nested under another feature, such as a maneuver under Maneuvers. */
	parent?: string;
	/** The entry this feature was read from, for one trait of a species. */
	entries: any[];
	quiet?: boolean;
	/** Sentences the numbers on the sheet don't include yet. */
	open?: string[];
}

export interface Resource { id: string; name: string; max: Num; die?: string; back: string; from: Src }
export interface Note { on: string; text: string; from: Src }
export interface Skill { name: string; ability: Ability; num: Num; trained: Src | null; expert: Src | null; notes: Note[] }
export interface Save { ability: Ability; num: Num; trained: Src | null; notes: Note[] }

export interface Damage { label: string; dice: string; bonus: Num; type: string; when?: string }
export interface Attack {
	id: string;
	name: string;
	uid?: string;
	kind: "melee" | "ranged" | "both" | "unarmed";
	reach?: number;
	range?: string;
	hit: Num;
	damage: Damage[];
	properties: string[];
	mastery?: {name: string; known: boolean; text: string; num?: FeatureNumber};
	notes: Note[];
	trained: boolean;
}

export interface Defense { kind: "immune" | "vulnerable" | "condition"; type: string; from: Src; when?: string }

export interface GrantedSpell {
	uid: string;
	ent: Ent;
	from: Src;
	ability: Ability | null;
	/** Always prepared, a cantrip known, or one picked for a class list. */
	how: "cantrip" | "always" | "prepared" | "ritual" | "innate" | "book";
	/** Free castings without a slot. */
	free?: {max: Num; back: string};
	/** Any other way it may be cast: "At will", "Costs 2 Ki Points". */
	use?: string;
	caster?: string;
}

export interface Caster {
	id: string;
	name: string;
	ability: Ability;
	dc: Num;
	attack: Num;
	cantrips: number;
	prepared: number;
	slots: number[];
	maxSpellLevel: number;
	/** How its spells work: a list prepared anew, spells known for good, or a spellbook. */
	mode: "prepared" | "known" | "book";
	/** Pact Magic slots are counted apart from all others. */
	pact?: boolean;
	/** How much each class level counts when spell slots are combined. */
	weight: "full" | "half up" | "half down" | "third" | "pact" | "none";
	from: Src;
}

export interface GearItem { id: string; uid: string; ent: Ent | null; name: string; qty: number; from: string; paid?: number; weight: number; contents?: {name: string; qty: number; uid: string}[] }

export interface Sheet {
	level: number;
	classes: {uid: string; name: string; level: number; subclass?: {uid: string; name: string}}[];
	species: Ent | null;
	background: Ent | null;
	size: string | null;
	creatureType: string | null;
	pb: Num;
	abilities: Record<Ability, {score: Num; mod: number; set: boolean}>;
	saves: Save[];
	skills: Skill[];
	tools: {name: string; uid: string; from: Src; expert?: Src}[];
	languages: {name: string; from: Src}[];
	armor: {name: string; from: Src}[];
	weapons: {name: string; from: Src}[];
	hp: Num;
	hitDice: {faces: number; count: number}[];
	ac: Num;
	acOther: {label: string; num: Num}[];
	initiative: Num;
	speed: Num;
	speeds: {name: string; num: Num}[];
	senses: {name: string; num: Num}[];
	passivePerception: Num;
	resist: {type: string; from: Src; when?: string}[];
	defenses: Defense[];
	/** Rules this app can't carry out yet, in the book's words. */
	unfinished: {text: string; from: Src}[];
	/** The class table's own columns, such as Rages or Sneak Attack. */
	classNumbers: {label: string; value: string; from: Src}[];
	notes: Note[];
	attacks: Attack[];
	attacksPerAction: Num;
	critOn: Num;
	masteries: string[];
	casters: Caster[];
	spells: GrantedSpell[];
	slots: number[];
	/** Pact Magic slots, when the hero has other spell slots as well. */
	pactSlots?: number[];
	features: Feature[];
	resources: Resource[];
	gear: GearItem[];
	/** Everything carried that needs attunement, and how many can be attuned at once. */
	attunement: {items: {id: string; name: string; uid: string; needs: string; on: boolean; blocked?: string}[]; max: Num};
	/** Copper pieces left. */
	coins: number;
	weight: number;
	carry: Num;
	choices: Choice[];
	/** Plain-language problems, such as being too heavy or untrained in worn armor. */
	warnings: {text: string; from?: Src}[];
}

export const num = (value: number, label: string, src?: Src): Num => ({value, parts: [{label, value, src}]});
export const sum = (parts: Part[]): Num => ({value: parts.reduce((a, p) => a + p.value, 0), parts});
export const modOf = (score: number): number => Math.floor((score - 10) / 2);
export const signed = (n: number): string => (n < 0 ? `−${-n}` : `+${n}`);
export const cap = (s: string): string => s.replace(/(^|[\s(-])([a-z])/g, (_, a, b) => a + b.toUpperCase()).replace(/\b(Of|The|And|Or|With|To|In|From)\b/g, (w, _g, i) => (i ? w.toLowerCase() : w));
