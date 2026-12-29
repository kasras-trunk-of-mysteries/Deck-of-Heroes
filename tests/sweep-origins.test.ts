// Every species with every background.
import {beforeAll, expect, it} from "vitest";
import {missing, type Db} from "../engine/index.ts";
import {getDb} from "../tools/read-node.ts";
import {fighter, fill} from "./helpers.ts";

let db: Db;
beforeAll(async () => { db = await getDb(); });

/** One test for each species: all in one ran out of time whenever the computer had other work. */
const species = () => db.all("species").filter(s => s.source === "XPHB" && !s._versionBase), backgrounds = () => db.all("background").filter(s => s.source === "XPHB");
it("there are ten species and sixteen backgrounds", () => { expect([species().length, backgrounds().length]).toEqual([10, 16]); });
it.each(Array.from({length: 10}, (_, i) => i))("species %i with every background", i => {
	const sp = species()[i];
	for (const [j, bg] of backgrounds().entries()) {
		const {sheet} = fill(fighter(5, {species: sp._uid, background: bg._uid}), db, 1 + i * 16 + j);
		expect(missing(sheet), `${sp.name} ${bg.name}`).toBe(0);
	}
});
it("every lineage", () => {
	const kin = db.all("species").filter(s => s.source === "XPHB" && s._versionBase);
	expect(kin.length).toBe(24);
	for (const k of kin) {
		const base = `${k._versionBase.name}|${k._versionBase.source}`.toLowerCase();
		const {sheet} = fill(fighter(5, {species: base, background: "sage|xphb", picks: {"sp:lineage": [k._uid]}}), db, 3);
		expect([missing(sheet), sheet.species!._uid], k.name).toEqual([0, k._uid]);
	}
});
