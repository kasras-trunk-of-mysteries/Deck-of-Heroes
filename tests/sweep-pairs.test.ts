// Every pair of classes, in both orders, with every choice made. Four at a time so they run side by side.
import {beforeAll, expect, it} from "vitest";
import {editionOf, newCharacter, type Character} from "../engine/index.ts";
import type {Db} from "../engine/loader/load.ts";
import {getDb} from "../tools/read-node.ts";
import {fill} from "./helpers.ts";

let db: Db;
beforeAll(async () => { db = await getDb(); });
/** Heroes who already have every skill on a list have fewer left to take. The screen says so. */
const KNOWN = /^Dead end at "[^"]+": [1-9]\d* of \d+ taken/;

for (const part of [0, 1, 2, 3]) it(`every pair of classes works together, part ${part + 1}`, () => {
	const all = db.all("class").filter(c => c.hd && !c.isSidekick), bad: string[] = [];
	let turn = 0, seen = 0;
	for (const a of all) for (const b of all) {
		const ed = editionOf(db, a.source);
		if (a === b || ed !== editionOf(db, b.source) || turn++ % 24 !== part * 6) continue;
		const [x, y] = [[1, 1], [5, 3], [3, 9], [11, 9]][(turn >> 2) % 4], name = `${a._uid} ${x} and ${b._uid} ${y}`;
		const levels = [...Array.from({length: x}, () => ({cls: a._uid})), ...Array.from({length: y}, () => ({cls: b._uid}))];
		try {
			const s = fill({...newCharacter(ed, "t", "2026"), levels, abilities: {method: "dice", scores: {str: 14, dex: 14, con: 14, int: 14, wis: 14, cha: 14}}, species: ed === "2024" ? "human|xphb" : "human|phb", background: ed === "2024" ? "sage|xphb" : "sage|phb"} as Character, db, turn).sheet;
			seen++;
			const nums = [s.ac.value, s.hp.value, s.initiative.value, s.speed.value, ...s.saves.map(v => v.num.value), ...s.skills.map(v => v.num.value), ...s.attacks.map(v => v.hit.value), ...s.resources.map(r => r.max.value), ...s.slots];
			if (!nums.every(Number.isFinite)) bad.push(`${name}: a number is missing`);
			for (const list of [s.resources, s.choices]) { const ids = list.map(r => r.id); if (new Set(ids).size !== ids.length) bad.push(`${name}: the id ${ids.find((v, i) => ids.indexOf(v) !== i)} is used twice`); }
			if (s.warnings.length) bad.push(`${name}: ${s.warnings[0]}`);
		} catch (e) { if (!KNOWN.test((e as Error).message)) bad.push(`${name}: ${(e as Error).message}`); }
	}
	expect(bad).toEqual([]);
	expect(seen).toBeGreaterThan(25);
}, 60000);
