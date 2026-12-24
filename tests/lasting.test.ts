// Rules an earlier version of the ledger took for moments in play. Every number is worked out from the text by hand.
import {beforeAll, describe, expect, it} from "vitest";
import {derive, newCharacter} from "../engine/index.ts";
import {getDb} from "../tools/read-node.ts";
import type {Db} from "../engine/loader/load.ts";

let db: Db;
beforeAll(async () => { db = await getDb(); });
const levels = (cls: string, n: number) => Array.from({length: n}, () => ({cls}));
const scores = {str: 15, dex: 14, con: 14, int: 15, wis: 16, cha: 14};
const hero = (cls: string, n: number, sub = "", picks: any = {}, more: any = {}): any => derive({
	...newCharacter(/xphb|efa/.test(cls) ? "2024" : "2014", "t", "Test"), levels: levels(cls, n), picks: {...(sub ? {[`${cls}:subclass`]: [sub]} : {}), ...picks},
	abilities: {method: "array", scores}, table: {mixed: true}, ...more,
} as any, db);
const notes = (s: any, on: string): string[] => s.notes.filter((n: any) => n.on === on).map((n: any) => n.text);
const speed = (s: any, name: string): number | undefined => s.speeds.find((x: any) => x.name === name)?.num.value;

describe("lasting rules inside texts about play", () => {
	it("gives the 2024 Ranger Blindsight at 18, not before", () => {
		expect(hero("ranger|xphb", 17).senses).toEqual([]);
		expect(hero("ranger|xphb", 18).senses.map((x: any) => [x.name, x.num.value])).toEqual([["Blindsight", 30]]);
	});
	it("lets the Storm Sorcerer fly and shrug off storms", () => {
		const s = hero("sorcerer|phb", 18, "storm|sorcerer|phb|xge");
		expect(speed(s, "Fly")).toBe(60);
		expect(s.defenses.map((d: any) => d.type).sort()).toEqual(["Lightning", "Thunder"]);
	});
	it("adds the Scout's 10 feet to climbing too", () => {
		expect(speed(hero("rogue|phb", 8, "scout|rogue|phb|xge", {}, {species: "tabaxi|vgm"}), "Climb")).toBe(20);
		expect(speed(hero("rogue|phb", 9, "scout|rogue|phb|xge", {}, {species: "tabaxi|vgm"}), "Climb")).toBe(30);
	});
	it("writes the school's spells into the 2014 spellbook", () => {
		const book = (s: any) => s.spells.filter((x: any) => x.how === "book").map((x: any) => x.ent.name);
		expect(book(hero("wizard|phb", 6, "necromancy|wizard|phb|phb"))).toContain("Animate Dead");
		expect(book(hero("wizard|phb", 10, "transmutation|wizard|phb|phb"))).toContain("Polymorph");
	});
	it("lists the astral arms as their own attack", () => {
		// Monk 6: Wisdom 16 (+3) and Proficiency Bonus +3; Martial Arts d6; reach 5 + 5
		const a = hero("monk|phb", 6, "astral self|monk|phb|tce").attacks.find((x: any) => x.name === "Astral Arms");
		expect([a.hit.value, a.reach, a.damage[0].dice, a.damage[0].bonus.value, a.damage[0].type]).toEqual([6, 10, "1d6", 3, "Force"]);
	});
	it("gives the Armorer one more plan, and only for armor", () => {
		const plan = (s: any) => s.choices.find((c: any) => c.id.endsWith(":armor plan"));
		expect(plan(hero("artificer|efa", 8, "armorer|artificer|efa|efa"))).toBeUndefined();
		const c = plan(hero("artificer|efa", 9, "armorer|artificer|efa|efa"));
		expect(c.count).toBe(1);
		expect(c.options.every((o: any) => /^(?:LA|MA|HA|S)(?:\||$)/.test(db.need("item", o.id).type))).toBe(true);
	});
	it("counts the Taunka's hide", () => {
		const s = hero("fighter|xphb", 1, "", {}, {species: "tauren; taunka lineage|wow"});
		const t = s.ac.value ? s : hero("fighter|xphb", 1, "", {"sp:lineage": ["tauren; taunka lineage|wow"]}, {species: "tauren|wow"});
		expect(t.ac.value).toBe(13);
		expect(t.resist.map((r: any) => r.type)).toContain("Cold");
	});
	it("tells a dwarf what Stonecunning adds up to", () => {
		// Intelligence 15 (+2) and twice the Proficiency Bonus of +3 at level 5
		expect(notes(hero("fighter|phb", 5, "", {}, {species: "dwarf (hill)|phb"}), "skill:history")).toEqual(["+8 in all when it is about the origin of stonework"]);
	});
	it("shows the dragonmark's die beside its skills, and the bigger one later", () => {
		const one = hero("fighter|xphb", 4, "", {}, {extras: ["feat:mark of warding|efa"]});
		expect(notes(one, "skill:investigation")).toEqual(["You can roll 1d4 and add it"]);
		expect(notes(one, "checks")).toContain("You can roll 1d4 and add it to checks using Thieves' Tools");
		const two = hero("fighter|xphb", 4, "", {}, {extras: ["feat:mark of warding|efa", "feat:greater mark of warding|efa"]});
		expect(notes(two, "skill:investigation")).toEqual(["You can roll 1d6 and add it"]);
		expect(notes(hero("fighter|xphb", 4, "", {}, {extras: ["feat:arcane eloquence|au"]}), "skill:persuasion")).toEqual(["You can roll 1d4 and add it"]);
		expect(notes(hero("fighter|phb", 1, "", {"sp:skill": ["arcana"]}, {species: "vedalken|ggr"}), "skill:arcana")).toEqual(["Roll 1d4 and add it"]);
	});
	it("marks in both lists what the other one took", () => {
		const s = hero("rogue|phb", 1, "", {"sp:language": ["Dwarvish"], "bg:language": ["Elvish"]}, {species: "tabaxi|mpmm", background: "acolyte|phb"});
		const why = (id: string, o: string) => s.choices.find((c: any) => c.id === id).options.find((x: any) => x.id === o).blocked;
		expect(why("sp:language", "Elvish")).toBe("You already know this from Acolyte");
		expect(why("bg:language", "Dwarvish")).toBe("You already know this from Tabaxi");
		expect(s.choices.find((c: any) => c.id === "sp:language").picked).toEqual(["Dwarvish"]);
	});
	it("grapples by contest in 2014 and by saving throw in 2024", () => {
		const text = (c: string) => hero(c, 1).attacks.find((a: any) => a.id === "unarmed").notes[0].text;
		expect(text("fighter|phb")).toContain("Strength (Athletics) check against");
		// 8 + Strength 15 (+2) + Proficiency Bonus 2
		expect(text("fighter|xphb")).toContain("DC 12");
	});
	it("asks which spell a boon changes", () => {
		const picks = {"wizard|phb:book": ["shield|phb", "fireball|phb"], "wizard|phb:spells": ["shield|phb", "fireball|phb"]};
		const names = (r: string) => hero("wizard|phb", 9, "", picks, {extras: [`reward:${r}`]}).choices.find((c: any) => c.id.startsWith("dm:"))?.options.map((o: any) => o.label);
		expect(names("boon of quick casting|dmg")).toEqual(["Fireball"]);
		expect(names("boon of spell mastery|dmg")).toEqual(["Shield"]);
	});
});
