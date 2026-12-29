// The saved character (decisions only) and the finished sheet (everything worked out from them).
import type {Kind} from "./loader/load.ts";
import type {Ent} from "./loader/copy.ts";
import type {SpellFilter} from "./derive/spellfilter.ts";
import type {Joined, Membership} from "./derive/groups.ts";
import type {Bastion, BastionMade} from "./derive/bastion.ts";

export type Ability = "str" | "dex" | "con" | "int" | "wis" | "cha";
export const ABILITIES: Ability[] = ["str", "dex", "con", "int", "wis", "cha"];
export const ABILITY_NAME: Record<Ability, string> = {str: "Strength", dex: "Dexterity", con: "Constitution", int: "Intelligence", wis: "Wisdom", cha: "Charisma"};
export type Edition = "2014" | "2024";
/** Scores that only some tables use. */
export type ExtraAbility = "hon" | "san";
export type Scores = Partial<Record<Ability | ExtraAbility, number>>;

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
	/** `auto`: still the suggested spread, so it follows the class until the player moves something.
	 * "dm": six numbers handed out by the Dungeon Master. `final`: what species and background add is already in them. */
	abilities: {method: "array" | "points" | "dice" | "dm"; scores: Scores; dice?: number[][]; auto?: boolean; final?: boolean};
	/** Every other decision, by choice id. */
	picks: Record<string, string[]>;
	/** Gear added by hand. `paid` is what it cost in copper; a gift has none. */
	gear: {uid: string; qty: number; paid?: number; /** The spell written on a scroll. */ spell?: string; /** Set once the Dungeon Master changed it: its name in `made`. */ tag?: string}[];
	/** What the Dungeon Master changed about a piece of gear, by its tag: the id of starting gear, or the tag of gear added by hand. */
	made?: Record<string, Made>;
	/** Starting gear given up, by the same id the sheet shows. */
	dropped?: string[];
	/** How many of a piece of starting gear were used up, by the same id. Of a bundle such as "Arrows (20)", single ones are counted. */
	used?: Record<string, number>;
	coins?: number;
	/** Copper pieces found, earned and spent while playing. */
	purse?: number;
	/** By key. A shield can also be just on or off. */
	worn?: {armor?: string; shield?: boolean | string};
	/** Magic items the hero is attuned to, by key. */
	attuned?: string[];
	/** "faith" is the uid of a deity. */
	details: {alignment?: string; faith?: string; player?: string; looks?: string; story?: string; trinket?: string; notes?: string; portrait?: string};
	/** Choices put off for later, by the id of their screen. */
	later?: string[];
	/** What the Dungeon Master changed: numbers by id (what is added to the rules' own), and options allowed although the rules forbid them ("choice>option"). */
	dm?: {num?: Record<string, number>; allow?: string[]};
	/** Things the Dungeon Master gave beyond the rules: a feat, a charm, a skill, a spell. Each is "kind:uid". */
	extras?: string[];
	/** Factions, guilds, gods, patrons and so on the hero belongs to. */
	groups?: Membership[];
	/** The Bastion, beyond the rooms chosen for it. */
	bastion?: BastionMade;
	/** Table rules switched on for this character. */
	/** "origin": the table uses "Customizing Your Origin" from Tasha's Cauldron of Everything. */
	table?: {mixed?: boolean; books?: string[]; origin?: boolean; /** Optional rules, see derive/optional.ts. */ rules?: string[]};
	/** What was made at this table: a species, a feat, a spell and so on, each as the answers of its form. */
	own?: Own[];
	/** Which steps the player has confirmed, for the wax seals. */
	sealed?: string[];
}

/** Everything there is a form for. A "choice" is one more answer to any other question, whose id is in `f.at`. */
export type OwnKind = "class" | "subclass" | "species" | "background" | "feat" | "spell" | "item" | "optionalfeature" | "creature" | "language" | "skill" | "deity" | "reward" | "group" | "facility" | "choice";
/** One line of what something homemade changes. The kinds are listed in `derive/gains.ts`. */
export interface Gain {
	k: string;
	/** Its own mark, so that the choices it asks for stay apart. */
	id?: string;
	/** What it is about: an ability, a skill, a spell. "any" leaves it to the player. */
	of?: string;
	n?: number;
	/** What the number follows instead: "pb", "level", "half" or an ability. */
	per?: string;
	back?: "Short or Long Rest" | "Long Rest";
	/** The ability spells are cast with. */
	with?: string;
	/** The level it starts at. */
	at?: number;
	text?: string;
}
/** A named part: a trait, a class feature, an action of a creature. */
export interface OwnPart { id: string; name: string; text?: string; at?: number; gains?: Gain[]; /** For a creature: where it stands, and what an attack does. */ what?: "trait" | "action" | "bonus" | "reaction"; hit?: number; dice?: string; damage?: string }
export interface Own {
	/** Stays the same when the name changes. */
	tag: string;
	kind: OwnKind;
	name: string;
	text?: string;
	/** The entry of the book it started from. Whatever isn't changed stays as it is there. */
	like?: string;
	gains?: Gain[];
	parts?: OwnPart[];
	/** The other answers of the form, by field. */
	f: Record<string, any>;
}

/** One item as the Dungeon Master made it. Only what differs from the book is written down. */
export interface Made {
	name?: string;
	/** What the Dungeon Master says about it. */
	text?: string;
	/** Of several in one stack, only one is changed. */
	one?: boolean;
	/** Damage dice, those in two hands, and the kind of damage as the letter the data uses. */
	dice?: string;
	two?: string;
	type?: string;
	/** Damage on top, such as "1d6" fire. */
	more?: string;
	moreType?: string;
	/** Added to attack and damage rolls. Stands in for the book's own bonus. */
	hit?: number;
	damage?: number;
	/** The lowest roll that is a Critical Hit. */
	crit?: number;
	/** All its properties, by the letters the data uses. */
	props?: string[];
	range?: string;
	ac?: number;
	/** The Strength heavy armor asks for. 0 for none. */
	strength?: number;
	/** Disadvantage on Stealth checks. */
	stealth?: boolean;
	attune?: boolean;
	weight?: number;
	/** What it adds for whoever uses it. */
	gives?: {ac?: number; saves?: number; checks?: number; spellAttack?: number; spellDc?: number; speed?: number};
}

export function newCharacter (edition: Edition, id: string, now: string): Character {
	return {v: 1, id, created: now, updated: now, edition, name: "", levels: [], abilities: {method: "array", scores: {}}, picks: {}, gear: [], details: {}};
}
/** A hero as read from a file. What an old, cut off or hand-written file lacks is filled in as for a new hero, so that nothing has to ask for it. Null if it is no hero at all. */
export function whole (from: unknown): Character | null {
	const c = from as Partial<Character> | null;
	if (typeof c !== "object" || !c?.id) return null;
	return {...newCharacter("2024", c.id, new Date(0).toISOString()), ...Object.fromEntries(Object.entries(c).filter(([, v]) => v != null))} as Character;
}

// ---------------------------------------------------------------- worked-out sheet

/** Where something comes from: tap it to read the rule. */
export interface Src { label: string; kind?: Kind; uid?: string }
export interface Part { label: string; value: number; src?: Src; /** Added by the Dungeon Master, not by a rule. */ dm?: boolean }
/** A number that can show its working. With an `id`, the Dungeon Master may change it. */
export interface Num { value: number; parts: Part[]; id?: string; /** Rolled in place of the Proficiency Bonus, where the table plays that way. */ die?: string }

export type ChoiceKind =
	| "subclass" | "lineage" | "size" | "feat" | "skill" | "tool" | "language" | "skillOrTool" | "expertise" | "ability" | "points"
	| "world" | "spell" | "cantrip" | "option" | "creature" | "gear" | "mastery" | "damage" | "save" | "list";

export interface Option {
	/** The heading it is listed under. */
	group?: string;
	id: string;
	label: string;
	note?: string;
	/** Named when it isn't the edition's own Player's Handbook. */
	book?: string;
	/** For a point in an ability score: how high it may bring that score. */
	max?: number;
	/** What a gear package holds, item by item. */
	lines?: string[];
	kind?: Kind;
	uid?: string;
	/** The named block inside the entry that this option stands for. */
	part?: string;
	/** Why it can't be taken. Shown on a face-down card. */
	blocked?: string;
	/** The rules forbid it for this reason, but the Dungeon Master allows it. */
	allowed?: string;
	/** The book itself leaves this one to the Dungeon Master, so it is shown with the others and not hidden among what can't be taken. */
	askDm?: boolean;
	/** The rules text itself recommends it. */
	recommended?: boolean;
	/** What to show about it when it has no entry of its own in the data. */
	text?: any[];
	/** On a dice table: the lowest and the highest roll that lead here. */
	on?: [number, number];
}

export type Step = "class" | "species" | "background" | "abilities" | "languages" | "features" | "spells" | "gear" | "bastion";

export interface Choice {
	id: string;
	kind: ChoiceKind;
	title: string;
	ask: string;
	/** How many to take. For "points", how many points to spread. */
	count: number;
	/** How many the rules give, before the Dungeon Master changed it. */
	given: number;
	options: Option[];
	picked: string[];
	/** Saved picks that no longer fit, with the reason. */
	lost: {id: string; why: string}[];
	/** For "points": the most one ability can take. */
	each?: number;
	/** Not needed to finish the character. */
	optional?: boolean;
	/** A dice table: what is rolled for a line. Picking one is as good. */
	roll?: string;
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
	/** The class or subclass that brings it. Its own uid may name another one: Warcraft's Paladins borrow the features of the Player's Handbook. */
	root?: string;
	/** The entry this feature was read from, for one trait of a species. */
	entries: any[];
	quiet?: boolean;
	/** What it costs on a turn, where a stat block says so by its heading. */
	when?: "action" | "bonus" | "reaction";
	/** Sentences the numbers on the sheet don't include yet. */
	open?: string[];
}

export interface Resource { id: string; name: string; max: Num; die?: string; back: string; from: Src; /** The number is rolled once, when the item is found. Until then `max` is 0. */ roll?: string }
export interface Note { on: string; text: string; from: Src }
export interface Skill { name: string; ability: Ability; num: Num; trained: Src | null; expert: Src | null; notes: Note[] }
export interface Save { ability: Ability; num: Num; trained: Src | null; notes: Note[] }

export interface Damage { label: string; dice: string; bonus: Num; type: string; /** Dice of another kind on top, such as "1d6 Fire". */ more?: string; when?: string }
/** More damage on a hit than the weapon's own. Without `when` it is always there. `instead`: takes the place of the one before it. */
export interface Extra { dice: string; type: string; when?: string; instead?: boolean; from: Src; /** The book's sentence. */ says?: string }
export interface Attack {
	id: string;
	name: string;
	uid?: string;
	kind: "melee" | "ranged" | "both" | "unarmed";
	/** The ability it is made with, as far as nothing else has to come true first. */
	ability?: Ability;
	reach?: number;
	range?: string;
	hit: Num;
	damage: Damage[];
	extras: Extra[];
	/** The lowest d20 that is a Critical Hit with this weapon, where the weapon itself lowers it. */
	critOn?: number;
	properties: string[];
	mastery?: {name: string; known: boolean; text: string; num?: FeatureNumber};
	notes: Note[];
	trained: boolean;
}

export interface Defense { kind: "immune" | "vulnerable" | "condition"; type: string; from: Src; when?: string }

/** `pool` is the id of a resource. `label` reads "With Consult the Spirits" or "For 2 Ki Points". */
export interface Pay { pool: string; n: number; label: string; phase?: string }
/** Something the hero is in for a while and may change, such as the phase of a Lunar sorcerer's moon. It decides what else works. */
export interface Phase {
	id: string; name: string; from: Src;
	options: {id: string; label: string; /** What it brings, one line each. */ gives: string[]}[];
	/** Until when a choice holds, as it is kept with the other uses: "Long Rest". */
	back: string;
	/** Changing it before that: what it costs, and the feature that allows it. */
	change?: {pool: string; n: number; label: string; when: string};
}
export interface GrantedSpell {
	uid: string;
	ent: Ent;
	from: Src;
	ability: Ability | null;
	/** Always prepared, a cantrip known, or one picked for a class list. */
	how: "cantrip" | "always" | "prepared" | "ritual" | "innate" | "book";
	/** Castings of its own without a slot, counted. `slot`: counted, but it still takes a Warlock's slot. `phase`: only while the hero is in it. */
	free?: {max: Num; back: string; slot?: boolean; phase?: string};
	/** Castings paid from something else: a feature's uses, Ki, charges. */
	pay?: Pay[];
	/** Known through a feature only, but the text allows ordinary spell slots too: "You can also cast the spell using any spell slots you have". */
	slots?: boolean;
	/** What the data says it costs, until the hero's pool of it is known. */
	cost?: {n: number; name: string};
	/** A save DC the text gives as a number of its own, whoever casts it. */
	dc?: number;
	/** An attack bonus the text gives as a number of its own. */
	hit?: number;
	/** The level it is cast at without a slot, where the text names one: "as a 2nd-level spell". */
	at?: number;
	/** Any other way it may be cast: "At will", "Right after you...". Nothing is counted for it. */
	use?: string;
	caster?: string;
	/** Which of several lists the player took it from: a land, a moon, a lineage. */
	group?: string;
	/** The class level at which the list gives it, and whether the player picked it. */
	since?: number; chosen?: boolean;
	/** Where it comes from in full, worked out last (`derive/whence.ts`): the class or subclass above `from`, what widened the class's list, the feature that brings it, and the part of that feature's table. */
	root?: string; through?: string; via?: {name: string; kind: Kind; uid: string}; part?: string;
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
	/** The spell lists it chooses from. They also decide which scrolls the hero can read. */
	lists: SpellFilter[];
	/** How much each class level counts when spell slots are combined. */
	weight: "full" | "half up" | "half down" | "third" | "pact" | "none";
	from: Src;
}

/** A creature that comes with the hero, or a group of them to choose from. */
export interface Companion {
	id: string;
	group: "self" | "companion" | "familiar" | "shape" | "summon";
	title: string;
	from: Src;
	/** Stat blocks, by id. Empty while the form is still open. */
	forms: string[];
	/** The one creature all forms are versions of. */
	of?: string;
	/** The choice that decides the form. */
	choice?: string;
	/** Whose level and spellcasting it uses. */
	cls?: string;
	caster?: string;
	ability?: Ability;
	/** Spell levels it can be called with. */
	slot?: {min: number; max: number};
	/** The 2014 Beast Master's companion adds the Proficiency Bonus everywhere. */
	trained?: boolean;
	/** Circle of the Moon forms use the druid's own Armor Class if it is better. */
	moon?: boolean;
	/** What the hero's own features add to it. */
	bonus?: PetBonus[];
}
/** Something a feature adds to a companion or a summoned creature. */
export interface PetBonus {
	from: Src;
	/** Which of the hero's companions it reaches, and which kinds of creature. */
	who: (c: Companion) => boolean;
	kinds?: string[];
	hp?: number;
	/** Extra Hit Points for each Hit Die. */
	perDie?: number;
	ac?: number;
	/** Added to every speed it has. */
	speed?: number;
	fly?: number | "walk";
	size?: "M" | "L";
	/** What can't be counted in, in plain words. */
	note?: string;
}

/** `key` is the uid, with a mark behind it once the Dungeon Master changed the item. `tag` is where its changes are written down. */
export interface GearItem { id: string; uid: string; key: string; tag: string; made?: Made; ent: Ent | null; name: string; qty: number; from: string; paid?: number; weight: number; contents?: {name: string; qty: number; uid: string}[] }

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
	/** Weapons that stand in no list of gear: made by a feature, such as a Psychic Blade, or another shape of an item. Each with the text it comes from. */
	shaped: Ent[];
	casters: Caster[];
	/** Save DC and attack for spells from a species, feat or gift, when no class casts with that ability. */
	casting: {ability: Ability; dc: Num; attack: Num; from: string[]}[];
	spells: GrantedSpell[];
	slots: number[];
	/** Pact Magic slots, when the hero has other spell slots as well. */
	pactSlots?: number[];
	/** The same slots as numbers that show their working, by spell level. */
	slotNums: {pact: boolean; level: number; num: Num}[];
	/** Spell points in place of slots: what each level costs, and the highest that can be made. */
	points?: {max: Num; top: number; cost: number[]};
	/** Honor and Sanity. */
	extra: {id: ExtraAbility; name: string; line: string; score: Num; set: boolean; mod: number}[];
	/** The optional rules of the table. */
	rules: string[];
	features: Feature[];
	resources: Resource[];
	phases: Phase[];
	/** Companions, familiars, animal shapes, and creatures the hero's spells can call. */
	companions: Companion[];
	/** For a sidekick: the creature it was before it took a class. */
	sidekick: Ent | null;
	groups: Joined[];
	/** The hero's Bastion, once there is one. */
	bastion: Bastion | null;
	/** Groups the hero's background, species or faith belongs to, not joined yet. */
	pointed: string[];
	gear: GearItem[];
	/** Everything carried that needs attunement, and how many can be attuned at once. */
	attunement: {items: {id: string; name: string; uid: string; needs: string; on: boolean; blocked?: string; allowed?: string}[]; max: Num};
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
/** The line a Dungeon Master's change adds to a sum. */
export const DM = "DM override";
export const modOf = (score: number): number => Math.floor((score - 10) / 2);
export const signed = (n: number): string => (n < 0 ? `−${-n}` : `+${n}`);
export const cap = (s: string): string => s.replace(/(^|[\s(-])([a-z])/g, (_, a, b) => a + b.toUpperCase()).replace(/\b(Of|The|And|Or|With|To|In|From)\b/g, (w, _g, i) => (i ? w.toLowerCase() : w));
