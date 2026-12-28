// Classes and features that work like nothing else: the Mystic's psionics, the Artificer's plans, the Death Knight's death coil, hunter pets.
import {ABILITY_NAME, num, sum, type Ability, type Option} from "../model.ts";
import type {Build, Owner, Rule} from "../derive/build.ts";
import {plain} from "../text.ts";
import {strengthen} from "./pets.ts";
import {askSkillOrTool, cls, column, least1, level, levelPart, plus, sub} from "./kit.ts";

const LONG = "Long Rest", SHORT = "Short or Long Rest";
const M = "mystic|uathemysticclass";
const count = (b: Build, o: Owner, label: string): number => { const c = b.db.need("class", o.cls!); const at = b.finalLevel(o.cls!); const g = c.classTableGroups.find((x: any) => x.colLabels.some((l: string) => plain(l) === label)); return Number(plain(String(g.rows[at - 1][g.colLabels.findIndex((l: string) => plain(l) === label)]))); };

/** Talents and disciplines learned, with the discipline's own text as the card. */
function learnPsionics (b: Build, o: Owner, id: string, type: "T" | "D", n: number, title: string, order?: string, swap?: string): void {
	b.defer(27, () => {
		const options: Option[] = b.db.all("psionic").filter(p => p.type === type && (!order || p.order === order)).map(p => ({id: p._uid, label: p.name, kind: "psionic" as const, uid: p._uid, note: p.order, blocked: b.psionics.has(p._uid) ? "You already know this" : undefined}))
			.sort((x, y) => (x.note ?? "").localeCompare(y.note ?? "") || x.label.localeCompare(y.label));
		for (const uid of b.pick({id, kind: "option", title, ask: `Choose ${n} ${type === "T" ? (n === 1 ? "talent" : "talents") : (n === 1 ? "discipline" : "disciplines")}.`, count: n, options, owner: o, swap: swap ? {count: 1, when: "level", quote: swap} : undefined})) {
			const p = b.db.need("psionic", uid);
			b.psionics.add(uid);
			const entries = [...p.entries, ...(p.focus ? [{type: "entries", name: "Psychic Focus", entries: [p.focus]}] : []), ...(p.modes ?? []).map((m: any) => ({type: "entries", name: `${m.name}${m.cost ? ` (${m.cost.min === m.cost.max ? m.cost.min : `${m.cost.min}–${m.cost.max}`} psi)` : ""}${m.concentration ? `; concentration, ${m.concentration.duration} ${m.concentration.unit}.` : ""}`, entries: [...(m.entries ?? []), ...(m.submodes ?? []).map((s: any) => ({type: "entries", name: `${s.name}${s.cost ? ` (${s.cost.min} psi)` : ""}`, entries: s.entries}))]}))];
			b.feature({uid, kind: "psionic", name: p.name, ent: {...p, entries}, from: type === "T" ? "Psionic Talent" : `${p.order} Discipline`, level: b.now, entries, parent: title});
		}
	});
}

/** "Two proficiencies of your choice: two tools, two skills, or one of each", and languages in their place. */
const BREADTH = "When you finish a long rest, you gain two proficiencies of your choice: two tools, two skills, or one of each.";
const breadth = (b: Build, o: Owner): void => askSkillOrTool(b, o, "breadth", "Breadth of Knowledge", "Choose two skills, tools or languages. You can choose anew after every long rest.", 2, {swap: BREADTH, languages: true});

const PLAN_TABLE = /Artificer Level (\d+)\+/;
/** Magic Item Plans (2024 Artificer): the tables name single items and whole groups such as "Uncommon Wondrous Item that isn't cursed". */
function plans (b: Build, o: Owner): void {
	const l = b.finalLevel(o.cls!), n = count(b, o, "Plans Known");
	const out = new Map<string, Option>();
	const add = (i: any, from: number, group?: string) => { if (i && !out.has(i._uid)) out.set(i._uid, {id: i._uid, label: i.name, kind: "item", uid: i._uid, note: `Level ${from}+${group ? `, ${group}` : ""}${i.reqAttune ? ", needs Attunement" : ""}`, blocked: from > l ? `From Artificer level ${from}` : undefined}); };
	JSON.stringify(o.ent.entries, (_k, v) => {
		const from = v?.type === "table" ? Number(PLAN_TABLE.exec(v.caption ?? "")?.[1]) : 0;
		if (!from) return v;
		for (const [cell] of v.rows) {
			const item = /^\{@item ([^|}]+)\|([^|}]+)/.exec(cell);
			if (item) { add(b.db.get("item", `${item[1]}|${item[2]}`), from); continue; }
			const rarity = /rarity=(\w+)/.exec(cell)?.[1], wondrous = /type=wondrous item/.test(cell);
			if (rarity) for (const i of b.db.all("item")) if (i.rarity === rarity && !i._isBase && !i.curse && b.allowed(i) && (wondrous ? i.wondrous : !/^(P|SC)(\||$)/.test(i.type ?? ""))) add(i, from, `any ${rarity}${wondrous ? " wondrous" : ""} item`);
		}
		return v;
	});
	const swap = {count: 1, when: "level" as const, quote: "Whenever you gain an Artificer level, you can replace one of the plans you know with a new plan for which you qualify."};
	// "You learn an additional plan [...] and it must be in the Armor category."
	const armor = [...out.values()].filter(x => /^(?:LA|MA|HA|S)(?:\||$)/.test(b.db.need("item", x.id).type ?? "")).sort((x, y) => x.label.localeCompare(y.label));
	b.defer(46, () => { if (b.features.some(f => f.uid.startsWith("improved armorer|artificer|efa|"))) b.pick({id: `${o.id}:armor plan`, kind: "option", title: "Improved Armorer: Armor plan", ask: "Choose one more plan. It must be a kind of armor or a shield.", count: 1, options: armor.map(x => ({...x, blocked: x.blocked ?? (b.char.picks[`${o.id}:plans`]?.includes(x.id) ? "You already know this plan" : undefined)})), owner: o, swap}); });
	b.pick({id: `${o.id}:plans`, kind: "option", title: "Magic item plans", ask: `Choose ${n} plans you know. You make the items themselves after a Long Rest.`, count: n, options: [...out.values()].sort((x, y) => x.label.localeCompare(y.label)), owner: o, swap});
}

export const ODD: Rule[] = [
	cls("artificer|efa", 2, "replicate magic item", ["When you gain this feature, choose four plans to learn from the Magic Item Plans (Artificer Level 2+) table", "Whenever you gain an Artificer level, you can replace one of the plans you know with a new plan for which you qualify.", "You learn another plan of your choice when you reach certain Artificer levels, as shown in the Plans Known column of the Artificer Features table.", "you choose it from any Magic Item Plans table for which you qualify; your qualification is based on your Artificer level.", "When you reach certain Artificer levels specified in the Magic Items column of the Artificer Features table, the number of magic items you can create at the end of a Long Rest increases.", "Each item you create must be based on a different plan you know.", "Each item is based on one of the plans you know for this feature."], {
		gain: plans, finish: (b, o) => {
			b.show(o, {label: "Magic items at once", num: column(b, o, "Magic Items")});
			const more = b.features.find(f => f.uid.startsWith("improved armorer|artificer|efa|"));
			if (more) b.show(o, {label: "And one more, which must be armor", num: num(1, "Improved Armorer")});
		},
	}),
	cls("artificer|tce", 2, "infuse item", ["the maximum number of objects appears in the Infused Items column of the Artificer table."], {finish: (b, o) => b.show(o, {label: "Infused items at once", num: column(b, o, "Infused Items")})}),
	cls("artificer|tce", 1, "magical tinkering", ["The maximum number of objects you can affect with this feature at one time is equal to your Intelligence modifier (minimum of one object)."], {finish: (b, o) => b.show(o, {label: "Objects at once", num: least1(b, "int")})}),
	cls("death knight|wow", 1, "death coil", ["You have a pool of d8s to fuel this ability.", "The number of dice in the pool equals one plus your Charisma modifier (minimum of one die).", "The maximum number of dice you can expend at once equals your Charisma modifier (minimum of one die).", "Your pool regains all expended dice when you finish a Long Rest.", "Your creature type becomes Undead."], {
		gain: b => { b.creatureNow = "Undead"; }, uses: b => [{max: num(Math.max(1, 1 + b.mod("cha")), "1 plus Charisma modifier"), back: LONG, die: "d8"}], finish: (b, o) => b.show(o, {label: "Most dice at once", num: least1(b, "cha")}),
	}),
	cls("ranger|xphb", 6, "pet specialization", ["you gain one of the following benefits, depending on the beast's pet family and its specialization"], {choose: {}}, "wow"),
	{kind: "classFeature", uid: "pet specialization|ranger|xphb|6|wow#tenacity", quotes: ["Your Hit Point maximum increases by 6.", "Whenever you gain a Ranger level, your Hit Point maximum increases by an additional 1 Hit Point.", "Your primal beast's Hit Point maximum also increases by your Ranger level."], gain: (b, o) => strengthen(b, o, {who: c => c.id === "primal", hp: level(b, o)}), finish: (b, o) => { b.hp.push({label: "Tenacity: 1 × Ranger level", value: level(b, o), src: o.src}); }},
	{kind: "classFeature", uid: "pet specialization|ranger|xphb|6|wow#cunning", quotes: ["Your Speed and all of your primal beast's speeds increase by 10 feet."], gain: (b, o) => { b.moreSpeed(10, o.src); strengthen(b, o, {who: c => c.id === "primal", speed: 10}); }},

	sub(M, "nomad|uathemysticclass", 1, "breadth of knowledge", [BREADTH, "You can replace one or both of these selections with languages."], {gain: breadth}),
	cls(M, 1, "psionics", ["At 1st level, you know one psionic talent of your choice.", "At 1st level, you know one psionic discipline of your choice.", "In addition, whenever you gain a level in this class, you can replace one discipline you know with a different one of your choice.", "The Talents Known column of the Mystic table shows the total number of talents you know at each level; when that number goes up for you, choose a new talent.", "The Disciplines Known column of the Mystic table shows the total number of disciplines you know at each level; when that number goes up for you, choose a new discipline.", "The number shown for your level is your psi point maximum.", "Your psi point total returns to its maximum when you finish a long rest.", "Intelligence is your psionic ability for your psionic disciplines."], {
		gain: (b, o) => {
			learnPsionics(b, o, `${o.cls}:talents`, "T", count(b, o, "Talents Known"), "Psionic Talents");
			learnPsionics(b, o, `${o.cls}:disciplines`, "D", count(b, o, "Disciplines Known"), "Psionic Disciplines", undefined, "In addition, whenever you gain a level in this class, you can replace one discipline you know with a different one of your choice.");
		},
		uses: (b, o) => [{name: "Psi Points", max: column(b, o, "Psi Points"), back: LONG}],
		finish: (b, o) => { b.show(o, {label: "Save DC", num: b.dc("int")}); b.show(o, plus("Attack", b.modPart("int"), {label: "Proficiency Bonus", value: b.pb})); b.show(o, {label: "Psi Limit", num: column(b, o, "Psi Limit")}); },
	}),
	...["avatar", "awakened", "immortal", "nomad", "wu jen"].map(s => sub(M, `${s}|uathemysticclass`, 1, "bonus disciplines", ["you learn two additional psionic disciplines of your choice."], {
		gain: (b, o) => learnPsionics(b, o, `${o.id}:bonus`, "D", 2, "Bonus Disciplines", s === "wu jen" ? "Wu Jen" : s[0].toUpperCase() + s.slice(1)),
	})),
	sub(M, "immortal|uathemysticclass", 1, "immortal durability", ["your hit point maximum increases by 1 per mystic level.", "while you aren't wearing armor or wielding a shield, your base AC equals 10 + your Dexterity modifier + your Constitution modifier."], {
		gain: (b, o) => b.addArmorFormula(o, 10, ["dex", "con"], true), finish: (b, o) => { b.hp.push({label: "Immortal Durability: 1 × Mystic level", value: level(b, o), src: o.src}); },
	}),
	sub(M, "immortal|uathemysticclass", 3, "psionic resilience", ["you gain temporary hit points equal to your Intelligence modifier (minimum of 0) if you have at least 1 hit point."], {finish: (b, o) => b.show(o, {label: "Temporary Hit Points", num: num(Math.max(0, b.mod("int")), "Intelligence modifier")})}),
	sub(M, "wu jen|uathemysticclass", 6, "arcane dabbler", ["you learn three wizard spells of your choice and always have them prepared.", "The spells must be of 1st through 3rd level.", "Whenever you gain a level in this class, you can replace one of the chosen wizard spells with a different wizard spell of 1st through 3rd level."], {
		gain: (b, o) => b.askSpells(`${o.id}:spells`, [{levels: [1, 2, 3], classes: ["wizard"]}], 3, false, o, uid => b.addSpell({uid, how: "always", ability: "int", from: o.src}), {swap: {count: 1, when: "level", quote: "Whenever you gain a level in this class, you can replace one of the chosen wizard spells with a different wizard spell of 1st through 3rd level."}}),
	}),
	cls(M, 4, "strength of mind", ["you can replace your proficiency in Wisdom saving throws whenever you finish a short or long rest.", "You gain proficiency in saves using that ability, instead of Wisdom."], {
		gain: (b, o) => b.defer(24, () => {
			const quote = "Starting at 4th level, you can replace your proficiency in Wisdom saving throws whenever you finish a short or long rest.";
			const got = b.pick({id: `${o.id}:save`, kind: "save", title: "Strength of Mind", ask: "Keep Wisdom, or move that saving throw proficiency to another ability until your next rest.", count: 1, owner: o, fallback: ["wis"], optional: true, swap: {count: 1, when: "rest", quote}, options: (["wis", "str", "dex", "con", "cha"] as Ability[]).map(a => ({id: a, label: ABILITY_NAME[a]}))})[0] as Ability | undefined;
			if (got && got !== "wis") { b.saves.delete("wis"); b.saves.set(got, o.src); }
		}),
	}),
	cls(M, 8, "potent psionics (1d8)", ["you add your Intelligence modifier to any damage roll you make for a psionic talent."], {finish: (b, o) => b.show(o, plus("Added to talent damage", b.modPart("int")))}),
	cls(M, 11, "psionic mastery (1/day)", ["you gain 9 special psi points that you can spend only on disciplines that require an action or a bonus action to use.", "At 15th level, the pool of psi points you gain from this feature increases to 11.", "You have one use of this feature, and you regain any expended use of it with a long rest.", "You gain one additional use of this feature at 13th, 15th, and 17th level."], {
		uses: (b, o) => { const l = level(b, o); return [{name: "Psionic Mastery", max: num(l >= 17 ? 4 : l >= 15 ? 3 : l >= 13 ? 2 : 1, `Mystic level ${l}`, o.src), back: LONG}]; },
		finish: (b, o) => b.show(o, {label: "Special psi points", num: num(level(b, o) >= 15 ? 11 : 9, `Mystic level ${level(b, o)}`)}),
	}),
	...([[13, "2/day", "twice"], [15, "3/day", "three times"], [17, "4/day", "four times"]] as const).map(([l, n, w]) => cls(M, l, `psionic mastery (${n})`, [`you can use your Psionic Mastery ${w} per day.`], {quiet: true, by: "Psionic Mastery counts it"})),
	cls(M, 20, "psionic body", ["You gain resistance to bludgeoning, piercing, and slashing damage.", "You are immune to disease, poison damage, and the poisoned condition."], {gain: (b, o) => { for (const t of ["Bludgeoning", "Piercing", "Slashing"]) b.addResist(t, o.src); b.addDefense("immune", "Poison", o.src); b.addDefense("condition", "Poisoned", o.src); b.addDefense("condition", "Disease", o.src); }}),
];
export {SHORT, levelPart, sum};
