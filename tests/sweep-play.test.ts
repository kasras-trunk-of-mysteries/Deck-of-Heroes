// Every class with every subclass, finished at level 20 and taken to the table. Six parts, so they run side by side.
import {beforeAll, expect, it} from "vitest";
import {closed, comesBack, derive, longRest, newCharacter, newPlay, pools, turnOf, type Character} from "../engine/index.ts";
import type {Db} from "../engine/loader/load.ts";
import {getDb} from "../tools/read-node.ts";
import {scores} from "./helpers.ts";

let db: Db;
beforeAll(async () => { db = await getDb(); });
/** Wordings no rest answers. The play screen names them, and the player ticks them off by hand. */
const BY_HAND = /^(?:1d4 Long Rests|never|See the item|new level|new order to the room|(?:.* )?[Aa]t (?:dawn|dusk|midnight))$/;
/** Shown elsewhere on the same page, or only a heading for its options. */
const ELSEWHERE = /^(?:spellcasting|pact magic|ability score improvement|weapon mastery|extra attack.*|(?:two|three) extra attacks|fighting style|cantrips|ritual (?:casting|adept)|spellbook)$/i;

/** Fills every open choice at once, a few times over. Whether each combination is legal is checked by the other sweeps. */
function rush (char: Character, seed: number): Character {
	const c = {...char, picks: {...char.picks}};
	for (let round = 0; round < 6; round++) {
		const open = derive(c, db).choices.filter(x => x.picked.length < x.count);
		if (!open.length) break;
		for (const [i, x] of open.entries()) {
			const free = x.options.filter(o => !o.blocked && !x.picked.includes(o.id)).map(o => o.id);
			const from = free.length ? (seed * 7 + i) % free.length : 0;
			c.picks[x.id] = [...x.picked, ...free.slice(from), ...free.slice(0, from)].slice(0, x.count);
		}
	}
	return c;
}

for (const part of [0, 1, 2, 3, 4, 5]) it(`every subclass can be played, part ${part + 1}`, () => {
	const bad: string[] = [];
	let turn = 0, seen = 0;
	for (const ed of ["2014", "2024"] as const) for (const cls of db.all("class")) {
		if (closed(db, cls, {edition: ed} as any)) continue;
		const base = {...newCharacter(ed, "t", "2026"), levels: Array.from({length: 20}, () => ({cls: cls._uid})), abilities: {method: "array", scores: scores(15, 14, 13, 12, 10, 8)}, table: {mixed: true}, species: ed === "2024" ? "human|xphb" : "human|phb"} as Character;
		const sub = derive(base, db).choices.find(x => x.kind === "subclass");
		for (const o of sub?.options.filter(x => !x.blocked) ?? [undefined]) {
			if (turn++ % 6 !== part) continue;
			const s = derive(rush({...base, picks: o ? {[sub!.id]: [o.id]} : {}}, turn), db), name = `${cls._uid} ${o?.id ?? ""}`, t = turnOf(s, db, ed);
			seen++;
			if (/\{\{|\{@|undefined|NaN/.test(JSON.stringify([t.moves.map(m => m.name), t.spells.map(x => [x.roll, x.dc, x.save])]).replace(/\{@\w+ [^}]*\}/g, ""))) bad.push(`${name}: a raw placeholder is shown`);
			if (new Set(t.moves.map(m => m.id)).size !== t.moves.length || new Set(t.spells.map(m => m.id)).size !== t.spells.length) bad.push(`${name}: the same line twice`);
			for (const f of s.features) {
				const uid = f.uid.split("#")[0];
				if (f.quiet || ELSEWHERE.test(f.name) || s.features.some(x => x.parent === f.uid && x !== f)) continue;
				if (!t.moves.some(m => m.uid === uid) && !t.rest.some(m => m.uid === uid)) bad.push(`${name}: ${f.name} is nowhere on the page`);
			}
			for (const x of s.spells) if (x.how !== "book" && !t.spells.some(y => y.spell === x) && !t.slow.includes(x)) bad.push(`${name}: ${x.uid} is nowhere on the page`);
			// Everything spent, then a Long Rest: only what is named as by hand may stay spent
			const all = pools(s, newPlay("t", "2026"));
			if (new Set(all.map(x => x.id)).size !== all.length) bad.push(`${name}: two pools share an id`);
			const spent = {...newPlay("t", "2026"), slots: Object.fromEntries(all.filter(x => x.kind === "slot").map(x => [x.id, x.max])), uses: Object.fromEntries(all.filter(x => x.kind !== "slot").map(x => [x.id, x.max]))};
			for (const x of all) if (comesBack(x.back, "long") == null && !BY_HAND.test(x.back)) bad.push(`${name}: "${x.back}" of ${x.name} isn't understood`);
			for (const x of pools(s, longRest(s, spent, ed, true, true)!.play)) if (x.spent && !BY_HAND.test(x.back)) bad.push(`${name}: ${x.name} didn't come back`);
		}
	}
	expect([...new Set(bad)]).toEqual([]);
	expect(seen).toBeGreaterThan(20);
}, 60000);
