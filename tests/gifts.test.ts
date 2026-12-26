// What a Dungeon Master can hand out must change the sheet the way its text says. Numbers worked out by hand from the book.
import {beforeAll, describe, expect, it} from "vitest";
import {derive, EXTRA_KINDS, extraName, extraOptions, newCharacter, type Character, type Db, type Sheet} from "../engine/index.ts";
import {getDb} from "../tools/read-node.ts";

let db: Db;
beforeAll(async () => { db = await getDb(); });
/** A plain level 9 human Fighter: Str 16, Dex 15, Con 14, Int 13, Wis 11, Cha 9 with the 2014 human's +1 to each. */
const base = (more: Partial<Character> = {}): Character => ({
	...newCharacter("2014", "t", "Test"), levels: Array.from({length: 9}, () => ({cls: "fighter|phb"})), species: "human|phb",
	abilities: {method: "array", scores: {str: 15, dex: 14, con: 13, int: 12, wis: 10, cha: 8}}, table: {mixed: true}, ...more,
} as Character);
const given = (key: string, more: Partial<Character> = {}): Sheet => derive(base({extras: [key], ...more}), db);
const plain = (): Sheet => derive(base(), db);
const score = (s: Sheet, a: "str" | "dex" | "con" | "int" | "wis" | "cha") => s.abilities[a].score.value;
const skill = (s: Sheet, n: string) => s.skills.find(k => k.name === n)!.num.value;

describe("blessings, charms and dark gifts", () => {
	it("raise a score past 20, up to 22", () => {
		expect(score(given("reward:blessing of health|dmg"), "con")).toBe(16);
		expect(score(given("reward:dark gift of zantras, the kingmaker|cos"), "cha")).toBe(13);
		expect(score(given("reward:kubazan|toa"), "str")).toBe(23);
		const c = given("reward:champion of the forge|mot").choices.find(x => x.title === "Champion of the Forge: ability scores")!;
		expect(c.options.map(o => o.id)).toEqual(["str", "int"]);
		expect(score(given("reward:champion of the forge|mot", {picks: {[c.id]: ["str"]}}), "str")).toBe(18);
	});
	it("give Hit Points, speed, senses and protection", () => {
		const hp = plain().hp.value;
		expect(given("reward:boon of fortitude|dmg").hp.value).toBe(hp + 40);
		expect(given("reward:dark gift of yog the invincible|cos").hp.value).toBe(hp + 30);
		expect(given("reward:boon of speed|dmg").speed.value).toBe(60);
		expect(given("reward:dark gift of tarakamedes, the grave wyrm|cos").speeds.map(x => [x.name, x.num.value])).toEqual([["Fly", 50]]);
		expect(given("reward:charm of khyber|efa").senses.map(x => [x.name, x.num.value])).toEqual([["Darkvision", 120]]);
		const p = given("reward:blessing of protection|dmg");
		expect(p.ac.value).toBe(plain().ac.value + 1);
		expect(p.saves.map(x => x.num.value)).toEqual(plain().saves.map(x => x.num.value + 1));
	});
	it("give proficiency, Expertise and languages", () => {
		expect(skill(given("reward:blessing of the beast companion|wow"), "Survival")).toBe(8);
		expect(given("reward:boon of skill proficiency|dmg").skills.every(k => k.trained)).toBe(true);
		expect(given("reward:charm of draenor|wow").languages.map(l => l.name)).toEqual(expect.arrayContaining(["Draenei", "Orcish"]));
		expect(skill(given("reward:boon of undetectability|dmg"), "Stealth")).toBe(12);
	});
	it("give an extra spell slot only to those who have one", () => {
		expect(given("reward:boon of high magic|dmg").slots.some(Boolean)).toBe(false);
		expect(given("reward:boon of high magic|dmg", {edition: "2024", levels: Array.from({length: 17}, () => ({cls: "wizard|xphb"})), species: undefined}).slots[8]).toBe(2);
	});
	it("cast the spells their text names, with the ability it names", () => {
		const bane = given("reward:erebos's devotee|mot").spells.find(s => s.ent.name === "Bane")!;
		expect([bane.ability, bane.free?.max.value]).toEqual(["wis", 1]);
		expect(given("reward:charm of lightning bolt|idrotf").spells[0].dc).toBe(15);
		const yuan = given("reward:yuan-ti pureblood transformation|toa");
		expect(yuan.spells.map(s => [s.ent.name, s.use ?? s.free?.back ?? ""])).toEqual(expect.arrayContaining([["Animal Friendship", "At will"], ["Suggestion", "Long Rest"]]));
		expect(yuan.casting.map(c => [c.ability, c.dc.value])).toEqual([["cha", 8 - 1 + 4]]);
	});
	it("every one of them can be given without trouble", () => {
		for (const k of ["reward", "charoption"] as const) for (const e of db.all(k)) {
			const s = given(`${k}:${e._uid}`);
			expect(s.features.some(f => f.uid === e._uid), e._uid).toBe(true);
			expect([s.hp, s.ac, s.speed, s.initiative, ...s.skills.map(x => x.num)].every(n => Number.isFinite(n.value)), e._uid).toBe(true);
		}
	});
});

describe("rules that stand beside something temporary", () => {
	const at = (edition: "2014" | "2024", cls: string, level: number, sub: string): Sheet => derive({
		...newCharacter(edition, "t", "Test"), levels: Array.from({length: level}, () => ({cls})), picks: {[`${cls}:subclass`]: [sub]},
		abilities: {method: "array", scores: {str: 15, dex: 14, con: 13, int: 8, wis: 16, cha: 10}}, table: {mixed: true},
	} as unknown as Character, db);
	it("are still applied", () => {
		// Dexterity +2, Wisdom +3
		expect(at("2014", "ranger|phb", 3, "gloom stalker|ranger|phb|xge").initiative.value).toBe(5);
		expect(at("2014", "cleric|phb", 1, "twilight|cleric|phb|tce").senses.map(x => [x.name, x.num.value])).toEqual([["Darkvision", 300]]);
		expect(at("2014", "rogue|phb", 13, "scout|rogue|phb|xge").notes.some(n => n.on === "initiative" && n.text === "Advantage")).toBe(true);
		expect(at("2024", "paladin|xphb", 7, "glory|paladin|xphb|xphb").speed.parts.map(p => p.value)).toContain(10);
	});
	it("a 2014 Paladin has Channel Divinity, and may take Harness Divine Power", () => {
		const s = at("2014", "paladin|phb", 7, "devotion|paladin|phb|phb");
		expect(s.resources.find(r => r.name === "Channel Divinity")?.max.value).toBe(1);
		const c = s.choices.find(x => x.id === "paladin|phb:variants")!;
		const id = c.options.find(o => /Harness Divine Power/.test(o.label))!.id;
		const h = derive({...newCharacter("2014", "t", "x"), levels: Array.from({length: 7}, () => ({cls: "paladin|phb"})), picks: {[c.id]: [id]}, table: {mixed: true}} as unknown as Character, db);
		expect(h.resources.find(r => /Harness/.test(r.name))?.max.value).toBe(2);
	});
	it("an optional feature takes the place of the one its text names, and only for the subclass it is meant for", () => {
		const with_ = (cls: string, n: number, take: string, sub?: string) => derive({...newCharacter("2024", "t", "x"), levels: Array.from({length: n}, () => ({cls})), picks: {[`${cls}:variants`]: [take], ...(sub ? {[`${cls}:subclass`]: [sub]} : {})}} as unknown as Character, db);
		const has = (s: Sheet, name: string) => s.features.some(f => f.name === name);
		// "This feature replaces the Barbarian's Primal Knowledge feature."
		const totems = with_("barbarian|xphb", 3, "totems|barbarian|xphb|3|wow");
		expect([has(totems, "Totems"), has(totems, "Primal Knowledge")]).toEqual([true, false]);
		// "This feature replaces the Roving feature for a Hunter with the Beast Master subclass."
		const pet = "pet specialization|ranger|xphb|6|wow";
		const master = with_("hunter|wow", 6, pet, "beast master|ranger|xphb|xphb"), other = with_("hunter|wow", 6, pet, "hunter|ranger|xphb|xphb");
		expect([has(master, "Pet Specialization"), has(master, "Roving")]).toEqual([true, false]);
		expect([has(other, "Pet Specialization"), has(other, "Roving")]).toEqual([false, true]);
		expect(other.choices.find(c => c.id === "hunter|wow:variants")?.lost).toHaveLength(1);
		expect(at("2024", "ranger|xphb", 6, "hunter|ranger|xphb|xphb").choices.some(c => c.id === "ranger|xphb:variants")).toBe(false);
	});
	it("a feature that comes back at a later level keeps both texts", () => {
		const s = at("2024", "barbarian|xphb", 17, "berserker|barbarian|xphb|xphb");
		const f = s.features.find(x => x.name === "Improved Brutal Strike")!;
		expect(JSON.stringify(f.entries)).toContain("At level 17");
	});
});

describe("what the DM hands out from the pack and the training ground", () => {
	const names = (kind: string, edition: "2014" | "2024" = "2014") => extraOptions(db, {...base(), edition, table: {mixed: false}}, kind);
	const wizard = (extras: string[], gear: string[]) => derive({...newCharacter("2014", "t", "x"), levels: Array.from({length: 5}, () => ({cls: "wizard|phb"})), species: "human|phb", abilities: {method: "dm", scores: {str: 9, dex: 15, con: 13, int: 15, wis: 11, cha: 7}}, extras, gear: gear.map(uid => ({uid, qty: 1}))} as Character, db);
	it("a single weapon: the attack counts the Proficiency Bonus", () => {
		// Strength 10 with the human's +1, so +0; Dexterity 16 (+3); Proficiency Bonus +3 at level 5
		const sword = (s: Sheet) => s.attacks.find(a => a.name === "Longsword")!;
		expect([sword(wizard([], ["longsword|phb"])).trained, sword(wizard([], ["longsword|phb"])).hit.value]).toEqual([false, 0]);
		const s = wizard(["weapon:longsword|phb"], ["longsword|phb", "+1 longsword|dmg", "battleaxe|phb"]);
		expect([sword(s).trained, sword(s).hit.value]).toEqual([true, 3]);
		expect(s.attacks.find(a => a.name === "+1 Longsword")!.hit.value).toBe(4);
		expect(s.attacks.find(a => a.name === "Battleaxe")!.trained).toBe(false);
		expect(s.weapons.map(w => w.name)).toContain("Longsword");
	});
	it("every weapon of the book once, and those of other books beside them", () => {
		const l = names("weapon").map(o => o.label);
		expect(l.slice(0, 4)).toEqual(["Simple weapons", "Martial weapons", "Firearms", "Improvised weapons"]);
		expect(l).toEqual(expect.arrayContaining(["Longsword", "Net", "Hoopak", "Double-Bladed Scimitar"]));
		expect(new Set(l).size).toBe(l.length);
		expect(names("weapon", "2024").find(o => o.label === "Longsword")!.uid).toBe("longsword|xphb");
	});
	it("tools, vehicles and armor", () => {
		const s = wizard(["tool:smith's tools|phb", "tool:vehicles (land)|phb", "armor:heavy"], []);
		expect(s.tools.map(t => t.name)).toEqual(expect.arrayContaining(["Smith's Tools", "Vehicles (Land)"]));
		expect(names("tool").map(o => o.label)).toEqual(expect.arrayContaining(["Smith's Tools", "Thieves' Tools", "Lute", "Dice Set", "Vehicles (Water)"]));
		expect(s.armor.map(a => a.name)).toContain("Heavy armor");
	});
	it("gear and magic items are listed apart, each with the id of the thing itself", () => {
		const gear = names("gear"), magic = names("magic");
		expect(gear.find(o => o.label === "Longsword")!.id).toBe("item:longsword|phb");
		expect(magic.find(o => o.label === "Cloak of Protection")!.id).toBe("item:cloak of protection|dmg");
		expect(gear.some(o => magic.some(m => m.id === o.id))).toBe(false);
	});
	it("has a name for everything that can be given", () => {
		for (const [kind] of EXTRA_KINDS) for (const o of extraOptions(db, base(), kind)) expect(extraName(db, o.id), o.id).toMatch(/\w/);
		expect([extraName(db, "weapon:longsword|phb"), extraName(db, "tool:vehicles (land)|phb"), extraName(db, "weapon:martial")]).toEqual(["Longsword proficiency", "Vehicles (Land) proficiency", "Martial weapons"]);
	});
});
