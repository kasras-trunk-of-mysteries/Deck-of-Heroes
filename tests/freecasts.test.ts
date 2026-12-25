// Castings without a spell slot: each counted the way its own text says, once and no more than once.
import {beforeAll, describe, expect, it} from "vitest";
import {castThis, comesBack, derive, editionOf, freeKey, longRest, newCharacter, newPlay, pools, shortRest, turnPhase, waysToCast, type Character, type Play, type Sheet} from "../engine/index.ts";
import type {Db} from "../engine/loader/load.ts";
import {getDb} from "../tools/read-node.ts";
import {fill} from "./helpers.ts";

let db: Db;
beforeAll(async () => { db = await getDb(); });
const hero = (cls: string, n: number, more: Partial<Character> = {}): Character => ({...newCharacter(editionOf(db, cls.split("|")[1]), "t", "2026"), levels: Array.from({length: n}, () => ({cls})), abilities: {method: "dice", scores: {str: 14, dex: 14, con: 14, int: 16, wis: 16, cha: 16}}, ...more});
const sub = (cls: string, n: number, s: string, more: Partial<Character> = {}): Sheet => derive(hero(cls, n, {picks: {[`${cls}:subclass`]: [s]}, ...more}), db);
/** Every way a spell can be cast besides a slot, in words: "1/Long Rest", "With X", "At will". */
const ways = (s: Sheet, name: string): string[] => s.spells.filter(x => x.ent.name === name && x.how !== "book").flatMap(x => [...(x.free ? [`${x.free.max.value}/${x.free.back}${x.free.slot ? ", Warlock slot" : ""}${x.free.phase ? `, ${x.free.phase}` : ""}`] : []), ...(x.pay ?? []).map(p => p.label), ...(x.use ? [x.use] : [])]);
const pool = (s: Sheet, name: string): string[] => s.resources.filter(r => r.name === name).map(r => `${r.max.value}/${r.back}`);
const spell = (s: Sheet, name: string) => s.spells.find(x => x.ent.name === name && (x.free || x.pay || x.use))!;

describe("free castings", () => {
	it("counts Hunter's Mark once, by the class table", () => {
		// 2024 Ranger table: Favored Enemy 2 at level 1, 3 at 5, 6 at 17. Demon hunters borrow the feature
		for (const [n, want] of [[1, 2], [5, 3], [17, 6]]) expect(ways(derive(hero("ranger|xphb", n), db), "Hunter's Mark")).toEqual([`${want}/Long Rest`]);
		expect(ways(sub("demon hunter|wow", 11, "demon hunter|demon hunter|wow|wow"), "Hunter's Mark")).toEqual(["4/Long Rest"]);
	});
	it("keeps one shared use for several spells, and a use each where the text says so", () => {
		const a = sub("barbarian|phb", 10, "ancestral guardian|barbarian|phb|xge");
		// "Once you cast either spell in this way, you can't use this feature again until you finish a short or long rest"
		expect([ways(a, "Augury"), ways(a, "Clairvoyance"), pool(a, "Consult the Spirits")]).toEqual([["With Consult the Spirits"], ["With Consult the Spirits"], ["1/Short or Long Rest"]]);
		let p: Play = newPlay("t", "2026");
		p = {...p, ...castThis(p, waysToCast(a, p, spell(a, "Augury"))[0])};
		expect(waysToCast(a, p, spell(a, "Clairvoyance"))[0]).toMatchObject({left: 0, not: "used up"});
		// Fey Touched: "Once you cast either of these spells in this way, you can't cast that spell in this way again until you finish a long rest"
		const f = fill(hero("wizard|phb", 4, {extras: ["feat:fey touched|tce"]}), db).sheet.spells.filter(y => y.from.uid === "fey touched|tce" && y.ent.level);
		expect(f.length).toBe(2);
		for (const x of f) expect([x.free?.max.value, x.free?.back, x.pay]).toEqual([1, "Long Rest", undefined]);
	});
	it("doesn't count one casting on the feature and on the spell", () => {
		for (const n of [11, 13, 15, 17]) expect(derive(hero("warlock|phb", n), db).resources.filter(r => /Arcanum/.test(r.name))).toEqual([]);
		const al = sub("artificer|efa", 15, "alchemist|artificer|efa|efa");
		// "a number of times equal to your Intelligence modifier (minimum of once)": 16 gives 3
		expect([ways(al, "Lesser Restoration"), ways(al, "Tasha's Bubbling Cauldron"), pool(al, "Restorative Reagents")]).toEqual([["3/Long Rest"], ["1/Long Rest"], []]);
		const fey = sub("warlock|xphb", 14, "archfey|warlock|xphb|xphb");
		expect(pool(fey, "Steps of the Fey")).toEqual(["3/Long Rest"]);
		expect(ways(fey, "Misty Step").sort()).toEqual(["Right after an Enchantment or Illusion spell cast with an action and a slot", "With Steps of the Fey"]);
	});
	it("pays from the pool the text names", () => {
		const m = sub("monk|phb", 3, "shadow|monk|phb|phb"), x = spell(m, "Silence"), p = newPlay("t", "2026");
		expect(waysToCast(m, p, x)).toMatchObject([{label: "For 2 Ki Points", left: 3, max: 3}]);
		const next = {...p, ...castThis(p, waysToCast(m, p, x)[0])};
		expect(waysToCast(m, next, x)).toMatchObject([{left: 1, not: "not enough left"}]);
		const d = sub("demon hunter|wow", 13, "demon hunter|demon hunter|wow|wow", {picks: {"demon hunter|wow:subclass": ["demon hunter|demon hunter|wow|wow"], "demon hunter|wow:demon hunter|demon hunter|wow|wow:spells": ["havoc"]}});
		// "Wisdom modifier plus one soul fragment" from level 13: 3 + 1
		expect([pool(d, "Soul Fragments"), ways(d, "Jump")]).toEqual([["4/Long Rest"], ["For 1 Soul Fragment"]]);
		const c = sub("cleric|xphb", 10, "war|cleric|xphb|xphb");
		expect(ways(c, "Spiritual Weapon").sort()).toEqual(["With Channel Divinity", "With Divine Intervention"]);
	});
	it("takes the Warlock's slot along where the text asks for one", () => {
		// "You can cast polymorph once using a warlock spell slot"
		const s = derive(hero("warlock|phb", 7, {picks: {"warlock|phb:L2:eldritch invocations": ["sculptor of flesh|phb"]}}), db), id = s.choices.find(c => /Invocation/.test(c.title) && c.options.some(o => o.id === "sculptor of flesh|phb"))!.id;
		const w = derive(hero("warlock|phb", 7, {picks: {[id]: ["sculptor of flesh|phb"]}}), db), x = spell(w, "Polymorph"), p = newPlay("t", "2026");
		expect(ways(w, "Polymorph")).toEqual(["1/Long Rest, Warlock slot"]);
		const slot = pools(w, p).find(y => y.id.startsWith("p"))!, one = waysToCast(w, p, x)[0];
		expect(one).toMatchObject({slot: slot.id, left: 1});
		const after = {...p, ...castThis(p, one)};
		expect([after.slots[slot.id], after.uses[freeKey(x)]]).toEqual([1, 1]);
		expect(waysToCast(w, {...p, slots: {[slot.id]: slot.max}}, x)[0].not).toBe("no Warlock spell slot left");
	});
	it("knows the difference between the rests", () => {
		expect([comesBack("Short Rest", "short"), comesBack("Short Rest", "long"), comesBack("Long Rest", "short"), comesBack("On a new day", "long")]).toEqual(["all", 0, 0, null]);
	});
});

describe("the moon of a Lunar sorcerer", () => {
	const L = "lunar|sorcerer|phb|dsotdq", at = (n: number) => sub("sorcerer|phb", n, L), names = ["Shield", "Ray of Sickness", "Color Spray"];
	it("has one free casting for the chosen phase before level 6", () => {
		const s = at(5), p = newPlay("t", "2026");
		expect(names.map(n => ways(s, n))).toEqual([["With your moon phase"], ["With your moon phase"], ["With your moon phase"]]);
		expect(waysToCast(s, p, spell(s, "Shield"))[0].not).toBe("choose your moon phase first");
		const full = turnPhase(s, p, s.phases[0].id, "full-moon").play;
		expect(names.map(n => waysToCast(s, full, spell(s, n))[0].not)).toEqual([undefined, "only in the New Moon", "only in the Crescent Moon"]);
		expect(s.phases[0].change).toBeUndefined();
	});
	it("has one for each phase from level 6, and pays a Sorcery Point to change", () => {
		const s = at(7), id = s.phases[0].id;
		expect(names.map(n => ways(s, n))).toEqual([["1/Long Rest, full-moon"], ["1/Long Rest, new-moon"], ["1/Long Rest, crescent-moon"]]);
		let p = turnPhase(s, newPlay("t", "2026"), id, "full-moon").play;
		const points = s.resources.find(r => r.name === "Sorcery Points")!.id;
		expect(p.uses[points] ?? 0).toBe(0);
		p = {...p, ...castThis(p, waysToCast(s, p, spell(s, "Shield"))[0])};
		expect(waysToCast(s, p, spell(s, "Shield"))[0].not).toBe("used up");
		p = turnPhase(s, p, id, "new-moon").play;
		expect([p.phase![id], p.uses[points], waysToCast(s, p, spell(s, "Ray of Sickness"))[0].not]).toEqual(["new-moon", 1, undefined]);
		// Without points it stays, unless the Dungeon Master allows it
		const dry = {...p, uses: {...p.uses, [points]: 7}};
		expect([turnPhase(s, dry, id, "full-moon").play.phase![id], turnPhase(s, dry, id, "full-moon", true).play.phase![id]]).toEqual(["new-moon", "full-moon"]);
		// The phase is chosen after a long rest, not after a short one
		expect([shortRest(s, p).play.phase, longRest(s, p, "2014")!.play.phase]).toEqual([{[id]: "new-moon"}, {}]);
		expect(waysToCast(s, longRest(s, p, "2014")!.play, spell(s, "Shield"))[0].left).toBe(1);
	});
	it("tells what each phase brings, from the book's own lists", () => {
		const g = (n: number) => at(n).phases[0].options.map(o => o.gives.join(" | "));
		expect(g(1)[0]).toBe("Shield once without a spell slot");
		expect(g(6).map(x => x.split("less on ")[1]?.toLowerCase())).toEqual([expect.stringMatching(/abjuration.*divination/), expect.stringMatching(/enchantment.*necromancy/), expect.stringMatching(/illusion.*transmutation/)]);
		expect([g(13)[0].split(" | ").length, g(14)[0].split(" | ").length, g(18)[0].split(" | ").length]).toEqual([2, 3, 4]);
	});
});

describe("every free casting in the books", () => {
	const all = (part: number) => db.all("subclass").filter(e => !e._mine && !e.isSidekick).filter((_, i) => i % 3 === part);
	for (const part of [0, 1, 2]) it(`counts nothing twice and leaves no spell without a way, part ${part + 1}`, () => {
		const bad: string[] = [];
		for (const e of all(part)) {
			const cls = `${e.className}|${e.classSource}`.toLowerCase();
			if (!db.get("class", cls)) continue;
			const s = derive({...hero(cls, 20, {picks: {[`${cls}:subclass`]: [e._uid]}}), edition: editionOf(db, db.need("class", cls).source), table: {mixed: true}} as Character, db), keys = s.spells.filter(x => x.free).map(freeKey);
			if (new Set(keys).size !== keys.length) bad.push(`${e._uid}: one count for two spells`);
			for (const x of s.spells) {
				if (x.cost) bad.push(`${e._uid}: ${x.uid} has a price nobody settled`);
				for (const q of x.pay ?? []) if (!s.resources.some(r => r.id === q.pool)) bad.push(`${e._uid}: ${x.uid} is paid from ${q.pool}, which the hero hasn't got`);
				if (x.how === "innate" && x.ent.level && !x.free && !x.pay && !x.use && !x.slots) bad.push(`${e._uid}: ${x.uid} can't be cast in any way`);
				if (x.free && x.from.uid && s.resources.some(r => r.from?.uid === x.from.uid && r.name === x.from.label && r.back === x.free!.back && r.max.value === x.free!.max.value && !s.spells.some(y => y.pay?.some(q => q.pool === r.id)))) bad.push(`${e._uid}: ${x.uid} is counted on ${x.from.label} as well`);
			}
		}
		expect(bad).toEqual([]);
	}, 60_000);
});
