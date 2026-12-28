// What an attack throws: its own dice, what comes along with it, and twice as many on a Critical Hit.
import {beforeAll, describe, expect, it} from "vitest";
import {derive, hurts, newCharacter, readDice, riders, shareOut, waysToHit} from "../engine/index.ts";
import {getDb} from "../tools/read-node.ts";
import type {Db} from "../engine/loader/load.ts";

let db: Db;
beforeAll(async () => { db = await getDb(); });
const hero = (cls: string, n: number, gear: string[], more: any = {}): any => derive({
	...newCharacter(/xphb/.test(cls) ? "2024" : "2014", "t", "Test"), levels: Array.from({length: n}, () => ({cls})), species: "human|xphb",
	abilities: {method: "array", scores: {str: 16, dex: 14, con: 14, int: 10, wis: 10, cha: 10}}, table: {mixed: true}, gear: gear.map(uid => ({uid, qty: 1, equipped: true, attuned: true})), ...more,
} as any, db);

describe("reading dice", () => {
	it("understands dice, sums and plain numbers, and nothing else", () => {
		expect(readDice("2d6")).toEqual({dice: {d6: 2}, plus: 0});
		expect(readDice("1d8 + 1d6 + 3")).toEqual({dice: {d8: 1, d6: 1}, plus: 3});
		expect(readDice("d4 − 1")).toEqual({dice: {d4: 1}, plus: -1});
		expect(readDice("7")).toEqual({dice: {}, plus: 7});
		for (const t of ["half your level", "1d7", "2d6 Fire", "1d6-1d4"]) expect([t, readDice(t)]).toEqual([t, null]);
	});
	it("can throw every weapon in the books", () => {
		const all = db.all("item").filter(i => i.weapon && !i._versionBase), bad: string[] = [];
		for (let i = 0; i < all.length; i += 60) for (const a of hero("fighter|xphb", 5, all.slice(i, i + 60).map(x => x._uid)).attacks) {
			for (const d of a.damage) { if (readDice(d.dice ?? "") === null) bad.push(`${a.name}: ${d.dice}`); for (const x of (d.more ?? "").split(" + ").filter(Boolean)) if (!readDice(x.split(" ")[0])) bad.push(`${a.name}: ${x}`); }
			for (const x of a.extras) if (readDice(x.dice) === null) bad.push(`${a.name}: ${x.dice}`);
		}
		expect(bad).toEqual([]);
	});
});

describe("the dice of an attack", () => {
	it("doubles the dice of a Critical Hit, not what is added", () => {
		// Strength 16 is +3
		const a = hero("fighter|xphb", 1, ["greatsword|xphb"]).attacks.find((x: any) => x.name === "Greatsword"), [way] = waysToHit(a);
		expect(hurts(a, way)).toEqual([{type: "Slashing", dice: {d6: 2}, plus: 3}]);
		expect(hurts(a, way, [], true)).toEqual([{type: "Slashing", dice: {d6: 4}, plus: 3}]);
	});
	it("offers one hand and two, and Sneak Attack only for the weapons it works with", () => {
		const s = hero("rogue|xphb", 5, ["longsword|xphb", "rapier|xphb", "shortbow|xphb"]), at = (n: string) => s.attacks.find((x: any) => x.name === n);
		expect(waysToHit(at("Longsword")).map(w => [w.label, w.dice])).toEqual([["One hand", "1d8"], ["Two hands", "1d10"]]);
		const along = (n: string) => riders(at(n), s, waysToHit(at(n))[0]).map(r => r.label);
		expect([along("Longsword"), along("Rapier"), along("Shortbow"), along("Unarmed Strike")]).toEqual([[], ["3d6 Piercing with Sneak Attack"], ["3d6 Piercing with Sneak Attack"], []]);
		const r = at("Rapier"), way = waysToHit(r)[0];
		expect(hurts(r, way, riders(r, s, way), true)).toEqual([{type: "Piercing", dice: {d8: 2, d6: 6}, plus: 3}]);
	});
	it("offers Rage's damage for what each edition's Rage helps", () => {
		// The Rage Damage column says +2 at level 5
		const along = (cls: string, name: string, way = "One hand") => { const s = hero(cls, 5, ["handaxe|xphb", "rapier|xphb", "longbow|xphb"]), a = s.attacks.find((x: any) => x.name === name); return riders(a, s, waysToHit(a).find(w => w.label === way) ?? waysToHit(a)[0]).map(r => r.label); };
		for (const c of ["barbarian|phb", "barbarian|xphb"]) expect([along(c, "Handaxe"), along(c, "Longbow"), along(c, "Unarmed Strike")]).toEqual([["+2 Slashing while raging"], [], ["+2 Bludgeoning while raging"]]);
		expect(along("barbarian|phb", "Handaxe", "Thrown")).toEqual([]);
		expect(along("barbarian|xphb", "Handaxe", "Thrown")).toEqual(["+2 Slashing while raging"]);
	});
	it("keeps the kinds of damage apart, and switches on what the weapon says", () => {
		const a = hero("fighter|xphb", 5, ["flame tongue longsword|xdmg"]).attacks[0], base = waysToHit(a)[0];
		const list = hurts(a, base, riders(a, {classNumbers: []}, base));
		expect(list.map(h => h.type)[0]).toBe("Slashing");
		const axe = hero("fighter|xphb", 5, db.all("item").filter(i => /^Executioner's/.test(i.name)).slice(0, 1).map(i => i._uid)).attacks[0];
		expect(axe.extras.map((x: any) => x.when)).toEqual(["against any Humanoid"]);
	});
	it("lowers the Critical Hit only for the weapon that says so", () => {
		const keen = db.need("item", "sword of kas|dmg"), s = hero("fighter|xphb", 1, [keen._uid, "longsword|xphb"], {attuned: [keen._uid]});
		expect(s.attacks.map((a: any) => a.critOn)).toEqual([Number(keen.critThreshold), undefined, undefined]);
	});
	it("shares out what was thrown, and never heals", () => {
		expect(shareOut([{type: "Slashing", dice: {d8: 1, d6: 1}, plus: 3}, {type: "Fire", dice: {d6: 2}, plus: 0}], {d6: [1, 5, 6], d8: [8]})).toEqual([{type: "Slashing", n: 12}, {type: "Fire", n: 11}]);
		expect(shareOut([{type: "Bludgeoning", dice: {d4: 1}, plus: -3}], {d4: [1]})).toEqual([{type: "Bludgeoning", n: 0}]);
	});
});
