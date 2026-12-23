// 2024 Fighter and its four Player's Handbook subclasses.
import {num, sum, type Num} from "../../model.ts";
import type {Build, Owner, Rule} from "../../derive/build.ts";
import {askFeat, recommendedIn, tableValue} from "../../derive/classes.ts";

const F = "fighter|xphb";
const cls = (name: string, level: number, quotes: string[], r: Omit<Rule, "kind" | "uid" | "quotes"> = {}): Rule => ({kind: "classFeature", uid: `${name}|${F}|${level}|xphb`, quotes, ...r});
const sub = (who: string, name: string, level: number, quotes: string[], r: Omit<Rule, "kind" | "uid" | "quotes"> = {}): Rule => ({kind: "subclassFeature", uid: `${name}|${F}|${who}|xphb|${level}|xphb`, quotes, ...r});
const lvl = (b: Build): number => b.classLevels.get(F) || 0;
const byLevel = (b: Build, steps: [number, number][], o: Owner): Num => {
	const [at, n] = steps.filter(([l]) => l <= lvl(b)).at(-1)!;
	return num(n, `Fighter level ${at}${at < lvl(b) ? " and up" : ""}`, o.src);
};

const ANY_FEAT = "You gain the Ability Score Improvement feat or another feat of your choice for which you qualify.";
const improvement = (level: number): Rule => cls("ability score improvement", level, [ANY_FEAT], {
	quiet: true,
	gain: (b, o) => askFeat(b, o, {title: `Level ${b.now}: a feat`, ask: "Take Ability Score Improvement, or any other feat you qualify for.", wanted: () => true}),
});

const attacks = (name: string, level: number, total: number, quote: string): Rule => cls(name, level, [quote], {
	gain: (b, o) => { if (total > b.attackCount.value) b.attackCount = num(total, o.src.label, o.src); },
});

export const FIGHTER_2024: Rule[] = [
	{
		kind: "class", uid: F, quotes: [],
		swaps: {
			"Fighting Style": {count: 1, when: "level", quote: "Whenever you gain a Fighter level, you can replace the feat you chose with a different Fighting Style feat."},
			"Weapon Mastery": {count: 1, when: "rest", quote: "Whenever you finish a Long Rest, you can practice weapon drills and change one of those weapon choices."},
		},
	},
	cls("fighting style", 1, ["You have honed your martial prowess and gain a Fighting Style feat of your choice."], {quiet: true}),
	cls("fighter subclass", 3, ["You gain a Fighter subclass of your choice."], {quiet: true}),
	cls("second wind", 1, ["You can use this feature twice.", "As a Bonus Action, you can use it to regain Hit Points equal to 1d10 plus your Fighter level.", "When you reach certain Fighter levels, you gain more uses of this feature, as shown in the Second Wind column of the Fighter Features table.", "You regain one expended use when you finish a Short Rest, and you regain all expended uses when you finish a Long Rest."], {
		uses: (b, o) => {
			const n = Number(tableValue(b.db.need("class", F).classTableGroups, /^Second Wind$/, lvl(b)));
			return [{max: num(n, `Fighter ${lvl(b)}, Second Wind column`, o.src), back: "Long Rest, one on a Short Rest"}];
		},
		finish: (b, o) => { b.show(o, {label: "Heals 1d10", num: num(lvl(b), "Fighter level"), plus: true}); },
	}),
	cls("action surge", 2, ["Once you use this feature, you can't do so again until you finish a Short or Long Rest.", "Starting at level 17, you can use it twice before a rest but only once on a turn."], {
		uses: (b, o) => [{max: byLevel(b, [[2, 1], [17, 2]], o), back: "Short or Long Rest"}],
	}),
	...[4, 6, 8, 12, 14, 16].map(improvement),
	attacks("extra attack", 5, 2, "You can attack twice instead of once whenever you take the Attack action on your turn."),
	attacks("two extra attacks", 11, 3, "You can attack three times instead of once whenever you take the Attack action on your turn."),
	attacks("three extra attacks", 20, 4, "You can attack four times instead of once whenever you take the Attack action on your turn."),
	cls("indomitable", 9, ["If you fail a saving throw, you can reroll it with a bonus equal to your Fighter level.", "You must use the new roll, and you can't use this feature again until you finish a Long Rest.", "You can use this feature twice before a Long Rest starting at level 13 and three times before a Long Rest starting at level 17."], {
		uses: (b, o) => [{max: byLevel(b, [[9, 1], [13, 2], [17, 3]], o), back: "Long Rest"}],
		finish: (b, o) => { b.show(o, {label: "Reroll bonus", num: num(lvl(b), "Fighter level"), plus: true}); },
	}),
	cls("epic boon", 19, ["You gain an Epic Boon feat or another feat of your choice for which you qualify."], {
		quiet: true,
		gain: (b, o) => askFeat(b, o, {title: "Epic Boon", ask: "Take an Epic Boon, or any other feat you qualify for.", wanted: () => true, recommended: [...recommendedIn(o.ent.entries)]}),
	}),

	// Battle Master
	{
		kind: "subclass", uid: `battle master|${F}|xphb`, quotes: [],
		swaps: {Maneuvers: {count: 1, when: "level", quote: "Each time you learn new maneuvers, you can also replace one maneuver you know with a different one."}},
	},
	sub("battle master", "maneuver options", 3, ["The maneuvers are presented here in alphabetical order."], {quiet: true}),
	sub("battle master", "combat superiority", 3, [
		"You learn maneuvers that are fueled by special dice called Superiority Dice.", "You learn three maneuvers of your choice from the \"Maneuver Options\" section later in this subclass's description.",
		"You learn two additional maneuvers of your choice when you reach Fighter levels 7, 10, and 15.", "If a maneuver requires a saving throw, the DC equals 8 plus your Strength or Dexterity modifier (your choice) and Proficiency Bonus.",
		"You have four Superiority Dice, which are d8s.", "You regain all expended Superiority Dice when you finish a Short or Long Rest.",
		"You gain an additional Superiority Die when you reach Fighter levels 7 (five dice total) and 15 (six dice total).",
	], {
		uses: (b, o) => [{name: "Superiority Dice", max: byLevel(b, [[3, 4], [7, 5], [15, 6]], o), back: "Short or Long Rest", die: lvl(b) >= 18 ? "d12" : lvl(b) >= 10 ? "d10" : "d8"}],
	}),
	sub("battle master", "improved combat superiority", 10, ["Your Superiority Die becomes a d10."], {by: "Combat Superiority sets the die"}),
	sub("battle master", "ultimate combat superiority", 18, ["Your Superiority Die becomes a d12."], {by: "Combat Superiority sets the die"}),
	sub("battle master", "student of war", 3, ["You gain proficiency with one type of Artisan's Tools of your choice, and you gain proficiency in one skill of your choice from the skills available to Fighters at level 1."], {
		gain: (b, o) => {
			b.askProf(`${o.id}:tool`, "tool", b.toolList("AT").map(i => i.name.toLowerCase()), 1, o);
			b.askProf(`${o.id}:skill`, "skill", b.db.need("class", F).startingProficiencies.skills[0].choose.from, 1, o);
		},
	}),

	// Champion
	sub("champion", "improved critical", 3, ["Your attack rolls with weapons and Unarmed Strikes can score a Critical Hit on a roll of 19 or 20 on the d20."], {
		gain: (b, o) => { b.critOn = num(19, "Improved Critical", o.src); },
	}),
	sub("champion", "superior critical", 15, ["Your attack rolls with weapons and Unarmed Strikes can now score a Critical Hit on a roll of 18–20 on the d20."], {
		gain: (b, o) => { b.critOn = num(18, "Superior Critical", o.src); },
	}),
	sub("champion", "remarkable athlete", 3, ["Thanks to your athleticism, you have Advantage on Initiative rolls and Strength (Athletics) checks."], {
		gain: (b, o) => { b.note("initiative", "Advantage", o.src); b.note("skill:athletics", "Advantage", o.src); },
	}),
	sub("champion", "additional fighting style", 7, ["You gain another Fighting Style feat of your choice."], {quiet: true}),
	sub("champion", "survivor", 18, ["You have Advantage on Death Saving Throws.", "At the start of each of your turns, you regain Hit Points equal to 5 plus your Constitution modifier if you are Bloodied and have at least 1 Hit Point."], {
		gain: (b, o) => { b.note("death", "Advantage on Death Saving Throws", o.src); },
		finish: (b, o) => { b.show(o, {label: "Heals each turn", num: sum([{label: "Base", value: 5}, b.modPart("con")])}); },
	}),

	// Eldritch Knight
	{
		kind: "subclass", uid: `eldritch knight|${F}|xphb`, quotes: [],
		swaps: {
			cantrips: {count: 1, when: "level", quote: "Whenever you gain a Fighter level, you can replace one of these cantrips with another cantrip of your choice from the Wizard spell list."},
			spells: {count: 1, when: "level", quote: "Whenever you gain a Fighter level, you can replace one spell on your list with another Wizard spell for which you have spell slots."},
		},
	},
	sub("eldritch knight", "spellcasting", 3, [
		"You know two cantrips of your choice from the Wizard spell list", "To start, choose three level 1 spells from the Wizard spell list.", "You regain all expended slots when you finish a Long Rest.",
		"Whenever that number increases, choose additional spells from the Wizard spell list until the number of spells on your list matches the number on the table.",
		"The chosen spells must be of a level for which you have spell slots.", "Intelligence is your spellcasting ability for your Wizard spells.", "When you reach Fighter level 10, you learn another Wizard cantrip of your choice."], {by: "The spell choices follow the subclass's own table and the Wizard list"}),

	// Psi Warrior
	{kind: "subclass", uid: `psi warrior|${F}|xphb`, quotes: [], replaces: ["additionalSpells"]},
	sub("psi warrior", "psionic power", 3, ["The Psi Warrior Energy Dice table shows the die size and number of these dice you have when you reach certain Fighter levels.", "You regain one of your expended Psionic Energy Dice when you finish a Short Rest, and you regain all of them when you finish a Long Rest."], {
		uses: (b, o) => {
			const groups = b.db.need("subclass", `psi warrior|${F}|xphb`).subclassTableGroups;
			const die = String(tableValue(groups, /^Die Size$/, lvl(b))).replace(/^\{@dice (\w+)\}$/, "$1").toLowerCase();
			return [{name: "Psionic Energy Dice", max: num(tableValue(groups, /^Number$/, lvl(b)), `Fighter ${lvl(b)}, Psi Warrior Energy Dice table`, o.src), back: "Long Rest, one on a Short Rest", die}];
		},
	}),
	sub("psi warrior", "protective field", 3, ["reduce the damage taken by the number rolled plus your Intelligence modifier (minimum reduction of 1)"], {
		finish: (b, o) => { b.show(o, {label: "Added to the die", num: sum([b.modPart("int")]), plus: true}); },
	}),
	sub("psi warrior", "psionic strike", 3, ["dealing Force damage to the target equal to the number rolled plus your Intelligence modifier."], {
		finish: (b, o) => { b.show(o, {label: "Added to the die", num: sum([b.modPart("int")]), plus: true}); },
	}),
	sub("psi warrior", "guarded mind", 10, ["You have Resistance to Psychic damage."], {
		gain: (b, o) => { b.addResist("Psychic", o.src); },
	}),
	sub("psi warrior", "bulwark of force", 15, ["up to a number of creatures equal to your Intelligence modifier (minimum of one creature)."], {
		finish: (b, o) => { b.show(o, {label: "Creatures shielded", num: b.mod("int") < 1 ? num(1, "At least one") : sum([b.modPart("int")])}); },
	}),
	sub("psi warrior", "telekinetic master", 18, ["You always have the Telekinesis spell prepared.", "With this feature, you can cast it without a spell slot or components, and your spellcasting ability for it is Intelligence.", "Once you cast the spell with this feature, you can't do so in this way again until you finish a Long Rest unless you expend a Psionic Energy Die (no action required) to restore your use of it."], {
		gain: (b, o) => { b.addSpell({uid: "telekinesis|xphb", how: "always", ability: "int", from: o.src, free: {max: num(1, "Uses", o.src), back: "Long Rest"}}); },
	}),
];
