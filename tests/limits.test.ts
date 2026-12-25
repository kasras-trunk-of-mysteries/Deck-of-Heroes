// How often a feature works, and which spells cost no slot: read from the text, in every way the books say it.
import {beforeAll, describe, expect, it} from "vitest";
import {editionOf, newCharacter, type Character, type Sheet} from "../engine/index.ts";
import type {Db} from "../engine/loader/load.ts";
import {getDb} from "../tools/read-node.ts";
import {fill} from "./helpers.ts";

let db: Db;
beforeAll(async () => { db = await getDb(); });
const hero = (cls: string, n: number, more: Partial<Character> = {}): Sheet => {
	const ed = editionOf(db, cls.split("|")[1]);
	return fill({...newCharacter(ed, "t", "2026"), levels: Array.from({length: n}, () => ({cls})), abilities: {method: "dice", scores: {str: 14, dex: 14, con: 14, int: 14, wis: 14, cha: 14}}, table: {mixed: true}, species: "human|xphb", background: "soldier|xphb", ...more} as Character, db, 3).sheet;
};
const sub = (cls: string, n: number, s: string) => hero(cls, n, {picks: {[`${cls}:subclass`]: [s]}});
const uses = (s: Sheet, name: string) => s.resources.filter(r => r.name === name).map(r => `${r.max.value} per ${r.back}`);
const free = (s: Sheet, uid: string, from: string) => s.spells.filter(x => x.uid === uid && x.from.label === from).map(x => (x.free ? `${x.free.max.value} per ${x.free.back}${x.free.slot ? ", with a Warlock slot" : ""}` : x.use ?? "slots only"));

describe("limited uses", () => {
	it("reads limits however the books word them", () => {
		expect(uses(sub("rogue|phb", 17, "swashbuckler|rogue|phb|xge"), "Master Duelist")).toEqual(["1 per Short or Long Rest"]);
		expect(uses(sub("sorcerer|phb", 1, "divine soul|sorcerer|phb|xge"), "Favored by the Gods")).toEqual(["1 per Short or Long Rest"]);
		expect(uses(sub("paladin|phb", 15, "ancients|paladin|phb|phb"), "Undying Sentinel")).toEqual(["1 per Long Rest"]);
		expect(uses(sub("warlock|phb", 14, "genie|warlock|phb|tce"), "Limited Wish")).toEqual(["1 per 1d4 Long Rests"]);
		expect(uses(sub("barbarian|phb", 10, "ancestral guardian|barbarian|phb|xge"), "Consult the Spirits")).toEqual(["1 per Short or Long Rest"]);
		expect(uses(hero("cleric|xphb", 10), "Divine Intervention")).toEqual(["1 per Long Rest"]);
		expect(uses(hero("artificer|tce", 11), "Stored spell")).toEqual(["4 per Long Rest"]);
	});
	it("counts the giants' strikes, whichever giant it is", () => {
		for (const g of ["cloud", "fire", "frost", "hill", "stone", "storm"]) expect(uses(hero("fighter|phb", 5, {extras: [`feat:strike of the giants; ${g}|bgg`]}), `Strike of the Giants (${g[0].toUpperCase()}${g.slice(1)})`)).toEqual(["3 per Long Rest"]);
	});
	it("does not take a limit per target for a limit of the feature", () => {
		expect(uses(sub("wizard|phb", 6, "enchantment|wizard|phb|phb"), "Hypnotic Gaze")).toEqual([]);
	});
});

describe("spells without a slot", () => {
	it("gives spells that only the text names, at their levels", () => {
		const primal = (n: number) => hero("ranger|phb", n).spells.filter(x => x.from.label === "Primal Awareness").map(x => x.ent.name);
		expect(primal(9)).toEqual(["Speak with Animals", "Beast Sense", "Speak with Plants"]);
		expect(free(sub("artificer|tce", 15, "alchemist|artificer|tce|tce"), "heal|phb", "Chemical Mastery")).toEqual(["1 per Long Rest"]);
		const warding = (n: number) => hero("fighter|phb", n, {species: "dwarf (mark of warding)|erlw"}).spells.filter(x => x.free && /Wards|Warding/.test(x.from.label)).map(x => x.ent.name).sort();
		expect(warding(2)).toEqual(["Alarm", "Mage Armor"]);
		expect(warding(3)).toEqual(["Alarm", "Arcane Lock", "Mage Armor"]);
	});
	it("tells a free casting from one that still costs a slot", () => {
		const s = hero("warlock|phb", 7, {extras: ["optionalfeature:bewitching whispers|phb"]});
		expect(free(s, "compulsion|phb", "Bewitching Whispers")).toEqual(["1 per Long Rest, with a Warlock slot"]);
	});
});

it("a hero of the 2014 rules can master 2024 weapons at a mixed table, also with the older copy of the weapon", () => {
	const s = hero("fighter|phb", 4, {extras: ["feat:weapon master|xphb"], picks: {"dm:feat:weapon master|xphb:mastery": ["longsword|xphb"]}, gear: [{uid: "longsword|phb", qty: 1, on: true}]} as any);
	expect(s.masteries).toEqual(["longsword|xphb"]);
	expect(s.attacks.find(a => a.uid === "longsword|phb")?.mastery).toMatchObject({name: "Sap", known: true});
});
