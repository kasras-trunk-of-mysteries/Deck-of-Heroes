// Every feat, in the first slot that can take it.
import {beforeAll, expect, it} from "vitest";
import {derive, type Db} from "../engine/index.ts";
import {getDb} from "../tools/read-node.ts";
import {fighter, fill, SUB} from "./helpers.ts";

let db: Db;
beforeAll(async () => { db = await getDb(); });

it("every feat can be taken and finished", () => {
	const tried: string[] = [], closed: string[] = [];
	const all = db.all("feat").filter(x => x.source === "XPHB");
	for (const f of all) {
		const open = [["fighter|xphb:L1:fighting style", 1], ["fighter|xphb:L4:ability score improvement", 4], ["fighter|xphb:L19:epic boon", 19]].find(([id, level]) => {
			const c = fighter(level as number, {abilities: {method: "dice", scores: {str: 14, dex: 14, con: 14, int: 14, wis: 14, cha: 14}}, picks: {"fighter|xphb:subclass": [SUB("eldritch knight")]}});
			const o = derive(c, db).choices.find(x => x.id === id)?.options.find(x => x.id === f._uid);
			if (!o || o.blocked) return false;
			const {sheet} = fill({...c, picks: {...c.picks, [id as string]: [f._uid]}}, db, 7);
			expect(sheet.features.some(x => x.uid === f._uid), f.name).toBe(true);
			return true;
		});
		(open ? tried : closed).push(f.name);
	}
	// Magic Initiate is offered as its three spell lists, and two styles belong to Paladins and Rangers
	expect(closed.sort()).toEqual(["Blessed Warrior", "Druidic Warrior", "Magic Initiate"]);
	expect(tried.length + closed.length).toBe(all.length);
});
