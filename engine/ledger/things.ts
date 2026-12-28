// Magic items on the ledger. A sentence that speaks of something the sheet counts must be understood by derive/worn.ts, carried out by a rule, or have been read by a person.
// Only the audit uses this, so none of it goes into the exe.
import type {Db} from "../loader/load.ts";
import type {Ent} from "../loader/copy.ts";
import type {Rule} from "../derive/build.ts";
import {isMagic} from "../derive/magic.ts";
import {itemLines} from "../derive/worn.ts";
import {fingerprint} from "../text.ts";
import {Ledger} from "./open.ts";
import {READ_THINGS} from "./read-things.ts";

/** A +1 Longsword and a +1 Dagger have the same words, so they are read once, under the name of what both were made from. */
export const family = (i: Ent): string => (i.genericVariant ? `${i.genericVariant.name}|${i.genericVariant.source}`.toLowerCase() : i._uid);
export const thingKey = (i: Ent, sentence: string): string => fingerprint(`${family(i)} ${sentence}` as unknown as Ent).slice(0, 10);

export function openThings (db: Db, rules: Iterable<Rule>): {open: string[]; keys: string[]; items: number} {
	const ledger = new Ledger(rules), byUid = new Map<string, Rule>(), open = new Map<string, string>(), known = new Set<string>();
	for (const r of rules) if (r.kind === "item") byUid.set(r.uid, r);
	let items = 0;
	for (const i of db.all("item")) {
		if (!isMagic(i) || !i.entries?.length) continue;
		items++;
		const own = [i._uid, i._like, family(i)].flatMap(u => (u && byUid.get(u) ? [byUid.get(u)!] : [])), quotes = own.flatMap(r => [...r.quotes, ...Object.values(r.swaps ?? {}).map(s => s.quote)]), holds = own.flatMap(r => r.holds ?? []);
		const lines = itemLines(i, {db, coreSource: i.source === "PHB" || i.edition === "classic" ? "phb" : "xphb"});
		const understood = new Set(lines.filter(l => l.effects && (!l.doubt || holds.some(h => l.s.full.includes(h)))).map(l => l.s.full));
		for (const l of lines) {
			if (ledger.settled(i, l.s, quotes, understood, db)) continue;
			const key = thingKey(i, l.s.full);
			if (READ_THINGS.has(key)) known.add(key); else open.set(key, `item:${family(i)}: ${l.s.full}`);
		}
	}
	return {open: [...open.values()], keys: [...known, ...open.keys()].sort(), items};
}
