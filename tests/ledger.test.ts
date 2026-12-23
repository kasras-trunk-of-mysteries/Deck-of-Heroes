// Every entry has a status, every quote is in the book, and every permanent-sounding sentence is accounted for.
import {expect, it} from "vitest";
import {audit} from "../tools/audit.ts";

it("the rules ledger accounts for every entry, quote and sentence", async () => {
	const r = await audit();
	expect(r.problems).toEqual([]);
	expect(r.open).toEqual([]);
});
