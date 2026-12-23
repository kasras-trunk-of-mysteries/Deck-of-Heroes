// Rules that bring creatures: animal companions, and Tasha's sidekicks, which turn a creature into a hero of its own.
import {ABILITY_NAME, cap, num, type Ability} from "../model.ts";
import type {Build, Owner, Rule} from "../derive/build.ts";
import {SKILLS} from "../derive/build.ts";
import {askImprovement} from "../derive/classes.ts";
import {primalCompanion, rangersCompanion, usesWeapons} from "../derive/companions.ts";
import {parseSpellFilter} from "../derive/spellfilter.ts";
import {adv, cls, hooks, levelPart, plus, steps, sub} from "./kit.ts";

const SHORT = "Short or Long Rest", LONG = "Long Rest";
const armed = (b: Build): boolean => !!b.side && usesWeapons(b.side, b);
const EXPERT = "expert sidekick|tce", CASTER = "spellcaster sidekick|tce", WARRIOR = "warrior sidekick|tce";
const pickOne = (b: Build, o: Owner, id: string, title: string, ask: string, options: {id: string; label: string; note?: string}[]): string | undefined => b.pick({id: `${o.id}:${id}`, kind: "list", title, ask, count: 1, options, owner: o})[0];
const extra = (b: Build, o: Owner): void => { const n = b.finalLevel(o.cls!) >= 15 ? 3 : 2; if (n > b.attackCount.value) b.attackCount = num(n, "Extra Attack", o.src); };
const improve = (c: string, levels: number[], quote: string): Rule[] => levels.map(l => cls(c, l, "ability score improvement", [quote, "The sidekick can't increase an ability score above 20 using this feature."], {gain: askImprovement, quiet: true}));
const SCHOOLS: Record<string, string> = {A: "Abjuration", C: "Conjuration", D: "Divination", E: "Enchantment", V: "Evocation", I: "Illusion", N: "Necromancy", T: "Transmutation"};
export const ROLES: Record<string, {ability: Ability; filter: string; lists: string}> = {
	mage: {ability: "int", filter: "class=Wizard", lists: "Wizard spells"},
	healer: {ability: "wis", filter: "class=Cleric;Druid", lists: "Cleric and Druid spells"},
	prodigy: {ability: "cha", filter: "class=Bard;Warlock", lists: "Bard and Warlock spells"},
};

export const CREATURES: Rule[] = [
	sub("ranger|phb", "beast master|phb", 3, "ranger's companion", ["Choose a beast that is no larger than Medium and that has a challenge rating of 1/4 or lower.", "Add your proficiency bonus to the beast's AC, attack rolls, and damage rolls, as well as to any saving throws and skills it is proficient in.", "Its hit point maximum equals its normal maximum or four times your ranger level, whichever is higher."], {gain: rangersCompanion}),
	sub("ranger|phb", "beast master|phb", 3, "primal companion", ["Choose its stat block—Beast of the Land, Beast of the Sea, or Beast of the Sky", "When you finish a long rest, you can summon a different primal beast."], {gain: primalCompanion}, "tce"),
	sub("ranger|xphb", "beast master|xphb", 3, "primal companion", ["Choose its stat block: Beast of the Land, Beast of the Sea, or Beast of the Sky.", "Whenever you finish a Long Rest, you can summon a different primal beast"], {gain: primalCompanion}),

	// ------------------------------------------------------------------ Expert
	cls(EXPERT, 1, "bonus proficiencies", ["The sidekick gains proficiency in one saving throw of your choice: Dexterity, Intelligence, or Charisma.", "the sidekick gains proficiency in five skills of your choice, and it gains proficiency with light armor.", "it also gains proficiency with all simple weapons and with two tools of your choice."], {
		gain: (b, o) => {
			b.askSave(`${o.id}:save`, ["dex", "int", "cha"], o);
			b.askProf(`${o.id}:skill`, "skill", Object.keys(SKILLS), 5, o);
			b.trainArmor("light", o.src);
			if (armed(b)) { b.trainWeapon("simple", "Simple weapons", o.src); b.askProf(`${o.id}:tool`, "tool", b.toolList().map(i => i.name.toLowerCase()), 2, o); }
		},
	}),
	cls(EXPERT, 3, "expertise", ["Choose two of the sidekick's skill proficiencies.", "At 15th level, choose two more of the sidekick's skill proficiencies to gain this benefit."], {gain: (b, o) => b.askExpertise(o.id, Object.keys(SKILLS), 2, o)}),
	cls(EXPERT, 15, "expertise", ["Choose two of the sidekick's skill proficiencies."], {gain: (b, o) => b.askExpertise(o.id, Object.keys(SKILLS), 2, o)}),
	cls(EXPERT, 11, "inspiring help", ["the creature who receives the help also gains a 1d6 bonus to the d20 roll.", "At 20th level, the bonus increases to 2d6."], {finish: (b, o) => b.show(o, {label: "Bonus", num: steps(b, o, [[11, 1], [20, 2]]), unit: "d6"})}),
	cls(EXPERT, 20, "inspiring help improvement", ["the bonus dice granted by the sidekick's Inspiring Help increases to 2d6."], {quiet: true, by: "Inspiring Help shows it"}),
	cls(EXPERT, 14, "reliable talent", ["it can treat a d20 roll of 9 or lower as a 10."], {gain: (b, o) => { for (const s of Object.keys(SKILLS)) b.onFinish(() => { if (b.skills.has(s)) b.note(`skill:${s}`, "A roll of 9 or lower counts as 10", o.src); }); }}),
	cls(EXPERT, 18, "sharp mind", ["The sidekick gains proficiency in one of the following saving throws of your choice: Intelligence, Wisdom, or Charisma."], {gain: (b, o) => b.askSave(`${o.id}:save`, ["int", "wis", "cha"], o)}),
	...improve(EXPERT, [4, 8, 10, 12, 16, 19], "At 4th level and again at 8th, 10th, 12th, 16th, and 19th level, the sidekick increases one ability score of your choice by 2, or the sidekick increases two ability scores of your choice by 1."),

	// ------------------------------------------------------------------ Spellcaster
	cls(CASTER, 1, "bonus proficiencies", ["The sidekick gains proficiency in one saving throw of your choice: Wisdom, Intelligence, or Charisma.", "the sidekick gains proficiency in two skills of your choice from the following list: Arcana, History, Insight, Investigation, Medicine, Performance, Persuasion, and Religion.", "The sidekick gains proficiency with light armor", "it also gains proficiency with all simple weapons."], {
		gain: (b, o) => {
			b.askSave(`${o.id}:save`, ["wis", "int", "cha"], o);
			b.askProf(`${o.id}:skill`, "skill", ["arcana", "history", "insight", "investigation", "medicine", "performance", "persuasion", "religion"], 2, o);
			b.trainArmor("light", o.src);
			if (armed(b)) b.trainWeapon("simple", "Simple weapons", o.src);
		},
	}),
	cls(CASTER, 1, "spellcasting", ["Choose the Spellcaster's role: Mage, Healer, or Prodigy.", "This choice determines the spell list and spellcasting ability used by the sidekick, as shown on the Spellcasting table.", "The sidekick knows two cantrips and one 1st-level spell of your choice from its spell list.", "you can choose one of the spells it knows from this class and replace it with another spell from its spell list."], {
		gain: (b, o) => {
			const r = ROLES[pickOne(b, o, "role", "Spellcaster: role", "What kind of spellcaster is your sidekick?", Object.entries(ROLES).map(([id, x]) => ({id, label: cap(id), note: `${x.lists}, cast with ${ABILITY_NAME[x.ability]}`}))) ?? ""];
			if (r) b.sideCasts = {ability: r.ability, lists: parseSpellFilter(r.filter)};
		},
		swaps: Object.fromEntries(["cantrips", "spells"].map(k => [k, {count: 1, when: "level" as const, quote: "when the sidekick gains a level in this class, you can choose one of the spells it knows from this class and replace it with another spell from its spell list."}])),
	}),
	cls(CASTER, 6, "potent cantrips", ["The sidekick can add its spellcasting ability modifier to the damage it deals with any cantrip."], {finish: (b, o) => { if (b.sideCasts) b.show(o, plus("Added to cantrip damage", b.modPart(b.sideCasts.ability))); }}),
	cls(CASTER, 14, "empowered spells", ["Choose one school of magic.", "the sidekick can add its spellcasting ability modifier to the spell's damage roll or healing roll, if any."], {
		gain: (b, o) => { const s = pickOne(b, o, "school", "Empowered Spells", "Choose the school of magic whose spells grow stronger.", Object.entries(SCHOOLS).map(([id, label]) => ({id, label}))); if (s) b.onFinish(() => b.sideCasts && b.show(o, plus(`Added to ${SCHOOLS[s]} spells`, b.modPart(b.sideCasts.ability)))); },
	}),
	...improve(CASTER, [4, 8, 12, 16, 18], "At 4th level and again at 8th, 12th, 16th, and 18th level, the sidekick increases one ability score of your choice by 2, or the sidekick increases two ability scores of your choice by 1."),

	// ------------------------------------------------------------------ Warrior
	cls(WARRIOR, 1, "bonus proficiencies", ["The sidekick gains proficiency in one saving throw of your choice: Strength, Dexterity, or Constitution.", "the sidekick gains proficiency in two skills of your choice from the following list: Acrobatics, Animal Handling, Athletics, Intimidation, Nature, Perception, and Survival.", "The sidekick gains proficiency with all armor", "it gains proficiency with shields and all simple and martial weapons."], {
		gain: (b, o) => {
			b.askSave(`${o.id}:save`, ["str", "dex", "con"], o);
			b.askProf(`${o.id}:skill`, "skill", ["acrobatics", "animal handling", "athletics", "intimidation", "nature", "perception", "survival"], 2, o);
			for (const k of ["light", "medium", "heavy"]) b.trainArmor(k, o.src);
			if (armed(b)) { b.trainArmor("shield", o.src); b.trainWeapon("simple", "Simple weapons", o.src); b.trainWeapon("martial", "Martial weapons", o.src); }
		},
	}),
	cls(WARRIOR, 1, "martial role", ["Each warrior focuses on offense or defense in their training.", "Choose one of the following options:", "The sidekick gains a +2 bonus to all attack rolls."], {
		gain: (b, o) => {
			const r = pickOne(b, o, "role", "Warrior: Martial Role", "Does your sidekick focus on offense or defense?", [{id: "attacker", label: "Attacker", note: "+2 to all attack rolls"}, {id: "defender", label: "Defender", note: "Protects others with its reaction"}]);
			if (r === "attacker") { b.flag("sidekick attacker", o.src); hooks(b).hit.push(() => ({label: "Attacker", value: 2, src: o.src})); }
			if (r) b.show(o, {label: cap(r), num: num(r === "attacker" ? 2 : 1, r === "attacker" ? "Added to attack rolls" : "Reaction each round"), plus: r === "attacker"});
		},
	}),
	cls(WARRIOR, 2, "second wind", ["The sidekick can use a bonus action on its turn to regain hit points equal to 1d10 + its level in this class.", "The sidekick can use this feature twice between rests starting at 20th level."], {uses: (b, o) => [{max: steps(b, o, [[2, 1], [20, 2]]), back: SHORT}], finish: (b, o) => b.show(o, plus("Heals 1d10", levelPart(b, o)))}),
	cls(WARRIOR, 20, "second wind improvement", ["The sidekick can use its Second Wind feature twice between rests."], {quiet: true, by: "Second Wind counts it"}),
	cls(WARRIOR, 3, "improved critical", ["The sidekick's attack rolls score a critical hit on a roll of 19 or 20 on the d20."], {gain: (b, o) => { b.critOn = num(19, "Improved Critical", o.src); }}),
	cls(WARRIOR, 6, "extra attack", ["The sidekick can attack twice, instead of once, whenever it takes the Attack action on its turn.", "The number of attacks increases to three when the sidekick reaches 15th level."], {gain: extra}),
	cls(WARRIOR, 15, "extra attack improvement", ["The number of attacks increases to three when the sidekick reaches 15th level."], {quiet: true, by: "Extra Attack counts it"}),
	cls(WARRIOR, 7, "battle readiness", ["The sidekick has advantage on initiative rolls."], {gain: (b, o) => adv(b, o, ["initiative"])}),
	cls(WARRIOR, 10, "improved defense", ["The sidekick's Armor Class increases by 1."], {gain: (b, o) => { b.acBonus.push({value: 1, src: o.src, when: () => true}); }}),
	cls(WARRIOR, 11, "indomitable", ["The sidekick can reroll a saving throw that it fails, but it must use the new roll.", "The sidekick can use this feature twice between long rests starting at 18th level."], {uses: (b, o) => [{max: steps(b, o, [[11, 1], [18, 2]]), back: LONG}]}),
	cls(WARRIOR, 18, "indomitable improvement", ["The sidekick can use this feature twice between long rests starting at 18th level."], {quiet: true, by: "Indomitable counts it"}),
	...improve(WARRIOR, [4, 8, 12, 14, 16, 19], "At 4th level and again at 8th, 12th, 14th, 16th, and 19th level, the sidekick increases one ability score of your choice by 2, or the sidekick increases two ability scores of your choice by 1."),
];
