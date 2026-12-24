// The Dungeon Master's changes, and heroes with choices left for later.
import {beforeAll, describe, expect, it} from "vitest";
import {derive, missing, newCharacter, type Character, type Db} from "../engine/index.ts";
import {getDb} from "../tools/read-node.ts";
import {choice, fighter, twice} from "./helpers.ts";

let db: Db;
beforeAll(async () => { db = await getDb(); });
const num = (n: Record<string, number>) => ({dm: {num: n}});

describe("DM override", () => {
	it("moves everything that depends on the number", () => {
		const a = derive(fighter(1), db), b = derive(fighter(1, num({"score:str": 4})), db);
		expect(b.abilities.str.score.value).toBe(a.abilities.str.score.value + 4);
		expect(b.saves.find(s => s.ability === "str")!.num.value).toBe(a.saves.find(s => s.ability === "str")!.num.value + 2);
		expect(b.carry.value).toBe(a.carry.value + 4 * 15);
		const p = derive(fighter(1, num({pb: 1})), db);
		expect(p.pb.value).toBe(3);
		expect(p.saves.find(s => s.ability === "str")!.num.value).toBe(a.saves.find(s => s.ability === "str")!.num.value + 1);
	});
	it("shows as its own line, and the lines still add up", () => {
		const s = derive(fighter(5, num({ac: 2, hp: -3, speed: 10, initiative: 1, "skill:stealth": 5, "save:wis": 1, attune: 1, attacks: 1})), db);
		for (const n of [s.ac, s.hp, s.speed, s.initiative, s.skills.find(k => k.name === "Stealth")!.num, s.saves.find(k => k.ability === "wis")!.num, s.attunement.max, s.attacksPerAction]) {
			expect(n.parts.filter(p => p.dm)).toHaveLength(1);
			expect(n.parts.reduce((t, p) => t + p.value, 0)).toBe(n.value);
		}
		expect(s.attunement.max.value).toBe(4);
		expect(s.attacksPerAction.value).toBe(3);
	});
	it("changes how many picks a choice gives, and keeps the rules' own number", () => {
		const id = "fighter|xphb:skill";
		const c = choice(derive(fighter(1, num({[`count:${id}`]: 1})), db), id);
		expect([c.given, c.count]).toEqual([2, 3]);
	});
	it("keeps rare languages closed until the DM allows one", () => {
		// "With your DM's permission, you can instead choose a language from the Exotic Languages table or a secret language" (2014), and the Rare Languages table (2024)
		const ask = (extra: Partial<Character> = {}) => choice(derive(fighter(1, extra), db), "lang:start");
		const of = (n: string, c = ask()) => c.options.find(o => o.label === n)!;
		expect(of("Elvish").blocked).toBeUndefined();
		expect(of("Abyssal").blocked).toBe("A rare language, only with your DM's permission");
		expect(of("Common").blocked).toMatch(/already know/);
		expect(ask({picks: {"lang:start": ["Abyssal", "Elvish"]}}).lost).toHaveLength(1);
		const c = ask({dm: {allow: ["lang:start>Abyssal"]}, picks: {"lang:start": ["Abyssal", "Elvish"]}});
		expect(c.picked).toEqual(["Abyssal", "Elvish"]);
	});
	it("allows an option the rules forbid", () => {
		const id = "fighter|xphb:L4:ability score improvement";
		const before = choice(derive(fighter(4), db), id);
		const shut = before.options.find(o => o.blocked)!;
		const c = choice(derive(fighter(4, {dm: {allow: [`${id}>${shut.id}`]}, picks: {[id]: [shut.id]}}), db), id);
		expect(c.picked).toEqual([shut.id]);
		expect(c.lost).toEqual([]);
		expect(c.options.find(o => o.id === shut.id)!.allowed).toBe(shut.blocked);
	});
	it("a raised score doesn't use up what a feature may raise to 20", () => {
		const c = {...num({"score:str": 6})};
		const up = {"fighter|xphb:L4:ability score improvement": ["ability score improvement|xphb"], "fighter|xphb:L4:ability score improvement:ability": ["str", "str"]};
		const a = derive(fighter(4, {picks: up}), db), b = derive(fighter(4, {...c, picks: up}), db);
		expect(b.abilities.str.score.value).toBe(a.abilities.str.score.value + 6);
	});
	it("gives spell slots as numbers that can be changed", () => {
		const w: Character = {...newCharacter("2024", "w", ""), levels: Array(3).fill({cls: "wizard|xphb"}), abilities: {method: "array", scores: {str: 8, dex: 13, con: 14, int: 15, wis: 12, cha: 10}}, ...num({"slot:2": 1, "slot:3": 1})};
		const s = derive(w, db);
		expect(s.slots.filter(Boolean)).toEqual([4, 3, 1]);
		expect(s.slotNums.map(x => x.num.value)).toEqual([4, 3, 1]);
	});
});

describe("choices left for later", () => {
	for (const edition of ["2014", "2024"] as const) it(`${edition}: a hero without a single choice still has a sheet`, () => {
		const s = derive(newCharacter(edition, "x", ""), db);
		expect(s.level).toBe(0);
		expect(s.ac.value).toBe(10);
	});
	it("every class of both editions works with nothing picked, at level 1 and 20", () => {
		for (const c of db.all("class")) for (const n of [1, 20]) for (const edition of ["2014", "2024"] as const) {
			const s = derive({...newCharacter(edition, "x", ""), levels: Array(n).fill({cls: c._uid}), table: {mixed: true}}, db);
			expect(s.level).toBe(n);
			expect(missing(s)).toBeGreaterThanOrEqual(0);
			expect(twice(s), c._uid).toEqual([]);
		}
	});
});
