// Fills in every choice for every subclass at every level.
import {beforeAll, expect, it} from "vitest";
import {missing, type Db} from "../engine/index.ts";
import {getDb} from "../tools/read-node.ts";
import {fighter, fill, SUB} from "./helpers.ts";

let db: Db;
beforeAll(async () => { db = await getDb(); });

for (const name of ["battle master", "champion", "eldritch knight", "psi warrior"]) {
	it(`${name}, levels 1 to 20`, () => {
		for (let level = 1; level <= 20; level++) {
			const {sheet} = fill(fighter(level, {species: "human|xphb", background: "soldier|xphb", picks: {"fighter|xphb:subclass": [SUB(name)]}}), db, level);
			expect(missing(sheet), `${name} ${level}`).toBe(0);
			// Below level 3 the subclass isn't chosen yet, so nothing may be lost either
			expect(sheet.choices.flatMap(c => c.lost.map(l => `${c.id}: ${l.id} ${l.why}`)), `${name} ${level}`).toEqual([]);
		}
	});
}
