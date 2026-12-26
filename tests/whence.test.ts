// Where a spell comes from: the feature that brings it, and the part of its table it stands in, such as a moon phase.
import {beforeAll, describe, expect, it} from "vitest";
import {derive, editionOf, newCharacter, whence, type Character, type Sheet} from "../engine/index.ts";
import type {Db} from "../engine/loader/load.ts";
import {getDb} from "../tools/read-node.ts";

let db: Db;
beforeAll(async () => { db = await getDb(); });
const hero = (cls: string, n: number, sub: string, picks: Character["picks"] = {}): Sheet => derive({...newCharacter(editionOf(db, cls.split("|")[1]), "t", "2026"), levels: Array.from({length: n}, () => ({cls})), abilities: {method: "dice", scores: {str: 14, dex: 14, con: 14, int: 14, wis: 14, cha: 14}}, picks: {[`${cls}:subclass`]: [sub], ...picks}}, db);
const from = (s: Sheet, name: string): string[] => s.spells.filter(x => x.ent.name === name).map(whence);

describe("Lunar Sorcery", () => {
	// The table "Lunar Spells" of the feature Lunar Embodiment, copied by hand
	const TABLE: [number, string, string, string][] = [
		[1, "Shield", "Ray of Sickness", "Color Spray"],
		[3, "Lesser Restoration", "Blindness/Deafness", "Alter Self"],
		[5, "Dispel Magic", "Vampiric Touch", "Phantom Steed"],
		[7, "Death Ward", "Confusion", "Hallucinatory Terrain"],
		[9, "Rary's Telepathic Bond", "Hold Monster", "Mislead"]
	];
	it("names the moon phase of every spell, from the level that gives it", () => {
		for (let n = 1; n <= 10; n++) {
			const s = hero("sorcerer|phb", n, "lunar|sorcerer|phb|dsotdq");
			for (const [level, ...row] of TABLE) row.forEach((name, i) => expect(from(s, name), `${name} at level ${n}`).toEqual(n < level ? [] : [`Lunar Sorcery, Lunar Embodiment: ${["Full Moon", "New Moon", "Crescent Moon"][i]}`]));
		}
	});
	it("names no phase where the text names none", () => {
		// "you also learn the Sacred Flame spell, which doesn't count against the number of sorcerer cantrips you know" stands in Moon Fire
		expect(from(hero("sorcerer|phb", 1, "lunar|sorcerer|phb|dsotdq"), "Sacred Flame")).toEqual(["Lunar Sorcery, Moon Fire"]);
	});
});

describe("other tables", () => {
	it("say which land a druid took", () => {
		// "Coast": 3rd mirror image, misty step; 5th water breathing, water walk. "Swamp": 5th water walk, stinking cloud
		const id = "druid|phb:land|druid|phb|phb:spells", coast = hero("druid|phb", 5, "land|druid|phb|phb", {[id]: ["coast"]}), swamp = hero("druid|phb", 5, "land|druid|phb|phb", {[id]: ["swamp"]});
		for (const n of ["Mirror Image", "Misty Step", "Water Breathing", "Water Walk"]) expect(from(coast, n), n).toEqual(["Circle of the Land, Circle Spells: Coast"]);
		for (const n of ["Water Walk", "Stinking Cloud"]) expect(from(swamp, n), n).toEqual(["Circle of the Land, Circle Spells: Swamp"]);
	});
	it("say which side a Divine Soul stands on", () => {
		// "Good" cure wounds, "Law" bless
		for (const [side, name, said] of [["good", "Cure Wounds", "Good"], ["law", "Bless", "Law"]]) expect(from(hero("sorcerer|phb", 1, "divine soul|sorcerer|phb|xge", {"sorcerer|phb:divine soul|sorcerer|phb|xge:spells": [side]}), name)).toEqual([`Divine Soul, Divine Magic: ${said}`]);
	});
	it("say what a warlock's genie added, and leave out what every warlock may learn", () => {
		// "Dao Spells", 1st: sanctuary. Hex stands in the class's own list
		const s = hero("warlock|phb", 5, "genie|warlock|phb|tce", {"warlock|phb:genie|warlock|phb|tce:spells": ["dao"], "warlock|phb:spells": ["sanctuary|phb", "hex|phb"]});
		expect(from(s, "Sanctuary")).toEqual(["Warlock, The Genie: Dao"]);
		expect(from(s, "Hex")).toEqual(["Warlock"]);
	});
	it("don't say the same words twice", () => {
		// "Life Domain Spells", 1st: bless, cure wounds
		expect(from(hero("cleric|phb", 1, "life|cleric|phb|phb"), "Bless").join()).not.toMatch(/Life Domain.*Life Domain/);
		expect(from(hero("cleric|phb", 1, "life|cleric|phb|phb"), "Bless")).toHaveLength(1);
	});
});

it("every spell a subclass gives says which feature brings it", () => {
	const silent: string[] = []; let all = 0;
	for (const s of db.all("subclass")) {
		const cls = `${s.className}|${s.classSource}`.toLowerCase();
		if (!s.additionalSpells || !db.get("class", cls)?.hd) continue;
		const sheet = hero(cls, 20, s._uid);
		for (const p of sheet.spells) {
			if (p.from.kind !== "subclass" && p.from.kind !== "class" || p.caster && !p.through) continue;
			all++;
			if (!p.via && !p.through && p.from.label === db.get(p.from.kind, p.from.uid!)?.name) silent.push(`${s._uid}: ${p.ent.name} "${whence(p)}"`);
		}
	}
	expect(all).toBeGreaterThan(1000);
	expect([...new Set(silent)]).toEqual([]);
});
