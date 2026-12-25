// What something homemade changes, one line at a time: "+2 Strength", "resistance to fire", "Shield, twice per Long Rest".
// The player picks the lines from this list, so nothing is guessed from what they write about it.
import type {Db} from "../loader/load.ts";
import {ABILITIES, ABILITY_NAME, cap, num, signed, sum, type Ability, type Gain, type Num, type Part} from "../model.ts";
import {SKILLS, type Build, type Owner} from "./build.ts";
import {askFeat, gainOption} from "./classes.ts";
import {FEAT_CATEGORY, gainFeat, printed} from "./feats.ts";
import {hooksOf} from "./derive.ts";
import {DAMAGE_TYPES} from "./readers.ts";

export const CONDITIONS = ["Blinded", "Charmed", "Deafened", "Exhaustion", "Frightened", "Grappled", "Incapacitated", "Paralyzed", "Petrified", "Poisoned", "Prone", "Restrained", "Stunned", "Unconscious"];
/** What the second field of a line offers. A kind of entry is searched for, everything else is a short list. */
export type Among = "ability" | "abilityAll" | "skill" | "skillAll" | "tool" | "language" | "armor" | "weapon" | "damage" | "condition" | "sense" | "move" | "spell" | "class" | "feat" | "featKind" | "optionalfeature" | "item" | "creature" | "size" | "where" | "attack" | "slot";
export interface GainKind {
	k: string;
	/** As it stands in the list of effects, and the heading it is listed under. */
	label: string;
	group: "Scores and training" | "Defense" | "Moving and sensing" | "Fighting" | "Magic" | "Powers";
	of?: Among;
	/** "Your choice" is one of the answers. */
	any?: boolean;
	/** The number: lowest, highest, what it starts with, and the size of a step. */
	n?: [low: number, high: number, start: number, by?: number];
	/** What the number is counted in, printed behind it. */
	unit?: string;
	/** The number may follow the Proficiency Bonus, an ability or the level instead. */
	grows?: boolean;
	/** How often it can be used. */
	rest?: boolean;
	text?: string;
	/** The line in plain words, for the entry itself. */
	words: (g: Gain, db: Db) => string;
	gain: (b: Build, o: Owner, g: Gain, id: string) => void;
}

const ANY = "any";
const named = (g: Gain): string => cap(String(g.of ?? "").split("|")[0]);
const nameOf = (db: Db, kind: "spell" | "feat" | "optionalfeature" | "item" | "creature", uid?: string): string => { const e = uid ? db.get(kind, uid) : undefined; return e ? printed(e) : named({k: "", of: uid}); };
const PER: Record<string, string> = {pb: "your Proficiency Bonus", level: "your level", half: "half your level"};
const perWords = (g: Gain): string => PER[g.per ?? ""] ?? (g.per ? `your ${ABILITY_NAME[g.per as Ability]} modifier` : "");
/** "+2", or "+ your Wisdom modifier". */
const plus = (g: Gain): string => (g.per ? `+ ${perWords(g)}` : signed(g.n ?? 1));
/** The number of a line. Growing ones are asked for once every score is known. */
function amount (b: Build, o: Owner, g: Gain, least = -99): Num {
	const at = o.cls ? b.clsLevel(o) : b.level;
	const n = g.per === "pb" ? b.pbNum() : g.per === "level" ? num(at, "Level", o.src) : g.per === "half" ? num(Math.floor(at / 2), "Half your level", o.src) : g.per ? sum([b.modPart(g.per as Ability)]) : num(g.n ?? 1, o.src.label, o.src);
	return n.value < least ? num(least, "At least one", o.src) : n;
}
const part = (b: Build, o: Owner, g: Gain): Part => ({label: o.src.label, value: amount(b, o, g).value, src: o.src});
const often = (g: Gain): string => (g.per ? `a number of times equal to ${perWords(g)}` : ["", "once", "twice", "three times"][g.n ?? 1] ?? `${g.n} times`) + ` per ${g.back ?? "Long Rest"}`;
const ability = (b: Build, o: Owner, g: Gain): Ability | null => (g.with as Ability) || b.castingAbility(o) || b.casters[0]?.ability || null;
const WHERE: Record<string, string> = {saves: "Saving throws", checks: "Ability checks", attacks: "Attack rolls", ac: "Armor Class", initiative: "Initiative", spells: "Spells", speed: "Speed"};

export const GAINS: GainKind[] = [
	{k: "score", label: "Raise an ability score", group: "Scores and training", of: "ability", any: true, n: [-4, 10, 1],
		words: g => (g.of === ANY ? `${signed(g.n ?? 1)} to one ability score of your choice` : `${ABILITY_NAME[g.of as Ability] ?? "?"} ${signed(g.n ?? 1)}`),
		gain: (b, o, g, id) => {
			const n = g.n ?? 1;
			if (g.of === ANY) return n > 0 ? b.abilityField([{choose: {from: ABILITIES, amount: n, count: 1}}], {...o, id}) : undefined;
			if (!ABILITIES.includes(g.of as Ability)) return;
			if (n > 0) b.raise(g.of as Ability, n, 20, o.src); else if (!b.counted(o.src)) b.scores[g.of as Ability].push({label: o.src.label, value: n, src: o.src});
		}},
	{k: "skill", label: "Proficiency in a skill", group: "Scores and training", of: "skill", any: true, n: [1, 6, 1],
		words: g => (g.of === ANY ? `Proficiency in ${g.n ?? 1} ${(g.n ?? 1) === 1 ? "skill" : "skills"} of your choice` : `Proficiency in ${named(g)}`),
		gain: (b, o, g, id) => (g.of === ANY ? b.askProf(`${id}:skill`, "skill", Object.keys(SKILLS), g.n ?? 1, o) : g.of! in SKILLS ? b.trainSkill(g.of!, o.src) : undefined)},
	{k: "expert", label: "Expertise in a skill", group: "Scores and training", of: "skill", any: true, n: [1, 6, 1],
		words: g => (g.of === ANY ? `Expertise in ${g.n ?? 1} of your skills` : `Expertise in ${named(g)}`),
		gain: (b, o, g, id) => { if (g.of === ANY) return b.askExpertise(`${id}:expertise`, Object.keys(SKILLS), g.n ?? 1, o); if (!(g.of! in SKILLS)) return; b.trainSkill(g.of!, o.src); b.defer(29, () => b.expertSkill(g.of!, o.src)); }},
	{k: "tool", label: "Proficiency with a tool", group: "Scores and training", of: "tool", any: true, n: [1, 6, 1],
		words: g => (g.of === ANY ? `Proficiency with ${g.n ?? 1} ${(g.n ?? 1) === 1 ? "tool" : "tools"} of your choice` : `Proficiency with ${named(g)}`),
		gain: (b, o, g, id) => (g.of === ANY ? b.askProf(`${id}:tool`, "tool", b.toolList().map(i => i.name.toLowerCase()), g.n ?? 1, o) : g.of ? b.trainTool(b.toolUid(g.of), o.src) : undefined)},
	{k: "language", label: "A language", group: "Scores and training", of: "language", any: true, n: [1, 6, 1],
		words: g => (g.of === ANY ? `${g.n ?? 1} ${(g.n ?? 1) === 1 ? "language" : "languages"} of your choice` : `You know ${g.of ?? "?"}`),
		gain: (b, o, g, id) => (g.of === ANY ? b.askLanguage(`${id}:language`, ["standard", "rare", "exotic", "secret"], g.n ?? 1, o) : g.of ? b.addLanguage(g.of, o.src) : undefined)},
	{k: "save", label: "Proficiency in a saving throw", group: "Scores and training", of: "ability", any: true,
		words: g => `Proficiency in ${g.of === ANY ? "one kind of saving throw of your choice" : `${ABILITY_NAME[g.of as Ability] ?? "?"} saving throws`}`,
		gain: (b, o, g, id) => { if (g.of === ANY) b.askSave(`${id}:save`, ABILITIES, o); else if (ABILITIES.includes(g.of as Ability)) b.saves.set(g.of as Ability, b.saves.get(g.of as Ability) ?? o.src); }},
	{k: "armor", label: "Training with armor", group: "Scores and training", of: "armor", words: g => `Training with ${g.of === "shield" ? "shields" : `${g.of} armor`}`, gain: (b, o, g) => { if (g.of) b.trainArmor(g.of, o.src); }},
	{k: "weapon", label: "Proficiency with weapons", group: "Scores and training", of: "weapon", words: (g, db) => `Proficiency with ${["simple", "martial"].includes(g.of!) ? `${g.of} weapons` : g.of === "firearms" ? "firearms" : nameOf(db, "item", g.of)}`,
		gain: (b, o, g) => { if (g.of) b.trainWeapon(g.of, ["simple", "martial"].includes(g.of) ? `${cap(g.of)} weapons` : g.of === "firearms" ? "Firearms" : nameOf(b.db, "item", g.of), o.src); }},
	{k: "mastery", label: "Weapon Mastery", group: "Scores and training", n: [1, 6, 1], words: g => `The mastery property of ${g.n ?? 1} ${(g.n ?? 1) === 1 ? "kind of weapon" : "kinds of weapon"}`, gain: (b, o, g, id) => b.askMastery(`${id}:mastery`, g.n ?? 1, o)},

	{k: "hp", label: "More Hit Points", group: "Defense", n: [-20, 100, 5], grows: true, words: g => `${plus(g)} Hit Points`, gain: (b, o, g) => b.onFinish(() => b.hp.push(part(b, o, g)))},
	{k: "hplevel", label: "More Hit Points for every level", group: "Defense", n: [1, 10, 1], words: g => `${signed(g.n ?? 1)} Hit Points for every level`,
		gain: (b, o, g) => b.onFinish(() => { const l = o.cls ? b.clsLevel(o) : b.level; b.hp.push({label: `${o.src.label}: ${g.n ?? 1} × level ${l}`, value: (g.n ?? 1) * l, src: o.src}); })},
	{k: "ac", label: "Bonus to Armor Class", group: "Defense", n: [-5, 10, 1], words: g => `${signed(g.n ?? 1)} to Armor Class`, gain: (b, o, g) => { b.acBonus.push({value: g.n ?? 1, src: o.src, when: () => true}); }},
	{k: "acbase", label: "Armor Class without armor", group: "Defense", n: [10, 22, 13], unit: "plus Dexterity", words: g => `Without armor your Armor Class is ${g.n ?? 13} plus your Dexterity modifier`, gain: (b, o, g) => b.addArmorFormula(o, g.n ?? 13, ["dex"])},
	{k: "resist", label: "Resistance to damage", group: "Defense", of: "damage", any: true, words: g => `Resistance to ${g.of === ANY ? "one kind of damage of your choice" : `${named(g)} damage`}`,
		gain: (b, o, g, id) => { if (g.of === ANY) b.resistField([{choose: {from: DAMAGE_TYPES}}], {...o, id}); else if (g.of) b.addResist(named(g), o.src); }},
	{k: "immune", label: "Immunity to damage", group: "Defense", of: "damage", words: g => `Immunity to ${named(g)} damage`, gain: (b, o, g) => { if (g.of) b.addDefense("immune", named(g), o.src); }},
	{k: "vulnerable", label: "Vulnerability to damage", group: "Defense", of: "damage", words: g => `Vulnerability to ${named(g)} damage`, gain: (b, o, g) => { if (g.of) b.addDefense("vulnerable", named(g), o.src); }},
	{k: "condition", label: "Immunity to a condition", group: "Defense", of: "condition", words: g => `You can't have the ${named(g)} condition`, gain: (b, o, g) => { if (g.of) b.addDefense("condition", named(g), o.src); }},
	{k: "saves", label: "Bonus to saving throws", group: "Defense", of: "abilityAll", n: [-5, 10, 1], grows: true, words: g => `${plus(g)} to ${g.of && g.of !== "all" ? ABILITY_NAME[g.of as Ability] : "all"} saving throws`,
		gain: (b, o, g) => { b.saveBonus.push({on: g.of && g.of !== "all" ? [g.of as Ability] : "all", part: () => part(b, o, g)}); }},

	{k: "sense", label: "Darkvision or another sense", group: "Moving and sensing", of: "sense", n: [5, 300, 60, 5], unit: "feet", words: g => `${named(g)} ${g.n ?? 60} feet`, gain: (b, o, g) => { if (g.of) b.addSense(named(g), g.n ?? 60, o.src); }},
	{k: "speed", label: "More Speed", group: "Moving and sensing", n: [-30, 60, 5, 5], unit: "feet", words: g => `${signed(g.n ?? 5)} feet of Speed`, gain: (b, o, g) => b.moreSpeed(g.n ?? 5, o.src)},
	{k: "move", label: "Fly, swim, climb or burrow", group: "Moving and sensing", of: "move", n: [0, 120, 0, 5], unit: "feet, 0 is your walking Speed", words: g => `A ${named(g)} Speed ${g.n ? `of ${g.n} feet` : "equal to your Speed"}`,
		gain: (b, o, g) => { if (!g.of) return; if (g.n) b.moveFixed(named(g), g.n, o.src); else b.moveAs(named(g), 1, o.src); }},
	{k: "size", label: "Another size", group: "Moving and sensing", of: "size", words: g => `Your size is ${{T: "Tiny", S: "Small", M: "Medium", L: "Large", H: "Huge"}[g.of ?? "M"]}`, gain: (b, _o, g) => { if (g.of) b.sizeNow = g.of; }},
	{k: "passive", label: "Bonus to Passive Perception", group: "Moving and sensing", n: [-5, 10, 5], words: g => `${signed(g.n ?? 5)} to Passive Perception`, gain: (b, o, g) => { b.passiveBonus.push(part(b, o, g)); }},

	{k: "initiative", label: "Bonus to Initiative", group: "Fighting", n: [-5, 10, 2], grows: true, words: g => `${plus(g)} to Initiative`, gain: (b, o, g) => b.onFinish(() => b.initiative.push(part(b, o, g)))},
	{k: "hit", label: "Bonus to weapon attack rolls", group: "Fighting", of: "attack", n: [-5, 10, 1], grows: true, words: g => `${plus(g)} to attack rolls with ${attackWords(g)}`, gain: (b, o, g) => { hooksOf.get(b)!.hit.push(i => (fits(g, i) ? part(b, o, g) : null)); }},
	{k: "damage", label: "Bonus to weapon damage", group: "Fighting", of: "attack", n: [-5, 20, 1], grows: true, words: g => `${plus(g)} to damage with ${attackWords(g)}`, gain: (b, o, g) => { hooksOf.get(b)!.damage.push(i => (fits(g, i) ? part(b, o, g) : null)); }},
	{k: "attacks", label: "More attacks per Attack action", group: "Fighting", n: [2, 6, 2], unit: "in total", words: g => `You attack ${["", "", "twice", "three times", "four times"][g.n ?? 2] ?? `${g.n} times`} when you take the Attack action`,
		gain: (b, o, g) => { if (b.attackCount.value < (g.n ?? 2)) b.attackCount = num(g.n ?? 2, o.src.label, o.src); }},
	{k: "crit", label: "Critical Hits on lower rolls", group: "Fighting", n: [15, 19, 19], unit: "to 20", words: g => `You score a Critical Hit on a roll of ${g.n ?? 19} to 20`, gain: (b, o, g) => { if (b.critOn.value > (g.n ?? 19)) b.critOn = num(g.n ?? 19, o.src.label, o.src); }},
	{k: "checks", label: "Bonus to ability checks", group: "Fighting", of: "skillAll", n: [-5, 10, 1], grows: true, words: g => `${plus(g)} to ${g.of && g.of !== "all" ? `${named(g)} checks` : "all ability checks"}`,
		gain: (b, o, g) => { b.skillBonus.push({on: s => !g.of || g.of === "all" || s === g.of, part: () => part(b, o, g)}); }},

	{k: "spell", label: "A certain spell", group: "Magic", of: "spell", n: [0, 10, 1], unit: "free castings", rest: true, words: (g, db) => { const s = g.of ? db.get("spell", g.of) : undefined; return `You know ${nameOf(db, "spell", g.of)}${s && !s.level ? "" : g.n === 0 ? ", always prepared" : ` and can cast it ${often(g)} without a spell slot`}`; },
		gain: (b, o, g) => {
			const uid = b.spellUid(g.of ?? ""), s = b.db.get("spell", uid);
			// A spell may belong to a class that is only worked out later
			if (s) b.defer(39, () => b.addSpell({uid, how: s.level ? "always" : "cantrip", ability: ability(b, o, g), from: o.src, ...(s.level && g.n !== 0 ? {free: {max: num(g.n ?? 1, "Uses", o.src), back: g.back ?? "Long Rest"}} : {})}));
		}},
	{k: "cantrips", label: "Cantrips of your choice", group: "Magic", of: "class", any: true, n: [1, 6, 1], words: g => `${g.n ?? 1} ${(g.n ?? 1) === 1 ? "cantrip" : "cantrips"} of your choice${g.of && g.of !== ANY ? ` from the ${named(g)} list` : ""}`,
		gain: (b, o, g, id) => b.askSpells(`${id}:spell`, [{levels: [0], ...(g.of && g.of !== ANY ? {classes: [g.of]} : {})}], g.n ?? 1, true, o, uid => b.addSpell({uid, how: "cantrip", ability: ability(b, o, g), from: o.src}))},
	...[1, 2, 3, 4, 5, 6, 7, 8, 9].map((l): GainKind => ({k: `spells${l}`, label: `Level ${l} spells of your choice`, group: "Magic", of: "class", any: true, n: [1, 6, 1], words: g => `${g.n ?? 1} level ${l} ${(g.n ?? 1) === 1 ? "spell" : "spells"} of your choice${g.of && g.of !== ANY ? ` from the ${named(g)} list` : ""}, always prepared`,
		gain: (b, o, g, id) => b.askSpells(`${id}:spell`, [{levels: [l], ...(g.of && g.of !== ANY ? {classes: [g.of]} : {})}], g.n ?? 1, false, o, uid => b.addSpell({uid, how: "always", ability: ability(b, o, g), from: o.src}))})),
	{k: "slot", label: "More spell slots", group: "Magic", of: "slot", n: [1, 4, 1], words: g => `${g.n ?? 1} more level ${g.of ?? 1} spell ${(g.n ?? 1) === 1 ? "slot" : "slots"}`, gain: (b, o, g) => { b.slotMore.push({level: Number(g.of ?? 1), value: g.n ?? 1, src: o.src}); }},
	{k: "spellhit", label: "Bonus to spell attacks", group: "Magic", n: [-5, 5, 1], words: g => `${signed(g.n ?? 1)} to spell attack rolls`, gain: (b, o, g) => { b.spellAttack.push(part(b, o, g)); }},
	{k: "spelldc", label: "Bonus to your spell save DC", group: "Magic", n: [-5, 5, 1], words: g => `${signed(g.n ?? 1)} to your spell save DC`, gain: (b, o, g) => { b.spellDc.push(part(b, o, g)); }},

	{k: "uses", label: "Something you can use so often", group: "Powers", n: [1, 20, 1], grows: true, rest: true, text: "Dice it rolls, such as d6", words: g => `You can use this ${often(g)}${g.text ? `. It rolls ${g.text}` : ""}`,
		gain: (b, o, g, id) => b.onFinish(() => {
			const max = amount(b, o, g, 1), f = b.features.find(x => x.uid === o.ent._uid);
			b.resource(`${id}:uses`, o.src.label, max, g.back ?? "Long Rest", o.src, g.text?.trim() || undefined);
			f?.numbers.push({label: "Uses", num: max, note: `per ${g.back ?? "Long Rest"}`});
		})},
	{k: "dc", label: "A save DC of its own", group: "Powers", of: "ability", words: g => `Its save DC is 8 plus your ${ABILITY_NAME[g.of as Ability] ?? "?"} modifier and Proficiency Bonus`,
		gain: (b, o, g) => { if (ABILITIES.includes(g.of as Ability)) b.onFinish(() => b.features.find(x => x.uid === o.ent._uid)?.numbers.push({label: "Save DC", num: b.dc(g.of as Ability)})); }},
	{k: "note", label: "A reminder on the sheet", group: "Powers", of: "where", text: "Advantage against poison", words: g => `${WHERE[g.of ?? "checks"]}: ${g.text?.trim() || "?"}`, gain: (b, o, g) => { if (g.text?.trim()) b.note(g.of ?? "checks", g.text.trim(), o.src); }},
	{k: "feat", label: "A certain feat", group: "Powers", of: "feat", words: (g, db) => `The ${nameOf(db, "feat", g.of)} feat`, gain: (b, o, g, id) => { if (g.of && b.db.get("feat", g.of) && !b.feats.includes(g.of)) gainFeat(b, g.of, {id: `${id}:feat`, step: o.step, level: o.level, from: o.from}); }},
	{k: "anyfeat", label: "A feat of your choice", group: "Powers", of: "featKind", any: true, words: g => (g.of && g.of !== ANY ? `One ${FEAT_CATEGORY[g.of]} of your choice` : "One feat of your choice"),
		gain: (b, o, g, id) => askFeat(b, {...o, id: `${id}:feat`}, {title: `${o.src.label}: feat`, ask: "Choose a feat.", wanted: f => !g.of || g.of === ANY || f.category === g.of})},
	{k: "option", label: "A maneuver, invocation or the like", group: "Powers", of: "optionalfeature", words: (g, db) => nameOf(db, "optionalfeature", g.of), gain: (b, o, g, id) => { if (g.of && b.db.get("optionalfeature", g.of)) gainOption(b, g.of, {...o, id: `${id}:option`}, o.src.label); }},
	{k: "creature", label: "A creature that follows you", group: "Powers", of: "creature", words: (g, db) => `${nameOf(db, "creature", g.of)} follows you`, gain: (b, o, g, id) => { if (g.of && b.db.get("creature", g.of)) b.companions.push({id, group: "companion", title: o.src.label, from: o.src, forms: [g.of]}); }},
	{k: "item", label: "A piece of gear", group: "Powers", of: "item", n: [1, 50, 1], words: (g, db) => `${(g.n ?? 1) > 1 ? `${g.n} × ` : ""}${nameOf(db, "item", g.of)}`, gain: (b, o, g, id) => { if (g.of && b.db.get("item", g.of)) b.gearMore.push({id, uid: g.of, qty: g.n ?? 1, from: o.src.label}); }},
	{k: "gold", label: "Money", group: "Powers", n: [1, 100000, 10, 5], unit: "gold pieces", words: g => `${g.n ?? 10} gold pieces`, gain: (b, _o, g) => { b.coinsMore += (g.n ?? 10) * 100; }},
	{k: "attune", label: "Attune to more magic items", group: "Powers", n: [1, 3, 1], unit: "more", words: g => `You can attune to ${g.n ?? 1} more magic ${(g.n ?? 1) === 1 ? "item" : "items"}`, gain: (b, o, g) => { b.attuneMax = sum([...b.attuneMax.parts, part(b, o, g)]); }},
];
const attackWords = (g: Gain): string => ({melee: "melee weapons", ranged: "ranged weapons"}[g.of ?? ""] ?? "all weapons");
const fits = (g: Gain, i: any): boolean => !g.of || g.of === "all" || (/^R/.test(String(i.type ?? "")) ? "ranged" : "melee") === g.of;

const byKey = new Map(GAINS.map(g => [g.k, g]));
export const gainKind = (k: string): GainKind | undefined => byKey.get(k);
/** Whether every field a line needs has an answer. Until then it changes nothing. */
export const gainReady = (g: Gain): boolean => { const k = byKey.get(g.k); return !!k && (!k.of || !!g.of) && (g.k !== "note" || !!g.text?.trim()); };
export const gainWords = (g: Gain, db: Db): string => (gainReady(g) ? byKey.get(g.k)!.words(g, db) + (g.at && g.at > 1 ? ` (from level ${g.at})` : "") : "");

/** Applies every finished line. `o.id` with the line's own mark keeps the choices it asks for apart. */
export function gainAll (b: Build, list: Gain[] | undefined, o: Owner): void {
	const level = o.cls ? b.clsLevel(o) : b.level;
	for (const g of list ?? []) if (gainReady(g) && (g.at ?? 1) <= level) byKey.get(g.k)!.gain(b, o, g, `${o.id}:+${g.id ?? g.k}`);
}
