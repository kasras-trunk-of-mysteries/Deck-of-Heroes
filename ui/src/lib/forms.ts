// "Make your own": what each form asks, and which form belongs to which question of the program.
import {ABILITIES, ABILITY_NAME, cap, closed, CONDITIONS, DAMAGE, DAMAGE_TYPES, FEAT_CATEGORY, printed, SKILLS, SPELL_LASTS, SPELL_RANGES, SPELL_TIMES, type Among, type Character, type Choice, type Db, type Ent, type Gain, type Kind, type Own, type OwnKind} from "../../../engine/index.ts";
import {SCHOOL, spellLine} from "./facts.ts";

export type Pair = readonly [value: string, label: string];
/** Something to search for: an entry, or a name from a long list. */
export interface Thing { id: string; label: string; note?: string }
export type Field = {k: string; label: string; note?: string; show?: (f: Record<string, any>) => boolean} & (
	| {t: "words"; hold: string; fits?: RegExp; hint?: string}
	| {t: "say"; hold: string}
	| {t: "step"; start: number | ((f: Record<string, any>) => number); low: number; high: number; by?: number; /** Said instead of the lowest number. */ none?: string}
	| {t: "pick"; of: readonly Pair[]; none?: string; start?: string}
	| {t: "many"; of: readonly Pair[]; max?: number}
	| {t: "levels"}
	| {t: "yes"; start?: boolean}
	| {t: "seek"; of: () => Thing[]; hold: string}
	| {t: "seeks"; of: () => Thing[]; hold: string; /** Each comes with a class level. */ levels?: boolean});
export interface Form {
	/** "a feat" */
	a: string;
	hold: string;
	/** What the free text is. */
	say: string;
	sayHold: string;
	fields: Field[];
	/** Whether one of the book's own can be the start. */
	like?: Kind;
	gains?: string;
	parts?: {title: string; one: string; hold: string; levels?: boolean; /** What the number beside a part counts, if that isn't a level. */ by?: (f: Record<string, any>) => string | null; max?: number; start?: number; attack?: boolean};
}

const byName = (a: Thing, b: Thing) => a.label.localeCompare(b.label);
/** Everything of one kind this hero could use. */
export function things (db: Db, c: Character, kind: Kind, wanted: (e: Ent) => boolean = () => true): Thing[] {
	return db.all(kind).filter(e => !closed(db, e, c) && wanted(e)).map(e => ({id: e._uid, label: printed(e), note: kind === "spell" ? spellLine(e) : e._mine ? "made by you" : db.bookName(e.source)})).sort(byName);
}
const DICE = /^\d{0,2}d(4|6|8|10|12|20)( ?[+-] ?\d+)?$/i;
const abilities: Pair[] = ABILITIES.map(a => [a, ABILITY_NAME[a]]);
const SIZES: Pair[] = [["T", "Tiny"], ["S", "Small"], ["M", "Medium"], ["L", "Large"], ["H", "Huge"], ["G", "Gargantuan"]];
const TYPES: Pair[] = ["aberration", "beast", "celestial", "construct", "dragon", "elemental", "fey", "fiend", "giant", "humanoid", "monstrosity", "ooze", "plant", "undead"].map(t => [t, cap(t)]);
const ARMOR: Pair[] = [["light", "Light armor"], ["medium", "Medium armor"], ["heavy", "Heavy armor"], ["shield", "Shields"]];
const WHAT: Pair[] = [["M", "Melee weapon"], ["R", "Ranged weapon"], ["A", "Ammunition"], ["LA", "Light armor"], ["MA", "Medium armor"], ["HA", "Heavy armor"], ["S", "Shield"], ["W", "Wondrous item"], ["RG", "Ring"], ["RD", "Rod"], ["ST", "Staff"], ["WD", "Wand"], ["P", "Potion"], ["SC", "Scroll"], ["AT", "Artisan's tools"], ["INS", "Musical instrument"], ["GS", "Gaming set"], ["T", "Other tools"], ["G", "Adventuring gear"]];
const PROPS: Pair[] = [["F", "Finesse"], ["H", "Heavy"], ["L", "Light"], ["R", "Reach"], ["T", "Thrown"], ["2H", "Two-Handed"], ["V", "Versatile"], ["A", "Ammunition"], ["LD", "Loading"]];
const RARITY: Pair[] = ["none", "common", "uncommon", "rare", "very rare", "legendary", "artifact"].map(r => [r, r === "none" ? "Not magical" : cap(r)]);
/** The groups optional class features come in. */
export const FEATURE_TYPES: Pair[] = [["EI", "Eldritch Invocation"], ["MV:B", "Battle Master maneuver"], ["MM", "Metamagic option"], ["AI", "Artificer infusion"], ["AS", "Arcane Shot"], ["RN", "Rune"], ["ED", "Elemental discipline"], ["PB", "Pact boon"], ["FS:F", "Fighting style, Fighter"], ["FS:P", "Fighting style, Paladin"], ["FS:R", "Fighting style, Ranger"], ["FS:B", "Fighting style, Bard"]];
const CR: Pair[] = ["0", "1/8", "1/4", "1/2", ...Array.from({length: 30}, (_, i) => String(i + 1))].map(c => [c, c]);
const pairs = (l: readonly string[]): Pair[] => l.map(x => [x, x]);
const casterNames = (db: Db, c: Character): Pair[] => pairs([...new Set(db.all("class").filter(e => (e.casterProgression || e.spellcastingAbility) && !e._mine && !e.isSidekick && !closed(db, e, c)).map(e => e.name as string))].sort());
const tools = (db: Db, c: Character) => (): Thing[] => { const core = c.edition === "2024" ? "XPHB" : "PHB"; return db.all("item").filter(i => (i.source === core || i._mine) && !i._isGroup && /^(AT|INS|GS|T)(\||$)/.test(i.type ?? "")).map(i => ({id: i.name.toLowerCase(), label: i.name})).sort(byName); };

export function formOf (kind: OwnKind, db: Db, c: Character): Form {
	const newer = c.edition === "2024", skills: Pair[] = Object.keys(SKILLS).map(s => [s, cap(s)]), masteries: Pair[] = db.all("itemMastery").map(m => [m._uid, m.name]);
	const lists: Field = {t: "many", k: "lists", label: "On whose spell list", of: casterNames(db, c), note: "none: everyone may learn it"};
	const of = (k: Kind, wanted?: (e: Ent) => boolean) => () => things(db, c, k, wanted);
	switch (kind) {
		case "species": return {a: "a species", hold: "Moon Cat", say: "What are they like?", sayHold: "Small, proud and always awake at night.", like: "species", gains: "What every one of them has", parts: {title: "Traits", one: "a trait", hold: "Soft Paws", levels: true, start: 1}, fields: [
			{t: "pick", k: "size", label: "Size", of: [...SIZES.slice(0, 4), ["SM", "Small or Medium"]], start: "M"}, {t: "step", k: "speed", label: "Speed in feet", start: 30, low: 0, high: 120, by: 5}, {t: "pick", k: "type", label: "Creature type", of: TYPES, start: "humanoid"}]};
		case "background": return {a: "a background", hold: "Lamplighter", say: "What was life like?", sayHold: "Every evening you lit the lamps of the old town.", like: "background", gains: "What else it brings", parts: {title: "Features", one: "a feature", hold: "Friend of the Night"}, fields: [
			...(newer ? [{t: "many", k: "raise", label: "Raises these scores", of: abilities, max: 3, note: "+2 and +1, or +1 for each of three"} as Field] : []),
			{t: "many", k: "skills", label: "Skills", of: skills, max: 4}, {t: "seeks", k: "tools", label: "Tools", of: tools(db, c), hold: "Search the tools"}, {t: "step", k: "languages", label: "Languages of your choice", start: 0, low: 0, high: 4, none: "none"},
			{t: "seek", k: "feat", label: "Feat", of: of("feat"), hold: "Search the feats"}]};
		case "feat": return {a: "a feat", hold: "Iron Stare", say: "What does it say?", sayHold: "Your glare stops people in their tracks.", like: "feat", gains: "What it changes", fields: [
			...(newer ? [{t: "pick", k: "category", label: "Kind of feat", of: Object.entries(FEAT_CATEGORY).filter(([k]) => ["O", "G", "FS", "EB", "DG", "D"].includes(k)), start: "G"} as Field] : []), {t: "step", k: "level", label: "From level", start: 1, low: 1, high: 20}, {t: "yes", k: "repeatable", label: "Can be taken more than once"}]};
		case "optionalfeature": return {a: "a class option", hold: "Mocking Shot", say: "What does it do?", sayHold: "Write it the way your DM told you.", like: "optionalfeature", gains: "What it changes", fields: [{t: "many", k: "types", label: "It is a", of: FEATURE_TYPES}, {t: "step", k: "level", label: "From level", start: 1, low: 1, high: 20}]};
		case "reward": return {a: "a gift or curse", hold: "Kiss of the Sea", say: "What happened?", sayHold: "You drowned, and the sea gave you back.", like: "reward", gains: "What it changes", fields: [{t: "pick", k: "type", label: "Kind", of: pairs(["Blessing", "Boon", "Charm", "Curse", "Other"]), start: "Blessing"}]};
		case "group": return {a: "a group", hold: "The Lamplighters", say: "Who are they?", sayHold: "They keep the lights burning in the old town.", gains: "What every member has", parts: {title: "What it brings", one: "a step", hold: "A Bed in Every Town", levels: true, by: f => (f.counts === false ? null : f.word || "Renown"), max: 100, start: 3}, fields: [
			{t: "pick", k: "sort", label: "It is", of: [["faction", "A faction, guild or house"], ["god", "A god who rewards piety"], ["patron", "A patron of the whole party"]], start: "faction"},
			{t: "yes", k: "counts", label: "Your standing with it is counted", start: true}, {t: "words", k: "word", label: "What the count is called", hold: "Renown", show: f => f.counts !== false}, {t: "step", k: "start", label: "It starts at", start: 0, low: 0, high: 50, show: f => f.counts !== false}]};
		case "facility": return {a: "a room for your Bastion", hold: "Moonlit Bathhouse", say: "What is it, and what can be ordered there?", sayHold: "When you issue the Empower order here, your people heat the pools for 7 days.", like: "facility", gains: "What it always gives your hero", fields: [
			{t: "pick", k: "type", label: "It is", of: [["special", "A special room, with orders"], ["basic", "A basic room for daily life"]], start: "special"}, {t: "step", k: "level", label: "From level", start: 5, low: 5, high: 20, show: f => f.type !== "basic"}, {t: "pick", k: "space", label: "Size", of: [["cramped", "Cramped"], ["roomy", "Roomy"], ["vast", "Vast"]], start: "roomy"},
			{t: "step", k: "people", label: "People who work there", start: 1, low: 0, high: 10, show: f => f.type !== "basic"}, {t: "pick", k: "order", label: "Order", of: pairs(["Craft", "Empower", "Harvest", "Recruit", "Research", "Trade"]), none: "none", show: f => f.type !== "basic"}]};
		case "choice": return {a: "an answer of your own", hold: "Something else entirely", say: "What does it mean?", sayHold: "Write it the way your DM told you.", gains: "What it changes", fields: []};
		case "language": return {a: "a language", hold: "Old Tidal", say: "What is it like?", sayHold: "It sounds like waves on gravel.", fields: [{t: "words", k: "speakers", label: "Who speaks it", hold: "the drowned"}, {t: "words", k: "script", label: "Script", hold: "Aquan"}]};
		case "skill": return {a: "a skill", hold: "Piloting", say: "What is it for?", sayHold: "Steering anything that flies.", fields: [{t: "pick", k: "ability", label: "Ability", of: abilities, start: "int"}]};
		case "deity": return {a: "a god", hold: "Marwen", say: "What do people tell of them?", sayHold: "She counts the lost at sea.", fields: [{t: "words", k: "title", label: "Title", hold: "Keeper of Lost Things"}, {t: "words", k: "pantheon", label: "Pantheon", hold: "Your world"}, {t: "words", k: "domains", label: "Domains", hold: "Grave, Tempest"}, {t: "words", k: "symbol", label: "Symbol", hold: "An empty boat"},
			{t: "pick", k: "alignment", label: "Alignment", of: [["LG", "Lawful Good"], ["NG", "Neutral Good"], ["CG", "Chaotic Good"], ["LN", "Lawful Neutral"], ["N", "Neutral"], ["CN", "Chaotic Neutral"], ["LE", "Lawful Evil"], ["NE", "Neutral Evil"], ["CE", "Chaotic Evil"]], none: "not said"}]};
		case "spell": return {a: "a spell", hold: "Snow Lance", say: "What does it do?", sayHold: "One creature you see takes 3d8 Cold damage.", like: "spell", fields: [
			{t: "step", k: "level", label: "Spell level", start: 1, low: 0, high: 9, none: "Cantrip"}, {t: "pick", k: "school", label: "School", of: Object.entries(SCHOOL), start: "V"}, lists, {t: "pick", k: "time", label: "Casting time", of: pairs(SPELL_TIMES), start: "Action"},
			{t: "pick", k: "range", label: "Range", of: pairs(SPELL_RANGES), start: "In feet"}, {t: "step", k: "feet", label: "How many feet", start: 60, low: 5, high: 1000, by: 5, show: f => (f.range ?? "In feet") === "In feet"},
			{t: "pick", k: "lasts", label: "Lasts", of: pairs(SPELL_LASTS), start: "Instantaneous"}, {t: "yes", k: "focus", label: "Needs Concentration", show: f => /\d/.test(f.lasts ?? "")},
			{t: "yes", k: "v", label: "Spoken words (V)", start: true}, {t: "yes", k: "s", label: "Gestures (S)", start: true}, {t: "words", k: "m", label: "Material (M)", hold: "none"}, {t: "yes", k: "ritual", label: "Can be a Ritual"},
			{t: "pick", k: "attack", label: "Spell attack", of: [["M", "Melee"], ["R", "Ranged"]], none: "none"}, {t: "pick", k: "save", label: "Saving throw", of: abilities, none: "none"}, {t: "pick", k: "damage", label: "Kind of damage", of: DAMAGE_TYPES.map((d): Pair => [d, cap(d)]), none: "none"},
			{t: "say", k: "higher", label: "With a higher slot, or at higher levels", hold: "The damage increases by 1d8 for each spell slot level above 1."}]};
		case "item": {
			const weapon = (f: any) => ["M", "R", "ST"].includes(f.what), armor = (f: any) => ["LA", "MA", "HA"].includes(f.what), hard = (f: any) => weapon(f) || armor(f) || f.what === "S";
			return {a: "a piece of gear", hold: "Starblade", say: "What does it do?", sayHold: "It hums when a door is locked.", like: "item", gains: "What it gives your hero", fields: [
				{t: "pick", k: "what", label: "It is", of: WHAT, start: "G"}, {t: "yes", k: "martial", label: "Martial weapon", show: weapon}, {t: "words", k: "dice", label: "Damage", hold: "1d6", fits: DICE, hint: "Write dice like 1d8 or 2d6.", show: weapon}, {t: "pick", k: "damage", label: "Kind of damage", of: Object.entries(DAMAGE), start: "B", show: weapon},
				{t: "many", k: "props", label: "Properties", of: PROPS, show: weapon}, {t: "words", k: "two", label: "In two hands", hold: "1d8", fits: DICE, hint: "Write dice like 1d10 or 2d6.", show: f => weapon(f) && !!f.props?.includes("V")},
				{t: "words", k: "range", label: "Range in feet", hold: "20/60", fits: /^\d+(\/\d+)?$/, hint: "Write feet like 20/60.", show: f => f.what === "R" || weapon(f) && !!f.props?.includes("T")}, ...(newer ? [{t: "pick", k: "mastery", label: "Mastery", of: masteries, none: "none", show: weapon} as Field] : []),
				{t: "step", k: "ac", label: "Armor Class", start: f => ({LA: 12, MA: 14, HA: 16} as Record<string, number>)[f.what] ?? 2, low: 0, high: 25, show: f => armor(f) || f.what === "S"}, {t: "step", k: "strength", label: "Strength needed", start: 0, low: 0, high: 25, none: "none", show: armor}, {t: "yes", k: "stealth", label: "Disadvantage on Stealth", show: armor},
				{t: "step", k: "plus", label: "Magic bonus", start: 0, low: 0, high: 5, none: "none", show: hard}, {t: "pick", k: "rarity", label: "Rarity", of: RARITY, start: "none"}, {t: "yes", k: "attune", label: "Needs attunement"}, {t: "step", k: "charges", label: "Charges, back at dawn", start: 0, low: 0, high: 50, none: "none"},
				{t: "step", k: "weight", label: "Weight in pounds", start: 0, low: 0, high: 500}, {t: "step", k: "price", label: "Price in gold", start: 0, low: 0, high: 100000}]};
		}
		case "creature": return {a: "a creature", hold: "Ember Wolf", say: "What is it like?", sayHold: "A wolf with coals for eyes.", like: "creature", parts: {title: "What it can do", one: "a trait or action", hold: "Bite", attack: true}, fields: [
			{t: "pick", k: "size", label: "Size", of: SIZES, start: "M"}, {t: "pick", k: "type", label: "Creature type", of: TYPES, start: "beast"}, {t: "step", k: "ac", label: "Armor Class", start: 12, low: 1, high: 30}, {t: "step", k: "hp", label: "Hit Points", start: 10, low: 1, high: 700}, {t: "pick", k: "cr", label: "Challenge Rating", of: CR, start: "1/4"},
			{t: "step", k: "speed", label: "Speed in feet", start: 30, low: 0, high: 200, by: 5}, ...(["fly", "swim", "climb", "burrow"] as const).map((k): Field => ({t: "step", k, label: `${cap(k)} Speed`, start: 0, low: 0, high: 200, by: 5, none: "none"})),
			...ABILITIES.map((a): Field => ({t: "step", k: a, label: ABILITY_NAME[a], start: 10, low: 1, high: 30})), {t: "step", k: "dark", label: "Darkvision in feet", start: 0, low: 0, high: 300, by: 10, none: "none"}, {t: "words", k: "languages", label: "Languages", hold: "none"}]};
		case "class": return {a: "a class", hold: "Blood Hunter", say: "What is this class about?", sayHold: "Hunts monsters with its own blood.", gains: "What it gives from level 1", parts: {title: "Features", one: "a feature", hold: "Crimson Rite", levels: true, start: 1}, fields: [
			{t: "pick", k: "hd", label: "Hit Die", of: [["6", "d6"], ["8", "d8"], ["10", "d10"], ["12", "d12"]], start: "8"}, {t: "many", k: "main", label: "Main ability", of: abilities, max: 2}, {t: "many", k: "saves", label: "Saving throws", of: abilities, max: 2},
			{t: "many", k: "armor", label: "Armor training", of: ARMOR}, {t: "many", k: "weapons", label: "Weapons", of: [["simple", "Simple weapons"], ["martial", "Martial weapons"]]}, {t: "seeks", k: "tools", label: "Tools", of: tools(db, c), hold: "Search the tools"},
			{t: "step", k: "skillCount", label: "Skills to choose", start: 2, low: 0, high: 8, none: "none"}, {t: "many", k: "skills", label: "From these", of: skills, note: "none: from all skills", show: f => f.skillCount !== 0},
			{t: "levels", k: "subAt", label: "Subclass features at levels", note: "the subclass is chosen at the first"}, {t: "words", k: "path", label: "Its subclasses are called", hold: "Order"}, {t: "levels", k: "betterAt", label: "Ability Score Improvement at levels", note: "usually 4, 8, 12, 16 and 19"},
			{t: "pick", k: "casts", label: "Casts spells like a", of: db.all("class").filter(e => e.spellcastingAbility && !e._mine && !e.isSidekick && !closed(db, e, c)).map((e): Pair => [e._uid, e.name]), none: "doesn't cast"},
			{t: "pick", k: "with", label: "Casts with", of: abilities, none: "as in the book", show: f => !!f.casts}, {...lists, label: "From these spell lists", note: "none: the same as in the book", show: f => !!f.casts}]};
		case "subclass": return {a: "a subclass", hold: "Lantern Knight", say: "What is it about?", sayHold: "They carry the last light of a lost order.", parts: {title: "Features", one: "a feature", hold: "Lit Blade", levels: true, start: 3}, fields: [
			{t: "seek", k: "cls", label: "For which class", of: of("class", e => !e.isSidekick), hold: "Search the classes"},
			{t: "pick", k: "casts", label: "Gives spells like an", of: db.all("subclass").filter(e => e.casterProgression === "1/3" && !e._mine && !closed(db, e, c)).map((e): Pair => [e._uid, e.name]), none: "gives no spellcasting"}, {...lists, label: "From these spell lists", note: "none: the Wizard's", show: f => !!f.casts},
			{t: "seeks", k: "always", label: "Spells that are always prepared", of: of("spell"), hold: "Search the spells", levels: true}]};
	}
}
/** Every kind there is a form for, as it stands in lists. An answer of one's own needs a question, so it isn't among them. */
export const OWN_KINDS: [OwnKind, string][] = [["class", "Class"], ["subclass", "Subclass"], ["species", "Species"], ["background", "Background"], ["feat", "Feat"], ["spell", "Spell"], ["item", "Gear or tool"], ["optionalfeature", "Class option"], ["creature", "Creature"], ["language", "Language"], ["skill", "Skill"], ["deity", "God"], ["reward", "Gift or curse"], ["group", "Faction, guild or patron"], ["facility", "Bastion room"]];

/** What the second field of an effect offers: a short list, or things to search for. */
export function among (a: Among, db: Db, c: Character): {pairs?: readonly Pair[]; things?: () => Thing[]} {
	const of = (k: Kind, wanted?: (e: Ent) => boolean) => ({things: () => things(db, c, k, wanted)});
	switch (a) {
		case "ability": return {pairs: abilities};
		case "abilityAll": return {pairs: [["all", "All of them"], ...abilities]};
		case "skill": return {pairs: Object.keys(SKILLS).map((s): Pair => [s, cap(s)])};
		case "skillAll": return {pairs: [["all", "All checks"], ...Object.keys(SKILLS).map((s): Pair => [s, cap(s)])]};
		case "tool": return {things: tools(db, c)};
		case "language": return {things: () => [...new Set(db.all("language").filter(l => !closed(db, l, c)).map(l => l.name as string))].sort().map(n => ({id: n, label: n}))};
		case "armor": return {pairs: ARMOR};
		case "weapon": return {things: () => [{id: "simple", label: "Simple weapons"}, {id: "martial", label: "Martial weapons"}, {id: "firearms", label: "Firearms"}, ...things(db, c, "item", i => i._isBase && i.weapon)]};
		case "damage": return {pairs: DAMAGE_TYPES.map((d): Pair => [d, cap(d)])};
		case "condition": return {pairs: CONDITIONS.map((d): Pair => [d.toLowerCase(), d])};
		case "sense": return {pairs: ["darkvision", "blindsight", "tremorsense", "truesight"].map((d): Pair => [d, cap(d)])};
		case "move": return {pairs: ["fly", "swim", "climb", "burrow"].map((d): Pair => [d, cap(d)])};
		case "spell": return of("spell");
		case "class": return {pairs: casterNames(db, c)};
		case "feat": return of("feat");
		case "featKind": return {pairs: Object.entries(FEAT_CATEGORY).filter(([k]) => ["O", "G", "FS", "EB"].includes(k))};
		case "optionalfeature": return of("optionalfeature");
		case "item": return of("item", i => !i._isGroup && !i._isVariant);
		case "creature": return of("creature");
		case "size": return {pairs: SIZES.slice(0, 5)};
		case "where": return {pairs: [["saves", "Saving throws"], ["checks", "Ability checks"], ["attacks", "Attacks"], ["ac", "Armor Class"], ["initiative", "Initiative"], ["spells", "Spells"], ["speed", "Speed"]]};
		case "attack": return {pairs: [["all", "All weapons"], ["melee", "Melee weapons"], ["ranged", "Ranged weapons"]]};
		case "slot": return {pairs: Array.from({length: 9}, (_, i): Pair => [String(i + 1), `Level ${i + 1}`])};
	}
}

export interface Start { kind: OwnKind; like?: string; f?: Record<string, any>; gains?: Gain[]; name?: string }
const most = <T>(l: T[]): T | undefined => [...Map.groupBy(l, x => x)].sort((a, b) => b[1].length - a[1].length)[0]?.[0];
/** The form that fits a question, with what the question already says about the answer. Scores are the Dungeon Master's numbers, not things. */
export function startFor (choice: Choice, db: Db): Start | null {
	const ents = choice.options.flatMap(o => { const e = o.kind && o.uid && !o.part ? db.get(o.kind, o.uid) : undefined; return e && !e._mine ? [e] : []; }), kind = most(choice.options.map(o => o.kind));
	const cls = choice.id.split(":")[0], className = db.get("class", cls)?.name;
	// Yes or no, and numbers of a rule, have no third answer to make up
	if (/^bastion(?::haunted|:place)?$|^rule:/.test(choice.id)) return null;
	switch (choice.kind) {
		case "ability": case "points": return null;
		case "subclass": return {kind: "subclass", f: {cls}};
		case "lineage": { const kin = ents[0]?._versionBase, base = kin && db.get("species", `${kin.name}|${kin.source}`); return base ? {kind: "species", like: base._uid, f: {of: base._uid}} : {kind: "choice", f: {at: choice.id}}; }
		case "feat": return {kind: "feat", f: {category: most(ents.map(e => e.category as string)) ?? "G"}};
		case "spell": case "cantrip": return {kind: "spell", f: {level: choice.kind === "cantrip" ? 0 : Math.max(1, Math.min(...ents.map(e => e.level as number), 9)), lists: className ? [className] : []}};
		case "creature": return {kind: "creature"};
		case "language": return {kind: "language"};
		case "list": if (kind === "facility") return {kind: "facility", f: {type: /:L\d+$/.test(choice.id) ? "special" : "basic"}}; break;
		case "skill": case "skillOrTool": return {kind: "skill"};
		case "tool": return {kind: "item", f: {what: "T"}};
		case "mastery": return {kind: "item", f: {what: "M", martial: true, mastery: "sap|xphb"}};
		case "option": if (kind === "optionalfeature") return {kind: "optionalfeature", f: {types: [most(ents.flatMap(e => e.featureType as string[]))].filter(Boolean)}};
	}
	return {kind: "choice", f: {at: choice.id}, ...(choice.kind === "size" ? {gains: [{k: "size", id: "a"}]} : {})};
}
/** Where a thing made on the way stands in a list: by its entry, or as an answer of one's own. */
export const isIt = (tag: string) => (o: {id: string; uid?: string}): boolean => o.id === `own:${tag}` || !!o.uid?.startsWith(`${tag}|`) || o.id.startsWith(`${tag}|`);
/** Nothing was written into it yet. */
export const untouched = (o: Own): boolean => !o.name.trim() && !o.text?.trim() && !o.gains?.length && !o.parts?.length;
