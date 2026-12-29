// What a spell throws. Every number is worked out by hand from the spell's own text.
import {beforeAll, describe, expect, it} from "vitest";
import {derive, hurts, newCharacter, readDice, spellDice, spellstrike, waysToHit, type SpellThrow} from "../engine/index.ts";
import {getDb} from "../tools/read-node.ts";
import type {Db} from "../engine/loader/load.ts";

let db: Db;
beforeAll(async () => { db = await getDb(); });
const say = (t: SpellThrow): string => t.hurts.map(h => `${Object.entries(h.dice).map(([k, n]) => `${n}${k}`).join("+")}${h.plus ? `+${h.plus}` : ""} ${h.type}`).join(" & ");
/** At this slot, by a level 5 hero with a modifier of 3. */
const at = (uid: string, slot: number, level = 5): string => { const d = spellDice(db.need("spell", uid), slot, level, 3)!; return `${d.attack ? "hit " : ""}${d.times > 1 ? `${d.times} ${d.each}s ` : ""}${d.throws.map(say).join(" | ")}${d.check ? " ?" : ""}`; };
const hero = (cls: string, n: number, sub?: string, more: any = {}): any => derive({
	...newCharacter(/xphb/.test(cls) ? "2024" : "2014", "t", "Test"), levels: Array.from({length: n}, () => ({cls})), species: "human|xphb",
	abilities: {method: "array", scores: {str: 10, dex: 10, con: 10, int: 16, wis: 16, cha: 16}}, table: {mixed: true}, ...more, picks: {...(sub && {[`${cls}:subclass`]: [sub]}), ...more.picks},
} as any, db);
const spell = (cls: string, uid: string, ability: any): any => ({uid, ent: db.need("spell", uid), from: {label: "Test", kind: "class", uid: cls}, ability, how: "prepared", caster: cls});

describe("the dice of a spell", () => {
	it("grow with the slot", () => {
		for (const book of ["phb", "xphb"]) {
			expect(at(`fireball|${book}`, 3)).toBe("8d6 Fire");
			expect(at(`fireball|${book}`, 4)).toBe("9d6 Fire");
			expect(at(`fireball|${book}`, 9)).toBe("14d6 Fire");
			expect(at(`magic missile|${book}`, 1)).toBe("3d4+3 Force");
			expect(at(`magic missile|${book}`, 3)).toBe("5d4+5 Force");
			expect(at(`scorching ray|${book}`, 2)).toBe("hit 3 rays 2d6 Fire");
			expect(at(`scorching ray|${book}`, 4)).toBe("hit 5 rays 2d6 Fire");
			expect(at(`disintegrate|${book}`, 7)).toBe("13d6+40 Force");
			// "the damage (both initial and later) increases by 1d4"
			expect(at(`melf's acid arrow|${book}`, 3)).toBe("hit 5d4 Acid | 3d4 Acid");
		}
	});
	it("heal", () => {
		expect(at("cure wounds|phb", 1)).toBe("1d8+3 Hit Points"); expect(at("cure wounds|phb", 3)).toBe("3d8+3 Hit Points");
		expect(at("cure wounds|xphb", 1)).toBe("2d8+3 Hit Points"); expect(at("cure wounds|xphb", 3)).toBe("6d8+3 Hit Points");
		expect(at("healing word|xphb", 2)).toBe("4d4+3 Hit Points");
		// In 2024 without the modifier
		expect(at("prayer of healing|xphb", 3)).toBe("3d8 Hit Points");
		expect(at("false life|phb", 3)).toBe("1d4+14 temporary Hit Points");
		expect(at("false life|xphb", 2)).toBe("2d4+9 temporary Hit Points");
	});
	it("grow with the hero, for cantrips", () => {
		for (const [l, n] of [[1, 1], [4, 1], [5, 2], [10, 2], [11, 3], [16, 3], [17, 4]]) {
			expect(at("fire bolt|xphb", 0, l)).toBe(`hit ${n}d10 Fire`);
			expect(at("eldritch blast|xphb", 0, l)).toBe(`hit ${n > 1 ? `${n} beams ` : ""}1d10 Force`);
			expect(at("toll the dead|xphb", 0, l)).toBe(`${n}d8 Necrotic | ${n}d12 Necrotic`);
		}
		expect(at("booming blade|tce", 0, 4)).toBe("1d8 Thunder"); expect(at("booming blade|tce", 0, 5)).toBe("2d8 Thunder | 1d8 Thunder");
		// Before level 5 the second creature only takes the modifier: nothing to throw
		expect(spellDice(db.need("spell", "green-flame blade|tce"), 0, 4, 3)).toBeNull();
	});
	it("follow what the words single out", () => {
		expect(at("witch bolt|phb", 3)).toBe("hit 3d12 Lightning | 1d12 Lightning");
		expect(at("ice storm|phb", 5)).toBe("3d8 Bludgeoning & 4d6 Cold");
		expect(at("flame strike|phb", 6)).toBe("5d6 Fire & 4d6 Radiant");
		expect(at("flame strike|xphb", 6)).toBe("6d6 Fire & 6d6 Radiant");
		expect(at("ice knife|xphb", 2)).toBe("hit 1d10 Piercing | 3d6 Cold");
		expect(at("spiritual weapon|phb", 3)).toBe("hit 1d8+3 Force"); expect(at("spiritual weapon|phb", 4)).toBe("hit 2d8+3 Force"); expect(at("spiritual weapon|xphb", 3)).toBe("hit 2d8+3 Force");
		expect(at("elemental weapon|phb", 4)).toBe("1d4 "); expect(at("elemental weapon|phb", 5)).toBe("2d4 "); expect(at("elemental weapon|xphb", 7)).toBe("3d4 ");
		expect(at("shadow blade|xge", 2)).toBe("2d8 Psychic"); expect(at("shadow blade|xge", 5)).toBe("4d8 Psychic");
		expect(at("conjure celestial|xphb", 8)).toBe("7d12 Radiant | 5d12+3 Hit Points");
	});
	it("come at once only if they fall with the casting", () => {
		const later = (u: string) => spellDice(db.need("spell", u), 9, 9, 3)!.later;
		for (const u of ["fireball|xphb", "divine smite|xphb", "searing smite|xphb", "cure wounds|phb", "moonbeam|xphb"]) expect([u, later(u)]).toEqual([u, false]);
		for (const u of ["hex|xphb", "searing smite|phb", "divine favor|phb", "geas|xphb", "teleport|phb", "glyph of warding|xphb"]) expect([u, later(u)]).toEqual([u, true]);
	});
	it("can be thrown for every spell at every slot", () => {
		const bad: string[] = [], s = hero("wizard|xphb", 20);
		let n = 0;
		for (const e of db.all("spell")) for (let l = e.level; l <= (e.level ? 9 : 0); l++) {
			const x = spellstrike(s, spell("wizard|xphb", e._uid, "int"), l);
			if (!x) continue;
			n++;
			const ways = waysToHit(x.attack);
			if (ways.length !== x.dice.throws.length) bad.push(`${e._uid}: ${ways.length} of ${x.dice.throws.length}`);
			ways.forEach((w, i) => { const got = hurts(x.attack, w), want = x.dice.throws[i].hurts; for (const h of want) if (readDice(w.dice) === null || JSON.stringify(got.find(g => g.type === h.type)?.dice) !== JSON.stringify(h.dice)) bad.push(`${e._uid} at ${l}: ${JSON.stringify(got)} for ${JSON.stringify(want)}`); });
		}
		expect(bad).toEqual([]); expect(n).toBeGreaterThan(2000);
	});
});

describe("a hero's own spells", () => {
	it("have the hero's numbers", () => {
		const s = hero("wizard|xphb", 5), x = spellstrike(s, spell("wizard|xphb", "fireball|xphb", "int"), 3)!;
		// 8 + 3 (Proficiency at level 5) + 3
		expect(x.dc).toBe(14); expect(x.dice.half).toBe(true); expect(x.dice.save).toBe("dexterity");
		const ray = spellstrike(s, spell("wizard|xphb", "scorching ray|xphb", "int"), 2)!;
		expect(ray.attack.hit.value).toBe(6);
		// A scroll has its own
		expect(spellstrike(s, spell("wizard|xphb", "scorching ray|xphb", "int"), 2, false, {hit: 5, dc: 13})!.attack.hit.value).toBe(5);
	});
	const boosts = (s: any, x: any, slot: number, nth = 1): string[] => spellstrike(s, x, slot)!.boosts(0, nth).map(b => `${b.on ? "" : "maybe "}${b.label}`);
	it("get what features add, from the level at which they do", () => {
		const life = (n: number) => hero("cleric|xphb", n, "life|cleric|xphb|xphb"), cure = spell("cleric|xphb", "cure wounds|xphb", "wis");
		expect(boosts(life(2), cure, 1)).toEqual([]);
		// 2 plus the slot's level
		expect(boosts(life(3), cure, 1)).toEqual(["3 with Disciple of Life"]); expect(boosts(life(5), cure, 3)).toEqual(["5 with Disciple of Life"]);
		// At level 17 "restoring 2d6 Hit Points" is 12: 2d8 + 3 is 19
		expect(waysToHit(spellstrike(life(16), cure, 1)!.attack)[0]).toMatchObject({dice: "2d8", bonus: {value: 3}});
		expect(waysToHit(spellstrike(life(17), cure, 1)!.attack)[0]).toMatchObject({dice: "", bonus: {value: 19}});
		const evoker = (n: number) => hero("wizard|phb", n, "evocation|wizard|phb|phb"), ball = spell("wizard|phb", "fireball|phb", "int");
		expect(boosts(evoker(9), ball, 3)).toEqual([]); expect(boosts(evoker(10), ball, 3)).toEqual(["3 with Empowered Evocation"]);
		expect(boosts(evoker(10), spell("wizard|phb", "blight|phb", "int"), 4)).toEqual([]);
		// "one damage roll of that spell": offered for the second ray, but not taken by itself
		expect(boosts(evoker(10), spell("wizard|phb", "scorching ray|phb", "int"), 2, 2)).toEqual(["maybe 3 with Empowered Evocation"]);
	});
	it("know which cantrip an invocation was chosen for", () => {
		const s = hero("warlock|xphb", 5, undefined, {picks: {"warlock|xphb:cantrips": ["eldritch blast|xphb", "poison spray|xphb"], "warlock|xphb:eldritch invocations": ["agonizing blast|xphb>eldritch blast|xphb"]}});
		// Every beam gets it, not just the first
		for (const nth of [1, 2]) expect(boosts(s, spell("warlock|xphb", "eldritch blast|xphb", "cha"), 0, nth)).toEqual(["3 with Agonizing Blast"]);
		expect(boosts(s, spell("warlock|xphb", "poison spray|xphb", "cha"), 0)).toEqual([]);
	});
	it("know the dragon's damage", () => {
		const s = (dragon: string) => { const c = hero("sorcerer|phb", 6, "draconic|sorcerer|phb|phb"), id = c.choices.find((x: any) => x.title === "Dragon Ancestor").id; return hero("sorcerer|phb", 6, "draconic|sorcerer|phb|phb", {picks: {[id]: [dragon]}}); }, ball = spell("sorcerer|phb", "fireball|phb", "cha");
		expect(boosts(s("red"), ball, 3)).toEqual(["3 with Elemental Affinity"]); expect(boosts(s("blue"), ball, 3)).toEqual([]);
	});
	it("are cast at the level a feature names", () => {
		// "you can cast the burning hands spell as a 2nd-level spell once": 3d6 and one more
		const s = hero("sorcerer|phb", 5, undefined, {species: "tiefling (mephistopheles)|mtf"}), x = s.spells.find((y: any) => y.uid === "burning hands|phb" && y.free);
		expect(x.at).toBe(2); expect(waysToHit(spellstrike(s, x, x.at, false)!.attack)[0].dice).toBe("4d6");
	});
});
