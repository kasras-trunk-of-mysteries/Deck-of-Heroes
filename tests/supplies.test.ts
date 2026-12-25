// Potions, scrolls and everything else that gets used up. Every number stands in the text of the item.
import {describe, expect, it} from "vitest";
import {bundleOf, closed, derive, doseOf, itemAt, newCharacter, plain, putIn, readingOf, severalIn, shelfOf, suppliesOf, useUp, type Character, type Edition, type Sheet} from "../engine/index.ts";
import {getDb} from "../tools/read-node.ts";

const db = await getDb();
const item = (uid: string) => db.need("item", uid);
const sorcerer = (n: number, more: Partial<Character> = {}): Character => ({...newCharacter("2014", "t", "Test"), levels: Array.from({length: n}, () => ({cls: "sorcerer|phb"})), species: "human|phb", background: "sage|phb",
	abilities: {method: "array", scores: {str: 8, dex: 14, con: 13, int: 10, wis: 12, cha: 15}}, ...more});
const deck = (ed: Edition) => { const c = newCharacter(ed, "t", "Test"); return suppliesOf(db, c, e => !closed(db, e, c)); };
const got = (s: Sheet, name: string) => s.gear.find(g => g.name === name)!;

describe("the deck", () => {
	it("holds one scroll for every spell the hero's rules know", () => {
		for (const ed of ["2014", "2024"] as Edition[]) {
			const c = newCharacter(ed, "t", "Test"), spells = db.all("spell").filter(s => !closed(db, s, c)), scrolls = deck(ed).filter(x => x.spell);
			expect(scrolls.map(x => x.spell!._uid).sort()).toEqual(spells.map(s => s._uid).sort());
			for (const x of scrolls) expect(x.ent.spellScrollLevel).toBe(x.spell!.level);
		}
	});
	it("holds everything the data marks as used up, except rings", () => {
		for (const ed of ["2014", "2024"] as Edition[]) {
			const c = newCharacter(ed, "t", "Test"), there = new Set(deck(ed).map(x => x.uid));
			const left = db.all("item").filter(i => !i._isGroup && !i._isVariant && !closed(db, i, c) && (i.miscTags?.includes("CNS") || i.poison || ["P", "A", "AF", "FD"].includes(String(i.type).split("|")[0])) && !there.has(i._uid) && !/^Spell Scroll/i.test(i.name));
			expect(left.filter(i => !/^RG/.test(i.type ?? "")).map(i => i.name)).toEqual([]);
		}
	});
	it("lays each on its own shelf, and leaves out what lasts", () => {
		const on = (uid: string) => shelfOf(item(uid));
		expect([on("potion of healing|dmg"), on("oil of sharpness|dmg"), on("arrows (20)|phb"), on("rations (1 day)|phb"), on("torch|phb"), on("bead of force|dmg")]).toEqual(["potion", "oil", "ammo", "food", "other", "other"]);
		expect([on("longsword|phb"), on("bag of holding|dmg"), on("wand of fireballs|dmg"), on("ring of three wishes|dmg")]).toEqual([undefined, undefined, undefined, undefined]);
	});
	it("has no two cards with the same key", () => { for (const ed of ["2014", "2024"] as Edition[]) { const keys = deck(ed).map(x => x.key); expect(new Set(keys).size).toBe(keys.length); } });
});

describe("scrolls", () => {
	it("carry the numbers of their level", () => {
		const c = sorcerer(7), s = derive(c, db), read = (scroll: string, spell: string) => readingOf(s, c, item(scroll), db.need("spell", spell));
		// A level 7 sorcerer has slots up to level 4, and Cone of Cold is a sorcerer spell of level 5
		expect(read("spell scroll (5th level)|dmg", "cone of cold|phb")).toEqual({dc: 17, hit: 9, mine: true, check: 15});
		expect(read("spell scroll (3rd level)|dmg", "fireball|phb")).toEqual({dc: 15, hit: 7, mine: true, check: undefined});
		expect(read("spell scroll (cantrip)|dmg", "fire bolt|phb")).toEqual({dc: 13, hit: 5, mine: true, check: undefined});
		expect(read("spell scroll (1st level)|dmg", "cure wounds|phb").mine).toBe(false);
	});
	it("name a save DC and an attack bonus at every level, in both printings", () => {
		const table = [[13, 5], [13, 5], [13, 5], [15, 7], [15, 7], [17, 9], [17, 9], [18, 10], [18, 10], [19, 11]];
		for (const ed of ["2014", "2024"] as Edition[]) for (const x of deck(ed).filter(x => x.spell)) { const r = readingOf({casters: [], slotNums: []}, {edition: ed}, x.ent, x.spell!); expect([r.dc, r.hit], x.ent.name).toEqual(table[x.spell!.level]); }
	});
	it("can't be read by somebody without a spell list", () => {
		const c: Character = {...sorcerer(1), levels: [{cls: "fighter|phb"}]};
		expect(readingOf(derive(c, db), c, item("spell scroll (cantrip)|dmg"), db.need("spell", "fire bolt|phb")).mine).toBe(false);
	});
	it("stay apart in the pack by the spell that is written on them", () => {
		const c = sorcerer(5);
		for (const spell of ["shield|phb", "sleep|phb", "shield|phb"]) putIn(c, "spell scroll (1st level)|dmg", {spell});
		expect(c.gear).toEqual([{uid: "spell scroll (1st level)|dmg", qty: 2, spell: "shield|phb"}, {uid: "spell scroll (1st level)|dmg", qty: 1, spell: "sleep|phb"}]);
		const s = derive(c, db);
		expect(got(s, "Scroll of Shield")).toMatchObject({qty: 2, key: "spell scroll (1st level)|dmg#shield|phb"});
		expect(itemAt(db, got(s, "Scroll of Sleep").key)!.name).toBe("Scroll of Sleep");
	});
});

describe("doses", () => {
	it("are read from the text", () => {
		const dose = (uid: string) => doseOf(item(uid));
		expect(dose("potion of healing|dmg")).toEqual({heal: "2d4 + 2"});
		expect(dose("potion of supreme healing|dmg")).toEqual({heal: "10d4 + 20"});
		expect(dose("potion of heroism|dmg")).toEqual({temp: "10"});
		expect(dose("potion of flying|dmg")).toEqual({});
	});
	it("heal by exactly the dice the text names, wherever one is read", () => {
		for (const ed of ["2014", "2024"] as Edition[]) for (const x of deck(ed)) { const d = doseOf(x.ent), words = plain(JSON.stringify(x.ent.entries ?? "")); for (const n of [d.heal, d.temp]) if (n) expect(words, x.ent.name).toContain(n); }
	});
	it("know a jar with several uses from a single one", () => { expect(severalIn(item("keoghtom's ointment|dmg"))).toContain("1d4 + 1 doses"); expect(severalIn(item("potion of healing|dmg"))).toBeUndefined(); expect(severalIn(item("torch|phb"))).toBeUndefined(); });
});

describe("using up", () => {
	it("takes one, and the last one leaves the pack", () => {
		const c = sorcerer(1);
		putIn(c, "potion of healing|dmg", {qty: 2});
		useUp(c, db, got(derive(c, db), "Potion of Healing"));
		expect(c.gear[0].qty).toBe(1);
		useUp(c, db, got(derive(c, db), "Potion of Healing"));
		expect(c.gear).toEqual([]);
	});
	it("opens a bundle, and doesn't give the gold back", () => {
		const c = sorcerer(1);
		putIn(c, "arrows (20)|phb", {paid: 100});
		const before = derive(c, db).coins;
		expect(bundleOf(db, item("arrows (20)|phb"))).toEqual({uid: "arrow|phb", n: 20});
		useUp(c, db, got(derive(c, db), "Arrows (20)"));
		const s = derive(c, db);
		expect(got(s, "Arrow").qty).toBe(19);
		expect(s.coins).toBe(before);
	});
	it("spends only the share of what was paid", () => {
		const c = sorcerer(1);
		for (let i = 0; i < 4; i++) putIn(c, "potion of healing|dmg", {paid: 5000});
		const before = derive(c, db).coins;
		useUp(c, db, got(derive(c, db), "Potion of Healing"));
		expect(c.gear[0]).toMatchObject({qty: 3, paid: 15000});
		expect(derive(c, db).coins).toBe(before);
	});
	it("counts what is gone from the starting gear", () => {
		const c = sorcerer(1, {picks: {"sorcerer|phb:gear:way": ["gear"], "sorcerer|phb:gear:0": ["a"]}}), bolts = derive(c, db).gear.find(g => /Crossbow Bolts/.test(g.name))!;
		useUp(c, db, bolts, 3);
		expect(c.used).toEqual({[bolts.id]: 3});
		expect(got(derive(c, db), "Crossbow Bolt")).toMatchObject({qty: 17, id: bolts.id});
		useUp(c, db, got(derive(c, db), "Crossbow Bolt"), 17);
		expect(derive(c, db).gear.some(g => /Crossbow Bolt/.test(g.name))).toBe(false);
	});
});
