// What happens at the table: damage, dying, rests. Every number is worked out by hand from the sentence in PLAY_RULES.
import {beforeAll, describe, expect, it} from "vitest";
import {
	afflict, atHour, backWords, comesBack, damage, deathSave, derive, heal, longRest, maxHp, newCharacter, newPlay, nowHp, PLAY_RULES, pools, raise, restNotes, shield, shortRest, spendDie, steady, textBits, tire,
	type Edition, type Play, type Sheet,
} from "../engine/index.ts";
import type {Db} from "../engine/loader/load.ts";
import {getDb, readJson} from "../tools/read-node.ts";
import {scores} from "./helpers.ts";

let db: Db;
beforeAll(async () => { db = await getDb(); });
const hero = (levels: [string, number][], more: any = {}): Sheet => derive({
	...newCharacter(/xphb/.test(levels[0][0]) ? "2024" : "2014", "t", "2026"), levels: levels.flatMap(([cls, n]) => Array.from({length: n}, () => ({cls}))),
	abilities: {method: "dice", scores: scores(15, 14, 14, 10, 12, 8)}, table: {mixed: true}, ...more,
} as any, db);
const start = (more: Partial<Play> = {}): Play => ({...newPlay("t", "2026"), ...more});
// Hit Dice d10, Constitution +2: 12 at level 1 and 8 for each of the other four levels
const HP = 12 + 4 * 8;

it("quotes the rulebooks word for word", async () => {
	for (const ed of ["2014", "2024"] as Edition[]) {
		const src = ed === "2014" ? "PHB" : "XPHB";
		const book = (await readJson(`book/book-${src.toLowerCase()}.json`)).bookData[0].data;
		const text = [...textBits(book), ...(["condition", "status", "variantrule"] as const).flatMap(k => db.all(k).filter(e => e.source === src).flatMap(e => textBits(e.entries)))].map(b => b.text).join(" ");
		for (const [k, q] of Object.entries(PLAY_RULES[ed])) expect(text.includes(q), `${ed} ${k}: ${q}`).toBe(true);
	}
});

for (const [ed, cls] of [["2014", "fighter|phb"], ["2024", "fighter|xphb"]] as [Edition, string][]) describe(`${ed}: damage and dying`, () => {
	let s: Sheet;
	beforeAll(() => { s = hero([[cls, 5]]); expect(s.hp.value).toBe(HP); });

	it("takes Temporary Hit Points first", () => {
		const p = damage(s, start({temp: 5}), ed, 8).play;
		expect([p.temp, nowHp(s, p, ed)]).toEqual([0, HP - 3]);
		expect(damage(s, start({temp: 5}), ed, 3).play).toMatchObject({temp: 2, hurt: 0});
	});
	it("doesn't add Temporary Hit Points up", () => { expect(shield(start({temp: 5}), 3).play.temp).toBe(3); });
	it("kills at once when as much damage is left over as the maximum", () => {
		expect(damage(s, start(), ed, HP).play.dead).toBe(false);
		expect(damage(s, start(), ed, 2 * HP - 1).play.dead).toBe(false);
		expect(damage(s, start(), ed, 2 * HP).play.dead).toBe(true);
		// Temporary Hit Points soak up their part first
		expect(damage(s, start({temp: 1}), ed, 2 * HP).play.dead).toBe(false);
	});
	it("counts damage at 0 Hit Points as failures", () => {
		const down = damage(s, start(), ed, HP).play;
		expect(nowHp(s, down, ed)).toBe(0);
		expect(damage(s, down, ed, 1).play.saves).toEqual({ok: 0, bad: 1});
		expect(damage(s, down, ed, 1, true).play.saves).toEqual({ok: 0, bad: 2});
		expect(damage(s, down, ed, HP).play.dead).toBe(true);
		expect(damage(s, damage(s, down, ed, 1, true).play, ed, 1).play.dead).toBe(true);
	});
	it("rolls Death Saving Throws", () => {
		const down = start({hurt: HP}), roll = (p: Play, ...d: number[]) => d.reduce((q, x) => deathSave(s, q, ed, x).play, p);
		expect(roll(down, 10).saves).toEqual({ok: 1, bad: 0});
		expect(roll(down, 9).saves).toEqual({ok: 0, bad: 1});
		expect(roll(down, 1).saves).toEqual({ok: 0, bad: 2});
		expect(roll(down, 1, 9).dead).toBe(true);
		expect(roll(down, 9, 12, 9, 12, 12)).toMatchObject({stable: true, dead: false, saves: {ok: 0, bad: 0}});
		expect(roll(down, 9, 9, 9).dead).toBe(true);
		const up = roll(down, 9, 20);
		expect([nowHp(s, up, ed), up.saves]).toEqual([1, {ok: 0, bad: 0}]);
		// Nobody rolls while stable or standing
		expect(roll(steady(down), 1)).toEqual(steady(down));
		expect(roll(start(), 1)).toEqual(start());
		// Damage makes a stable hero roll again
		expect(damage(s, steady(down), ed, 2).play).toMatchObject({stable: false, saves: {ok: 0, bad: 1}});
	});
	it("wakes a healed hero and never heals above the maximum", () => {
		const down = start({hurt: HP, saves: {ok: 1, bad: 2}});
		expect(heal(s, down, ed, 7).play).toMatchObject({hurt: HP - 7, saves: {ok: 0, bad: 0}});
		expect(nowHp(s, heal(s, start({hurt: 3}), ed, 50).play, ed)).toBe(HP);
		expect(heal(s, start({hurt: HP, dead: true}), ed, 9).play.dead).toBe(true);
	});
	it("ends Concentration for the helpless", () => {
		expect(afflict(start({focus: "Bless"}), `stunned|${ed === "2024" ? "xphb" : "phb"}`).play.focus).toBeNull();
		expect(afflict(start({focus: "Bless"}), `prone|${ed === "2024" ? "xphb" : "phb"}`).play.focus).toBe("Bless");
		expect(damage(s, start({focus: "Bless"}), ed, HP).play.focus).toBeNull();
	});
	it("gives nothing for a Long Rest at 0 Hit Points", () => { expect(longRest(s, start({hurt: HP}), ed)).toBeNull(); });
	it("ends in death at the sixth level of Exhaustion", () => { expect(tire(s, start({tired: 5}), ed, 6).play.dead).toBe(true); expect(tire(s, start({tired: 4}), ed, 5).play.dead).toBe(false); });
});

describe("where the editions differ", () => {
	it("Concentration: 2024 stops at DC 30", () => {
		// Hit Dice d12, Constitution +2: 14 + 19 * 9
		const old = hero([["barbarian|phb", 20]]), now = hero([["barbarian|xphb", 20]]);
		expect(old.hp.value).toBeGreaterThan(180);
		const dc = (s: Sheet, ed: Edition, n: number) => Number(/DC (\d+)/.exec(damage(s, start({focus: "Hex"}), ed, n).say[0])![1]);
		expect([dc(old, "2014", 7), dc(old, "2014", 23), dc(old, "2014", 80)]).toEqual([10, 11, 40]);
		expect([dc(now, "2024", 7), dc(now, "2024", 23), dc(now, "2024", 80)]).toEqual([10, 11, 30]);
	});
	it("Exhaustion: the fourth level halves the maximum in 2014 only", () => {
		const old = hero([["fighter|phb", 5]]), now = hero([["fighter|xphb", 5]]);
		expect(maxHp(old, start({tired: 4}), "2014")).toBe(22);
		expect(maxHp(now, start({tired: 4}), "2024")).toBe(44);
		// 30 of 44 left becomes 22 of 22, and getting better doesn't heal
		const worse = tire(old, start({hurt: 14, tired: 3}), "2014", 4).play;
		expect(nowHp(old, worse, "2014")).toBe(22);
		expect(nowHp(old, tire(old, worse, "2014", 3).play, "2014")).toBe(22);
	});
	it("Hit Dice: at least 1 Hit Point in 2024, at least 0 in 2014", () => {
		const weak = {abilities: {method: "dice", scores: scores(15, 14, 6, 10, 12, 8)}};
		expect(spendDie(hero([["wizard|phb", 3]], weak), start({hurt: 5}), "2014", 6, 1)).toMatchObject({say: ["0"], play: {hurt: 5, dice: {6: 1}}});
		expect(spendDie(hero([["wizard|xphb", 3]], weak), start({hurt: 5}), "2024", 6, 1)).toMatchObject({say: ["1"], play: {hurt: 4, dice: {6: 1}}});
		// No die left, nothing happens
		const s = hero([["wizard|phb", 3]]), p = start({hurt: 5, dice: {6: 3}});
		expect(spendDie(s, p, "2014", 6, 4).play).toBe(p);
	});
	it("Hit Dice after a Long Rest: half of them in 2014, all in 2024", () => {
		const all = {hurt: 9, dice: {10: 5}};
		expect(longRest(hero([["fighter|phb", 5]]), start(all), "2014")!.play).toMatchObject({hurt: 0, dice: {10: 3}});
		expect(longRest(hero([["fighter|xphb", 5]]), start(all), "2024")!.play).toMatchObject({hurt: 0, dice: {10: 0}});
		// "You regain at least 1 Hit Die"
		expect(longRest(hero([["fighter|phb", 1]]), start({dice: {10: 1}}), "2014")!.play.dice).toEqual({10: 0});
		// Fighter 3, Wizard 2: two of five come back, the bigger ones first
		expect(longRest(hero([["fighter|phb", 3], ["wizard|phb", 2]]), start({dice: {10: 1, 6: 2}}), "2014")!.play.dice).toEqual({10: 0, 6: 1});
	});
	it("Exhaustion after a Long Rest: 2014 asks for food and drink", () => {
		const old = hero([["fighter|phb", 5]]), now = hero([["fighter|xphb", 5]]);
		expect(longRest(old, start({tired: 2}), "2014", true)!.play.tired).toBe(1);
		expect(longRest(old, start({tired: 2}), "2014", false)!.play.tired).toBe(2);
		expect(longRest(now, start({tired: 2}), "2024", false)!.play.tired).toBe(1);
	});
	it("a lowered maximum returns to normal in 2024 only", () => {
		expect(longRest(hero([["fighter|xphb", 5]]), start({drained: 6}), "2024")!.play.drained).toBe(0);
		expect(longRest(hero([["fighter|phb", 5]]), start({drained: 6}), "2014")!.play.drained).toBe(6);
	});
	it("coming back to life takes away one level of Exhaustion in 2014", () => {
		const s = hero([["fighter|phb", 5]]);
		expect(raise(s, start({dead: true, hurt: HP, tired: 2}), "2014", 1)).toMatchObject({dead: false, tired: 1, hurt: HP - 1});
	});
});

describe("what a rest gives back", () => {
	const spendAll = (s: Sheet): Play => pools(s, start()).reduce((p, x) => (x.kind === "slot" ? {...p, slots: {...p.slots, [x.id]: x.max}} : {...p, uses: {...p.uses, [x.id]: x.max}}), start());
	const left = (s: Sheet, p: Play) => Object.fromEntries(pools(s, p).map(x => [x.name, x.max - x.spent]));

	it("the 2024 Fighter: one Second Wind and Action Surge on a Short Rest, everything on a Long Rest", () => {
		const s = hero([["fighter|xphb", 5]]), p = spendAll(s);
		expect(left(s, shortRest(s, p).play)).toMatchObject({"Second Wind": 1, "Action Surge": 1});
		expect(left(s, longRest(s, p, "2024")!.play)).toMatchObject({"Second Wind": 3, "Action Surge": 1});
	});
	it("Pact Magic on a Short Rest, other slots only on a Long Rest", () => {
		const s = hero([["warlock|xphb", 5], ["wizard|xphb", 3]]), p = spendAll(s);
		const short = shortRest(s, p);
		expect(left(s, short.play)).toMatchObject({"Pact Magic, level 3": 2, "Level 1": 0, "Level 2": 0});
		expect(short.not.map(x => x.name)).toEqual(expect.arrayContaining(["Level 1", "Level 2"]));
		expect(left(s, longRest(s, p, "2024")!.play)).toMatchObject({"Pact Magic, level 3": 2, "Level 1": 4, "Level 2": 2});
	});
	it("names what neither rest gives back", () => {
		expect([comesBack("1d4 Long Rests", "long"), comesBack("never", "long"), comesBack("1d6 + 4 at dawn", "long"), comesBack("See the item", "long")]).toEqual([null, null, null, null]);
		expect(comesBack("roll of Initiative, or Long Rest", "long")).toBe("all");
		expect(comesBack("roll of Initiative, or Long Rest", "short")).toBe(0);
	});
	it("remembers what a feature does after a rest", () => {
		// Resourceful: "You gain Heroic Inspiration whenever you finish a Long Rest."
		const human = hero([["wizard|xphb", 1]], {species: "human|xphb"});
		expect(restNotes(human, "long").map(n => n.name)).toContain("Resourceful");
		expect(restNotes(human, "short").map(n => n.name)).not.toContain("Resourceful");
		// Arcane Recovery belongs to a Short Rest
		expect(restNotes(human, "short").map(n => n.name)).toContain("Arcane Recovery");
	});
	it("knows the hour at which every magic item recharges", () => {
		expect(atHour("1d6 + 4 at dusk")).toEqual({hour: "dusk", all: false, n: 1, faces: 6, plus: 4});
		expect(atHour("At dawn")).toMatchObject({hour: "dawn", all: true});
		expect(backWords("1d3 at dawn")).toBe("1d3 back at dawn");
		const bad: string[] = [];
		for (const e of db.all("item").filter(x => x.charges)) {
			const s = hero([["fighter|xphb", 5]], {gear: [{uid: e._uid, qty: 1, equipped: true, attuned: true}]}), r = s.resources.find(x => x.name === `${e.name}: charges`);
			if (r && r.back !== "See the item" && r.back !== "Long Rest" && !atHour(r.back)) bad.push(`${e._uid}: ${r.back}`);
			if (r && !r.max.value && !r.roll) bad.push(`${e._uid}: no charges and no dice`);
		}
		expect(bad).toEqual([]);
	});
});
