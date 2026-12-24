// Taking levels in more than one class, in both editions.
import {ABILITY_NAME, type Ability} from "../model.ts";
import type {Build, Rule} from "../derive/build.ts";
import type {Ent} from "../loader/copy.ts";

/** What a class asks of anyone who takes it as one of several: "Charisma 13". Empty when met. `score` gives the finished ability score. */
export function multiclassNeeds (cls: Ent, score: (a: Ability) => number): string {
	const words = (r: Record<string, number>, join: string) => Object.entries(r).map(([a, n]) => `${ABILITY_NAME[a as Ability]} ${n}`).join(join);
	const all = (r: Record<string, number>) => Object.entries(r).every(([a, n]) => score(a as Ability) >= n);
	const old = cls.multiclassing?.requirements;
	if (old) {
		if (old.or) return old.or.every((r: Record<string, number>) => Object.entries(r).some(([a, n]) => score(a as Ability) >= n)) ? "" : old.or.map((r: Record<string, number>) => words(r, " or ")).join(" and ");
		return all(old) ? "" : words(old, " and ");
	}
	// "a score of at least 13 in the primary ability of the new class and your current classes"
	const ways: Record<string, number>[] = (cls.primaryAbility ?? []).map((p: any) => Object.fromEntries(Object.keys(p).map(a => [a, 13])));
	if (!ways.length || ways.some(all)) return "";
	return ways.map(w => words(w, " and ")).join(" or ");
}

const check = (b: Build): void => {
	for (const uid of b.classLevels.keys()) {
		const c = b.db.need("class", uid), need = multiclassNeeds(c, a => b.score(a));
		if (need && !b.char.dm?.allow?.includes(`class>${uid}`)) b.warnings.push({text: `Having more than one class asks for ${need} to be a ${c.name}.`});
	}
};

export const MULTICLASS: Rule[] = [
	{
		kind: "variantrule", uid: "customizing your origin|tce", by: "engine/derive/origin.ts, when the table uses it",
		quotes: [
			"take any ability score increase you gain in your race or subrace and apply it to an ability score of your choice. If you gain more than one increase, you can't apply those increases to the same ability score, and you can't increase a score above 20.",
			"you may replace each language in your Languages trait with a language from the following list: Abyssal, Celestial, Common, Deep Speech, Draconic, Dwarvish, Elvish, Giant, Gnomish, Goblin, Halfling, Infernal, Orc, Primordial, Sylvan, or Undercommon.",
			"You can replace each of those proficiencies with a different one of your choice, following the restrictions on the Proficiency Swaps table.",
		],
	},
	{
		kind: "variantrule", uid: "multiclassing-2024", book: "xphb",
		quotes: ["To qualify for a new class, you must have a score of at least 13 in the primary ability of the new class and your current classes.", "If you gain the Extra Attack feature from more than one class, the features don't stack.", "If you have multiple ways to calculate your Armor Class, you can benefit from only one at a time.", "When you gain your first level in a class other than your initial class, you gain only some of the new class's starting proficiencies"],
		finish: check,
	},
	{
		kind: "variantrule", uid: "multiclassing-2014", book: "phb",
		quotes: ["you must meet the ability score prerequisites for both your current class and your new one", "If you gain the Extra Attack class feature from more than one class, the features don't add together.", "If you already have the Unarmored Defense feature, you can't gain it again from another class.", "getting the feature again doesn't give you an additional use of it."],
		finish: b => {
			check(b);
			const first = b.acFormulas.findIndex(f => f.label === "Unarmored Defense");
			b.acFormulas = b.acFormulas.filter((f, i) => f.label !== "Unarmored Defense" || i === first);
			const cd = b.resources.filter(r => r.name === "Channel Divinity");
			if (cd.length > 1) { const best = cd.reduce((x, y) => (y.max.value > x.max.value ? y : x)); b.resources = b.resources.filter(r => r.name !== "Channel Divinity" || r === best); }
		},
	},
];
