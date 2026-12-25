// Optional rules a table may play with. The books offer them, and none is on until somebody switches it on.
// Some change the sheet, some change what a rest gives back, and the rest are only kept at hand.
import {parts, rowsOf, tables} from "../chapters/cut.ts";
import type {Ent} from "../loader/copy.ts";
import type {Db} from "../loader/load.ts";
import {ABILITIES, ABILITY_NAME, num, sum, type Ability, type Character, type ExtraAbility, type Num, type Sheet, type Src} from "../model.ts";
import {plain} from "../text.ts";
import type {Build, Owner, Rule} from "./build.ts";
import {featOptions, gainFeat} from "./feats.ts";

export interface TableRule { /** The entry, and the part of it that is meant. */ id: string; name: string; sort: "sheet" | "play" | "read"; /** What it does, in a few plain words. */ line: string; /** Only one of a group can be on. */ group?: string }
export const TABLE_RULES: TableRule[] = [
	{id: "spell points|dmg", name: "Spell points", sort: "sheet", line: "One pool of points in place of spell slots."},
	{id: "hero points|dmg", name: "Hero Points", sort: "sheet", line: "A few points per level, each worth a d6 on a roll."},
	{id: "new ability scores: honor and sanity|dmg#honor", name: "Honor", sort: "sheet", line: "A seventh ability score for a code of honor."},
	{id: "new ability scores: honor and sanity|dmg#sanity", name: "Sanity", sort: "sheet", line: "One more ability score, against madness."},
	{id: "proficiency dice|dmg", name: "Proficiency dice", sort: "sheet", line: "Roll a die where you would add your Proficiency Bonus."},
	{id: "encumbrance|phb", name: "Encumbrance", sort: "sheet", line: "A heavy pack slows your hero down early."},
	{id: "skill variants|dmg#ability check proficiency", name: "Abilities in place of skills", sort: "sheet", group: "skills", line: "Your hero is good at every check with two abilities."},
	{id: "skill variants|dmg#background proficiency", name: "Background in place of skills and tools", sort: "sheet", group: "skills", line: "Your hero is good at whatever their past prepared them for."},
	{id: "skill variants|dmg#personality trait proficiency", name: "Personality in place of skills", sort: "sheet", group: "skills", line: "Good traits help a check, bad ones hinder it."},
	{id: "alternatives to epic boons|dmg", name: "Alternatives to epic boons", sort: "sheet", line: "At level 20, higher scores or more feats as a reward."},
	{id: "rest variants|dmg#epic heroism", name: "Epic heroism", sort: "play", group: "rests", line: "A Short Rest takes 5 minutes, a Long Rest 1 hour."},
	{id: "rest variants|dmg#gritty realism", name: "Gritty realism", sort: "play", group: "rests", line: "A Short Rest takes 8 hours, a Long Rest 7 days."},
	{id: "healing|dmg#slow natural healing", name: "Slow natural healing", sort: "play", line: "A Long Rest heals only through Hit Dice."},
	{id: "healing|dmg#healing surges", name: "Healing surges", sort: "play", line: "Spend Hit Dice in the middle of a fight."},
	{id: "healing|dmg#healer's kit dependency", name: "Healer's kit dependency", sort: "play", line: "No Hit Dice on a Short Rest without a healer's kit."},
];
/** Carried out elsewhere: feats and multiclassing are always on, the origin has its own switch, and downtime has its own page. */
const ELSEWHERE = /^(?:downtime|feats\||multiclassing\||customizing (?:your origin|ability scores)\||optional class features\||renown\||skills with different abilities\||player characters as )/;
const mine = new Set(TABLE_RULES.map(r => r.id.split("#")[0]));
/** Rules that change nothing the program counts. A table that plays with one finds its text under "My turn". */
export function rulesToRead (db: Db): Ent[] {
	return db.all("variantrule").filter(e => /^(?:O|V|VO|VV)$/.test(e.ruleType ?? "") && !ELSEWHERE.test(e._uid) && !mine.has(e._uid) || ALSO.has(e._uid)).sort((a, b) => a.name.localeCompare(b.name));
}
const ALSO = new Set(["madness|dmg", "fear and stress|vrgr", "haunted traps|vrgr", "survivors|vrgr", "milestones|dmg", "level advancement without xp|dmg", "inspiration|dmg"]);
export const playsWith = (c: Pick<Character, "table">, id: string): boolean => !!c.table?.rules?.includes(id);
/** The text of a rule, or of the part of it that is meant. */
export function ruleText (db: Db, id: string): {name: string; entries: any[]} {
	const [uid, part] = id.split("#"), e = db.need("variantrule", uid);
	if (!part) return {name: e.name, entries: e.entries};
	const p = parts(e).find((x: any) => x.name.toLowerCase().startsWith(part));
	if (!p) throw new Error(`${uid}: no part called ${part}`);
	return {name: p.name, entries: p.entries};
}

const by = (uid: string, where: string, quotes: string[]): Rule => ({kind: "variantrule", uid, by: where, quotes});
export const OPTIONAL_RULES: Rule[] = [
	by("spell points|dmg", "spellPoints", ["you gain a pool of spell points instead.", "you regain all spent spell points when you finish a long rest.", "You can use spell points to create one slot of each level of 6th or higher. You can't create another slot of the same level until you finish a long rest.",
		"For a paladin or ranger, halve the character's level in that class and then consult the table. For a fighter (Eldritch Knight) or rogue (Arcane Trickster), divide the character's level in that class by three."]),
	by("hero points|dmg", "gainOptional", ["a character starts with 5 hero points at 1st level.", "gains a new total equal to 5 + half the character's level."]),
	by("new ability scores: honor and sanity|dmg", "extraScores and the page for ability scores", ["add one 11 to the array for each optional ability you add.", "add 3 points to the number of points for each optional ability you add.", "have them roll for the added ability scores.", "Unlike other abilities, Honor can't be raised with normal ability score increases.", "a character can increase his or her Sanity through level advancement."]),
	by("proficiency dice|dmg", "withDice", ["Instead of adding a proficiency bonus to an ability check, an attack roll, or saving throw, the character's player rolls a die.", "the player rolls the character's proficiency die twice instead of once."]),
	by("encumbrance|phb", "encumbrance", ["ignore the Strength column of the Armor table in chapter 5.", "If you carry weight in excess of 5 times your Strength score, you are encumbered, which means your speed drops by 10 feet.", "your speed drops by 20 feet and you have disadvantage on ability checks, attack rolls, and saving throws that use Strength, Dexterity, or Constitution."]),
	by("skill variants|dmg", "skillsBy", ["each character has proficiency in two abilities: one tied to the character's class and one tied to the character's background.", "Selecting an ability counts as two of the character's Expertise choices.", "that character instead selects another ability check in which to gain proficiency.",
		"With this variant rule, characters don't have skill or tool proficiencies.", "a character can add his or her proficiency bonus to any ability check directly related to the character's positive personality traits."]),
	by("alternatives to epic boons|dmg", "gainOptional", ["These two options can be awarded to a character more than once.", "The character can increase one ability score by 2 or increase two ability scores by 1 each. The ability score can now be increased above 20, up to a maximum of 30.", "The character gains a new feat chosen by the player, but subject to your approval."]),
	by("rest variants|dmg", "the page for rests", ["This variant uses a short rest of 5 minutes and a long rest of 1 hour.", "This variant uses a short rest of 8 hours and a long rest of 7 days.", "to restore expended spell slots equal to only half their maximum spell slots (rounded down) at the end of a long rest, and to limit spell slots restored to 5th level or lower."]),
	by("healing|dmg", "engine/play.ts", ["A character can't spend any Hit Dice after finishing a short rest until someone expends one use of a healer's kit", "a character can use a healing surge and spend up to half his or her Hit Dice.", "a character regains all spent Hit Dice at the end of a long rest. With a short rest, a character regains Hit Dice equal to his or her level divided by four (minimum of one die).", "Characters don't regain hit points at the end of a long rest. Instead, a character can spend Hit Dice to heal at the end of a long rest, just as with a short rest."]),
];

OPTIONAL_RULES.push(by("skills with different abilities|phb", "ui/src/table/Over.svelte, under the sum of a skill", ["In some situations, though, your proficiency might reasonably apply to a different kind of check.", "you might ask your DM if you can apply a proficiency to a different check"]));

const srcOf = (id: string): Src => ({label: TABLE_RULES.find(r => r.id === id)!.name, kind: "variantrule", uid: id.split("#")[0]});
const owner = (b: Build, id: string): Owner => ({id: `rule:${id.split("|")[0]}`, src: srcOf(id), ent: b.db.need("variantrule", id.split("#")[0]), step: "features", level: 1, from: "Your table's rules"});

/** Pools and questions the rules bring. Runs before the numbers are added up. */
export function gainOptional (b: Build): void {
	if (b.plays("hero points|dmg") && b.level) b.resource("hero-points", "Hero Points", sum([{label: "Every hero", value: 5, src: srcOf("hero points|dmg")}, ...(b.level > 1 ? [{label: "Half your level", value: Math.floor(b.level / 2)}] : [])]), "new level", srcOf("hero points|dmg"), "d6");
	if (b.plays("healing|dmg#healing surges")) b.resource("healing-surge", "Healing surge", num(1, "Once per rest", srcOf("healing|dmg#healing surges")), "Short or Long Rest", srcOf("healing|dmg#healing surges"));
	if (b.plays("alternatives to epic boons|dmg") && b.level >= 20) {
		const o = owner(b, "alternatives to epic boons|dmg"), names: Record<string, string> = {score: "Ability Score Improvement", feat: "New Feat"};
		const got = b.pick({id: "rule:boons", kind: "list", title: "Rewards past level 20", ask: "What did your DM award in place of an epic boon? Both can be awarded more than once.", count: 8, optional: true, owner: o, options: [1, 2, 3, 4].flatMap(n => Object.entries(names).map(([k, label]) => ({id: `${k}${n}`, label: n > 1 ? `${label}, once more` : label})))});
		for (const g of got) {
			const at = {...o, id: `rule:boons:${g}`, src: {...o.src, label: `${names[g.slice(0, -1)]} ${g.at(-1)}`}};
			if (g.startsWith("score")) b.abilityField([{choose: {from: ABILITIES, amount: 2}, max: 30}, {choose: {from: ABILITIES, count: 2}}], at);
			else { const [uid] = b.pick({id: at.id, kind: "feat", title: at.src.label, ask: "Choose a feat your DM agrees to.", count: 1, options: featOptions(b, () => true), owner: at}); if (uid) gainFeat(b, uid, {id: `${at.id}>${uid}`, step: "features", level: 20, from: "Your table's rules"}); }
		}
	}
}

// ------------------------------------------------------------ Honor and Sanity

export const EXTRA_ABILITIES: Record<ExtraAbility, {name: string; line: string; id: string}> = {
	hon: {name: "Honor", line: "Devotion to a code, and knowing it", id: "new ability scores: honor and sanity|dmg#honor"},
	san: {name: "Sanity", line: "A level head before things beyond reason", id: "new ability scores: honor and sanity|dmg#sanity"},
};
export const extrasOf = (c: Pick<Character, "table">): ExtraAbility[] => (Object.keys(EXTRA_ABILITIES) as ExtraAbility[]).filter(k => playsWith(c, EXTRA_ABILITIES[k].id));
export function extraScores (b: Build): Sheet["extra"] {
	return extrasOf(b.char).map(k => {
		const v = b.char.abilities.scores[k], x = EXTRA_ABILITIES[k];
		const raised = k === "san" ? b.sanity : [];
		const score: Num = b.tuned(`score:${k}`, sum([...(v == null ? [] : [{label: "Starting score", value: v}]), ...raised]));
		return {id: k, name: x.name, line: x.line, score, set: v != null, mod: Math.floor((score.value - 10) / 2)};
	});
}

// ------------------------------------------------------------ spell points

/** "Spell Level | Point Cost" and "Class Level | Spell Points | Max Spell Level", as the book prints them. */
export function pointTables (db: Db): {cost: number[]; by: {points: number; top: number}[]} {
	const l = tables(db.need("variantrule", "spell points|dmg").entries, () => true), at = (c: string) => l.find(t => t.caption === c), n = (x: any) => Number(/\d+/.exec(plain(String(x)))![0]);
	return {cost: rowsOf(at("Spell Point Cost")).map(r => n(r[1])), by: rowsOf(at("Spell Points by Level")).map(r => ({points: n(r[1]), top: n(r[2])}))};
}
/** A caster's level on the table. Half and third levels are rounded down like every division, unless the class itself says up. */
export function spellPoints (b: Build): Sheet["points"] {
	if (!b.plays("spell points|dmg")) return undefined;
	const list = b.casters.filter(c => !c.pact && c.slots.some(Boolean));
	const at = list.map(c => {
		const level = b.classLevels.get(c.id.split(":")[0]) ?? 0, n = {full: level, "half up": Math.ceil(level / 2), "half down": Math.floor(level / 2), third: Math.floor(level / 3), pact: 0, none: 0}[c.weight];
		return {label: c.weight === "full" ? `${c.name} ${level}` : `${c.name} ${level}, counted as ${n}`, n};
	});
	const total = Math.min(20, at.reduce((t, x) => t + x.n, 0));
	if (!total) return undefined;
	const {cost, by} = pointTables(b.db);
	return {max: b.tuned("uses:spell-points", sum([{label: `Level ${total} on the table (${at.map(x => x.label).join(" and ")})`, value: by[total - 1].points, src: srcOf("spell points|dmg")}])), top: by[total - 1].top, cost};
}

// ------------------------------------------------------------ proficiency dice

/** Takes the Proficiency Bonus out of a roll and puts its die in. Twice where the bonus was doubled. */
export function withDice (b: Build): (n: Num) => Num {
	if (!b.plays("proficiency dice|dmg")) return n => n;
	const [t] = tables(b.db.need("variantrule", "proficiency dice|dmg").entries, x => x.caption === "Proficiency Dice");
	const die = plain(String(rowsOf(t).find(r => { const [a, z] = plain(String(r[0])).match(/\d+/g)!.map(Number); return Math.max(1, b.level) >= a && Math.max(1, b.level) <= z; })![2]));
	return n => {
		const p = n.parts.find(x => /^Proficiency Bonus/.test(x.label));
		if (!p) return n;
		const times = p.value === 2 * b.pb ? 2 : 1;
		return {...n, value: n.value - p.value, die: `${times}${die.replace(/^1/, "")}`, parts: n.parts.map(x => (x === p ? {...x, label: `${times === 2 ? "Proficiency die, rolled twice" : "Proficiency die"}: ${times}${die.replace(/^1/, "")}`, value: 0} : x))};
	};
}

// ------------------------------------------------------------ encumbrance

export function encumbrance (b: Build, weight: number): void {
	if (!b.plays("encumbrance|phb")) return;
	const str = b.score("str"), src = srcOf("encumbrance|phb");
	if (!str || weight <= 5 * str) return;
	const heavy = weight > 10 * str;
	b.speed.push({label: heavy ? "Heavily encumbered" : "Encumbered", value: heavy ? -20 : -10, src});
	b.warnings.push({text: `Your gear weighs ${Math.round(weight)} lb., more than ${heavy ? 10 : 5} times your Strength, so your Speed drops by ${heavy ? 20 : 10} feet${heavy ? ", and you have Disadvantage on checks, attack rolls and saving throws that use Strength, Dexterity or Constitution" : ""}.`, from: src});
	if (heavy) for (const on of ["save:str", "save:dex", "save:con", "attack", "checks"]) b.note(on, on === "checks" ? "Disadvantage with Strength, Dexterity and Constitution: heavily encumbered" : "Disadvantage while heavily encumbered", src);
}

// ------------------------------------------------------------ other ways to be good at something

export interface OtherSkills { /** Abilities whose every check gets the bonus. */ on: Map<Ability, Src>; twice: Map<Ability, Src>; tools: boolean }
/** Replaces skill proficiencies by what the table uses instead. The questions about skills go away with them. */
export function skillsBy (b: Build): OtherSkills | null {
	const way = (["ability check proficiency", "background proficiency", "personality trait proficiency"] as const).find(w => b.plays(`skill variants|dmg#${w}`));
	if (!way) return null;
	const id = `skill variants|dmg#${way}`, o = owner(b, id), out: OtherSkills = {on: new Map(), twice: new Map(), tools: way !== "background proficiency"};
	const gone = b.choices.filter(c => c.kind === "skill" || c.kind === "expertise" || (!out.tools && (c.kind === "tool" || c.kind === "skillOrTool")));
	b.choices = b.choices.filter(c => !gone.includes(c));
	const origin = (s?: Src) => s?.kind === "class" || s?.kind === "background";
	if (way === "ability check proficiency") {
		const first = b.db.get("class", b.char.levels[0]?.cls ?? ""), row = rowsOf(tables(o.ent.entries, t => t.caption === "Ability Check Proficiency by Class")[0]).find(r => plain(String(r[0])) === first?.name);
		const words = row ? plain(String(row[1])) : "Any one", from = ABILITIES.filter(a => words === "Any one" || words.includes(ABILITY_NAME[a]));
		const ask = (key: string, title: string, why: string, list: Ability[], count: number): Ability[] => b.pick({id: `rule:skills:${key}`, kind: "list", title, ask: why, count, owner: o, options: list.map(a => ({id: a, label: ABILITY_NAME[a], note: `every ${ABILITY_NAME[a]} check`}))}) as Ability[];
		for (const a of ask("class", `Good at: from your class`, "Your table uses abilities in place of skills. Your hero adds the Proficiency Bonus to every check with this ability.", from, 1)) out.on.set(a, first ? {label: first.name, kind: "class", uid: first._uid} : o.src);
		for (const a of ask("background", "Good at: from your background", "One more ability, tied to your background. Your DM can say which one fits it.", ABILITIES.filter(a => !out.on.has(a)), 1)) out.on.set(a, b.background ? {label: b.background.name, kind: "background", uid: b.background._uid} : o.src);
		// Skills from anywhere else become abilities too: the ones a feature names, and the ones it lets the player choose
		const picked = new Set(gone.flatMap(c => c.picked)), fixed = [...b.skills].filter(([s, x]) => !origin(x.trained) && !picked.has(s)).length, asked = gone.filter(c => c.kind === "skill" && !origin(c.from)).reduce((n, c) => n + c.count, 0);
		const more = Math.min(4, fixed + asked), left = ABILITIES.filter(a => !out.on.has(a));
		if (more && left.length) for (const a of ask("more", "Good at: from your features", "Where a feature gives your hero another skill, they become good at another ability instead.", left, Math.min(more, left.length))) out.on.set(a, o.src);
		const twice = Math.min(out.on.size, Math.floor(gone.filter(c => c.kind === "expertise").reduce((n, c) => n + c.count, 0) / 2));
		if (twice) for (const a of ask("expert", "Expertise", "Your hero's Proficiency Bonus is doubled for checks with this ability.", [...out.on.keys()], twice)) out.twice.set(a, o.src);
	} else {
		const back = way === "background proficiency";
		b.note("checks", back ? `Add your Proficiency Bonus (+${b.pb}) to any check that ${b.background ? `your past as ${/^[AEIOU]/.test(b.background.name) ? "an" : "a"} ${b.background.name}` : "your background"} prepared you for` : `Add your Proficiency Bonus (+${b.pb}) to any check that one of your positive traits helps with. A negative trait that gets in the way gives Disadvantage`, o.src);
		if (gone.some(c => c.kind === "expertise") || [...b.skills.values()].some(s => s.expert)) b.note("checks", back ? "Expertise doubles it for parts of your past that you name" : "Expertise doubles it for traits that you name", o.src);
	}
	b.skills.clear();
	if (!out.tools) b.tools.clear();
	return out;
}

