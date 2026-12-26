// A hero file that lacks something is filled in; one that is no hero is left out.
import {expect, test} from "vitest";
import {derive, newCharacter, whole} from "../engine/index.ts";
import {getDb} from "../tools/read-node.ts";

test("What a hero file lacks is filled in as for a new hero", async () => {
	const rules = await getDb(), c = whole({id: "hollow", name: "Hollow", picks: null})!;
	expect(c).toMatchObject({name: "Hollow", picks: {}, gear: [], levels: [], details: {}, edition: "2024"});
	expect(derive(c, rules).choices.length).toBeGreaterThan(0);
	const half = whole({id: "x", name: "Mira", edition: "2014", levels: [{cls: "wizard|phb"}]})!;
	expect(derive(half, rules).choices.length).toBeGreaterThan(3);
});
test("A full hero stays exactly as it was, and what is no hero is none", () => {
	const c = {...newCharacter("2014", "a", "2026-01-01"), name: "Orla", coins: 12};
	expect(whole(c)).toEqual(c);
	for (const no of [null, 5, "text", [], {}, {name: "No id"}]) expect(whole(no)).toBeNull();
});
