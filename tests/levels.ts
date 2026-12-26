// Shared by the four sweep-levels tests, which run side by side. Every class and subclass below level 20, with everything chosen, with nothing chosen yet, and beside a second class: the sheet, "My turn" and a day of play.
// Whatever only begins at a later level must simply not be there yet. Looking at level 20 alone once hid a fault that stopped the sheet of low levels.
import {beforeAll, expect, it} from "vitest";
import {closed, derive, longRest, newCharacter, newPlay, pools, shortRest, turnOf, waysToCast, whence, type Character} from "../engine/index.ts";
import type {Db} from "../engine/loader/load.ts";
import {getDb} from "../tools/read-node.ts";
import {scores} from "./helpers.ts";

let db: Db;
beforeAll(async () => { db = await getDb(); });
const ODD = /undefined|NaN|\[object |\{\{/;

function rush (char: Character, seed: number): Character {
	const c = {...char, picks: {...char.picks}};
	for (let round = 0; round < 5; round++) {
		const open = derive(c, db).choices.filter(x => x.picked.length < x.count);
		if (!open.length) break;
		for (const [i, x] of open.entries()) {
			const free = x.options.filter(o => !o.blocked && !x.picked.includes(o.id)).map(o => o.id), from = free.length ? (seed * 7 + i) % free.length : 0;
			c.picks[x.id] = [...x.picked, ...free.slice(from), ...free.slice(0, from)].slice(0, x.count);
		}
	}
	return c;
}

/** 81 texts say "a number of times equal to your ... modifier (minimum of once)" or the like. These three name no minimum, so with a low score there may be none. */
const NO_LEAST = ["divine sense|paladin|phb|1|phb", "reanimator's skill set|artificer|efa|reanimator|rhw|3|rhw", "split enchantment|wizard|xphb|enchanter|au|6|au"];

/** Everything the sheet and the play screen ask the engine for. */
function use (c: Character): string[] {
	const s = derive(c, db), ed = c.edition, t = turnOf(s, db, ed), p = newPlay("t", "2026"), out: string[] = [];
	const said = JSON.stringify([t.moves.map(m => m.name), t.spells.map(x => [x.roll, x.dc, x.save]), s.spells.map(whence), s.attacks.map(a => [a.name, a.damage]), s.resources.map(r => [r.name, r.max, r.back]), s.features.map(f => [f.name, f.numbers.map(n => [n.label, n.num.value, n.unit])])]);
	const odd = new RegExp(`.{0,60}(?:${ODD.source}).{0,30}`).exec(said); if (odd) out.push(`shows ${odd[0]}`);
	for (const x of s.spells) waysToCast(s, p, x);
	const all = pools(s, p), spent = {...p, slots: Object.fromEntries(all.filter(x => x.kind === "slot").map(x => [x.id, x.max])), uses: Object.fromEntries(all.filter(x => x.kind !== "slot").map(x => [x.id, x.max]))};
	for (const x of s.resources) if (!(x.max.value >= (NO_LEAST.includes(x.from.uid ?? "") ? 0 : 1))) out.push(`${x.name} has ${x.max.value} uses`);
	for (const x of s.spells) if (x.free && !(x.free.max.value >= 1)) out.push(`${x.uid} has ${x.free.max.value} free castings`);
	shortRest(s, spent); longRest(s, spent, ed, true, true);
	return out;
}

export const sweep = (part: number, parts = 4): void => it(`every class and subclass below level 20, part ${part} of ${parts}`, () => {
	const bad: string[] = [];
	let turn = 0, seen = 0;
	const look = (name: string, c: () => Character) => {
		if (turn++ % parts !== part - 1) return;
		seen++;
		try { for (const x of use(c())) bad.push(`${name}: ${x}`); } catch (e) { bad.push(`${name}: ${(e as Error).stack?.split("\n").slice(0, 2).join(" ")}`); }
	};
	for (const ed of ["2014", "2024"] as const) {
		const classes = db.all("class").filter(c => !closed(db, c, {edition: ed} as any));
		for (const [k, cls] of classes.entries()) {
			const base = (n: number, more = 0): Character => ({...newCharacter(ed, "t", "2026"), levels: [...Array.from({length: n}, () => ({cls: cls._uid})), ...Array.from({length: more}, () => ({cls: classes[(k + 1) % classes.length]._uid}))], abilities: {method: "array", scores: scores(15, 14, 13, 14, 13, 13)}, species: ed === "2024" ? "human|xphb" : "human|phb"});
			for (let n = 1; n < 20; n++) look(`${ed} ${cls._uid} ${n}, nothing chosen`, () => base(n));
			// Every modifier below zero: "a number of times equal to your Intelligence modifier"
			const weak = (n: number): Character => ({...base(n), abilities: {method: "array", scores: scores(6, 6, 6, 6, 6, 6)}});
			for (const n of [1, 5, 11, 20]) look(`${ed} ${cls._uid} ${n}, weak`, () => weak(n));
			for (const n of [1, 3, 6]) look(`${ed} ${cls._uid} ${n} beside another class`, () => rush(base(n, 4 - n % 3), n));
			const sub = derive(base(20), db).choices.find(x => x.kind === "subclass");
			for (const [i, o] of (sub?.options.filter(x => !x.blocked) ?? []).entries()) {
				for (const n of [3, 4 + i % 4, 8 + i % 11]) look(`${ed} ${o.id} ${n}`, () => rush({...base(n), picks: {[sub!.id]: [o.id]}}, i + n));
				look(`${ed} ${o.id} 17, weak`, () => ({...weak(17), picks: {[sub!.id]: [o.id]}}));
			}
		}
	}
	expect([...new Set(bad)]).toEqual([]);
	expect(seen).toBeGreaterThan(100);
}, 90000);
