// Choices made anew after a rest, features whose sentence was taken for a moment in play, and the ledger that let them through.
// Every number is worked out from the text by hand.
import {beforeAll, describe, expect, it} from "vitest";
import {derive, newCharacter} from "../engine/index.ts";
import {readKey} from "../engine/ledger/open.ts";
import {getDb} from "../tools/read-node.ts";
import type {Db} from "../engine/loader/load.ts";

let db: Db;
beforeAll(async () => { db = await getDb(); });
const hero = (cls: string, n: number, sub = "", picks: any = {}, more: any = {}): any => derive({
	...newCharacter(/xphb|efa/.test(cls) ? "2024" : "2014", "t", "Test"), levels: Array.from({length: n}, () => ({cls})), picks: {...(sub ? {[`${cls}:subclass`]: [sub]} : {}), ...picks},
	abilities: {method: "array", scores: {str: 15, dex: 14, con: 14, int: 15, wis: 16, cha: 14}}, table: {mixed: true}, ...more,
} as any, db);
const speeds = (s: any): any => Object.fromEntries(s.speeds.map((x: any) => [x.name, x.num.value]));
const senses = (s: any): any => Object.fromEntries(s.senses.map((x: any) => [x.name, x.num.value]));
const ask = (s: any, end: string): any => s.choices.find((c: any) => c.id.endsWith(end));
const shown = (s: any, name: string): any => Object.fromEntries(s.features.find((f: any) => f.name === name).numbers.map((n: any) => [n.label, n.num.value]));
const kin = (species: string, n = 1, picks: any = {}, cls = "fighter|phb"): any => hero(cls, n, "", picks, {species});

describe("features taken for a moment in play", () => {
	it("gives the Ascendant Dragon monk Blindsight at 17", () => {
		expect(senses(hero("monk|phb", 16, "ascendant dragon|monk|phb|ftd"))).toEqual({});
		expect(senses(hero("monk|phb", 17, "ascendant dragon|monk|phb|ftd"))).toEqual({Blindsight: 10});
	});
	it("gives the 2024 Abjurer the bonus to Dispel Magic at 10 and Spell Resistance at 14", () => {
		const at = (n: number) => hero("wizard|xphb", n, "abjurer|wizard|xphb|xphb");
		// Proficiency Bonus +4 at level 10
		expect(shown(at(10), "Spell Breaker")).toEqual({"Added to the ability check of Dispel Magic": 4});
		expect(at(13).resist).toEqual([]);
		expect(at(14).resist.map((r: any) => r.type)).toEqual(["All damage from spells"]);
		expect(at(14).notes.filter((n: any) => n.on === "saves").map((n: any) => n.text)).toContain("Advantage against spells");
	});
});

describe("choices made anew after a rest", () => {
	it("gives the 2024 Wild Heart one animal's gift, not all three", () => {
		const sub = "wild heart|barbarian|xphb|xphb", id = ask(hero("barbarian|xphb", 6, sub), ":aspect").id;
		expect(ask(hero("barbarian|xphb", 5, sub), ":aspect")).toBeUndefined();
		const s = (pick?: string, species?: string) => hero("barbarian|xphb", 6, sub, pick ? {[id]: [pick]} : {}, {species: species ?? "human|xphb"});
		expect([speeds(s()), senses(s())]).toEqual([{}, {}]);
		// Speed 30, and Fast Movement adds 10 from level 5
		expect([speeds(s("panther")), senses(s("panther"))]).toEqual([{Climb: 40}, {}]);
		expect(speeds(s("salmon"))).toEqual({Swim: 40});
		expect(senses(s("owl"))).toEqual({Darkvision: 60});
		expect(senses(s("owl", "elf (zendikar; mul daya nation)|psz"))).toEqual({Darkvision: 180});
	});
	it("lets the Path of the Beast adapt at 6", () => {
		const sub = "beast|barbarian|phb|tce", id = ask(hero("barbarian|phb", 6, sub), ":adapt").id;
		expect(ask(hero("barbarian|phb", 5, sub), ":adapt")).toBeUndefined();
		expect(speeds(hero("barbarian|phb", 6, sub, {[id]: ["swim"]}, {species: "human|phb"}))).toEqual({Swim: 40});
		expect(hero("barbarian|phb", 6, sub, {[id]: ["jump"]}).notes.some((n: any) => n.on === "skill:athletics")).toBe(true);
	});
	it("lets the elves and gith of the later books learn weapons and tools in their trance", () => {
		for (const [u, n] of [["sea elf|mpmm", 2], ["shadar-kai|mpmm", 2], ["eladrin|mpmm", 2], ["astral elf|aag", 1]] as const) expect([u, ask(kin(u), "sp:trance").count]).toEqual([u, n]);
		expect(ask(kin("astral elf|aag"), "sp:trance:skill").count).toBe(1);
		const s = kin("sea elf|mpmm", 1, {"sp:trance": ["net|phb", "herbalism kit"]}, "wizard|phb");
		expect(s.weapons.map((w: any) => w.name)).toContain("Net");
		expect(s.tools.map((t: any) => t.name)).toContain("Herbalism Kit");
		// A githyanki could only choose tools before. Saved picks still count
		const g = kin("githyanki|mpmm", 1, {"sp:tool": ["herbalism kit"]}, "wizard|phb");
		expect([g.tools.map((t: any) => t.name), g.choices.filter((c: any) => /^sp:(tool|skill)$/.test(c.id)).length]).toEqual([["Herbalism Kit"], 2]);
		expect(kin("githyanki|mpmm", 1, {"sp:tool": ["longsword|phb"]}, "wizard|phb").weapons.map((w: any) => w.name)).toContain("Longsword");
	});
	it("asks for the season of an eladrin, and what summer burns", () => {
		// The newer book says Proficiency Bonus (+3 at 5), the older one the Charisma modifier (14 is +2)
		expect(shown(kin("eladrin|mpmm", 5, {"sp:season": ["summer"]}), "Fey Step")["Fire damage in summer"]).toBe(3);
		expect(shown(kin("elf (eladrin)|mtf", 5, {"sp:season": ["summer"]}), "Fey Step")["Fire damage in summer"]).toBe(2);
		expect(shown(kin("eladrin|mpmm", 2, {"sp:season": ["summer"]}), "Fey Step")["Fire damage in summer"]).toBeUndefined();
		expect(shown(kin("eladrin|mpmm", 5, {"sp:season": ["spring"]}), "Fey Step")["Fire damage in summer"]).toBeUndefined();
	});
	it("asks the kalashtar for a skill and the khoravar for a skill or tool", () => {
		const trained = (s: any) => s.skills.filter((k: any) => k.trained).map((k: any) => k.name);
		expect(trained(kin("kalashtar|efa", 1, {"sp:dreams": ["arcana"]}, "fighter|xphb"))).toContain("Arcana");
		expect(trained(kin("khoravar|efa", 1, {"sp:versatility": ["skill:arcana"]}, "fighter|xphb"))).toContain("Arcana");
		expect(kin("khoravar|efa", 1, {"sp:versatility": ["tool:herbalism kit"]}, "fighter|xphb").tools.map((t: any) => t.name)).toEqual(["Herbalism Kit"]);
	});
	it("counts how often a shifter with a chosen lineage can shift", () => {
		const s = kin("shifter|mpmm", 5, {"sp:lineage": ["shifter; longtooth|mpmm"]});
		expect(shown(s, "Shifting (Longtooth)")).toMatchObject({"Temporary Hit Points when you shift": 6, Uses: 3});
	});
	it("asks Planar Wanderer for its damage, Zhentarim Tactics for its skill and the Nomad for two of anything", () => {
		const wander = "feat:planar wanderer|sato", id = ask(hero("fighter|xphb", 4, "", {}, {extras: [wander]}), ":adapted").id;
		expect(hero("fighter|xphb", 4, "", {[id]: ["cold"]}, {extras: [wander]}).resist.map((r: any) => r.type)).toEqual(["Cold"]);
		expect(ask(hero("fighter|xphb", 4, "", {}, {extras: ["feat:zhentarim tactics|frhof"]}), ":merc").count).toBe(1);
		const nomad = "nomad|mystic|uathemysticclass|uathemysticclass", c = ask(hero("mystic|uathemysticclass", 1, nomad), ":breadth");
		const s = hero("mystic|uathemysticclass", 1, nomad, {[c.id]: ["skill:arcana", "language:Dwarvish"]});
		expect([c.count, s.languages.some((l: any) => l.name === "Dwarvish"), s.skills.find((k: any) => k.name === "Arcana").trained?.label]).toEqual([2, true, "Breadth of Knowledge"]);
	});
});

it("knows a sentence that was read only in the entry where it was read", () => {
	const words = "You gain blindsight out to 10 feet.", a = db.need("feat", "alert|phb"), b = db.need("feat", "lucky|phb");
	expect(readKey(a, words)).not.toBe(readKey(b, words));
});
