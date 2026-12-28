// What the second reading of every hand-written rule found. Every number is worked out from the text by hand.
import {beforeAll, describe, expect, it} from "vitest";
import {derive, newCharacter} from "../engine/index.ts";
import {getDb} from "../tools/read-node.ts";
import type {Db} from "../engine/loader/load.ts";

let db: Db;
beforeAll(async () => { db = await getDb(); });
const hero = (levels: string[], more: any = {}): any => derive({
	...newCharacter("2024", "t", "Test"), levels: levels.map(cls => ({cls})), species: "human|xphb",
	abilities: {method: "array", scores: {str: 15, dex: 14, con: 14, int: 13, wis: 16, cha: 14}}, table: {mixed: true}, ...more,
} as any, db);
const n = (cls: string, k: number): string[] => Array(k).fill(cls);
const ask = (s: any, end: string): any => s.choices.find((c: any) => c.id.endsWith(end));

describe("the second reading", () => {
	it("Indomitable Might helps saving throws only since 2024", () => {
		const on = (cls: string) => hero(n(cls, 18)).notes.filter((x: any) => /lowest your total/.test(x.text)).map((x: any) => x.on);
		expect(on("barbarian|phb")).toEqual(["skill:athletics"]);
		expect(on("barbarian|xphb")).toEqual(["save:str", "skill:athletics"]);
	});
	it("the 2014 Nature's Ward keeps a druid from being poisoned", () => {
		const at = (l: number) => hero(n("druid|phb", l), {picks: {"druid|phb:subclass": ["land|druid|phb|phb"]}});
		const off = (s: any) => s.defenses.filter((x: any) => x.kind === "condition").map((x: any) => x.type);
		expect(off(at(9))).toEqual([]);
		expect(off(at(10))).toEqual(expect.arrayContaining(["Poisoned", "Disease", "Charmed", "Frightened"]));
	});
	it("half the Proficiency Bonus counts once for Initiative, and never beside the whole", () => {
		const champion = {picks: {"fighter|phb:subclass": ["champion|fighter|phb|phb"]}};
		// Dexterity 14 is +2. Level 9 has a bonus of +4, half of it is 2; at level 5 it is +3, half of it is 1, or 2 rounded up
		expect(hero(n("bard|phb", 5)).initiative.value).toBe(3);
		expect(hero([...n("fighter|phb", 6), ...n("bard|phb", 3)], champion).initiative.value).toBe(4);
		expect(hero([...n("fighter|phb", 7), ...n("bard|phb", 2)], champion).initiative.value).toBe(4);
		expect(hero(n("bard|phb", 5), {extras: ["feat:alert|xphb"]}).initiative.value).toBe(5);
	});
	it("Knightly Envoy and Zhentarim Tactics may be chosen anew after a Long Rest", () => {
		const s = hero(n("fighter|xphb", 3), {picks: {"fighter|xphb:subclass": ["banneret|fighter|xphb|frhof"]}, extras: ["feat:zhentarim tactics|frhof"]});
		expect([ask(s, "knightly envoy:language").swap.when, ask(s, ":merc").swap.when]).toEqual(["rest", "rest"]);
	});
	it("lineages that know a cantrip have it without being asked, and may exchange it after a Long Rest", () => {
		for (const [species, has, other] of [["khoravar|efa", "friends|xphb", "guidance|xphb"], ["elf; lorwyn lineage|lfl", "thorn whip|xphb", "druidcraft|xphb"], ["elf; high elf lineage|wow", "prestidigitation|xphb", "light|xphb"], ["elf; blood elf lineage|wow", "prestidigitation|xphb", "light|xphb"], ["elf; high elf lineage|xphb", "prestidigitation|xphb", "light|xphb"]]) {
			const know = (picks: any = {}) => hero(["fighter|xphb"], {species, picks}).spells.map((x: any) => x.uid), q = ask(hero(["fighter|xphb"], {species}), "sp:spell");
			expect([species, know(), q.optional, q.swap.when, know({"sp:spell": [other]})]).toEqual([species, [has], true, "rest", [other]]);
		}
		// What comes later still comes: "3rd level: Detect Magic"
		expect(hero(n("fighter|xphb", 3), {species: "elf; blood elf lineage|wow"}).spells.map((x: any) => x.uid)).toContain("detect magic|xphb");
	});
	it("counts how often a Simic hybrid can spit acid, and only once it can", () => {
		// Constitution 14 is +2, so twice until a Long Rest
		const at = (l: number) => { const base = {species: "simic hybrid|ggr"}, picks = Object.fromEntries(hero(n("fighter|phb", 5), base).choices.filter((c: any) => /:(first|second)$/.test(c.id)).map((c: any) => [c.id, [c.id.endsWith("first") ? "manta glide" : "acid spit"]])); return hero(n("fighter|phb", l), {...base, picks}).resources.filter((x: any) => x.name === "Acid Spit").map((x: any) => [x.max.value, x.back]); };
		expect([at(4), at(5)]).toEqual([[], [[2, "Long Rest"]]]);
	});
	it("a circle of the Moon gets nothing taken away by low Wisdom", () => {
		const s = hero(n("druid|xphb", 6), {picks: {"druid|xphb:subclass": ["moon|druid|xphb|xphb"]}, abilities: {method: "array", scores: {str: 10, dex: 10, con: 10, int: 10, wis: 8, cha: 10}}});
		expect(s.notes.filter((x: any) => /Wild Shape form/.test(x.text))).toEqual([]);
	});
});
