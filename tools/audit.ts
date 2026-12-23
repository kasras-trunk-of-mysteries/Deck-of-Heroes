// The rules ledger audit. Fails when an entry has no status, a quote isn't in the book, a field isn't handled,
// or a sentence sounds like a permanent effect that nothing accounts for.
// node tools/audit.ts            check
// node tools/audit.ts --list     also print sentences still to be accounted for
// node tools/audit.ts --accept   record the current text as reviewed (only after reading what changed)
import fs from "node:fs";
import path from "node:path";
import {fingerprint, RULES} from "../engine/index.ts";
import {fieldSentence} from "../engine/ledger/covered.ts";
import {allText, APPLIED, inScope, linesOf, NO_RULE, soundsPermanent, statusOf} from "../engine/ledger/scope.ts";
import {IN_PLAY} from "../engine/ledger/inplay.ts";
import {packageProblems} from "../engine/ledger/packages.ts";
import type {Rule} from "../engine/derive/build.ts";
import {getDb, readJson} from "./read-node.ts";

const LEDGER = path.resolve(import.meta.dirname, "../engine/ledger/reviewed.json");
const args = new Set(process.argv.slice(2));

export async function audit (): Promise<{problems: string[]; open: string[]; counts: Record<string, number>; total: number; entries: Record<string, [string, string]>}> {
	const db = await getDb();
	const problems: string[] = [];
	const open: string[] = [];
	const counts: Record<string, number> = {};
	const byKey = new Map<string, Rule[]>();
	const quotesFor = new Map<string, string[]>();
	const bookText = new Map<string, string>();

	// 1. Every quote must be in the data, word for word
	for (const r of RULES) {
		const quotes = [...r.quotes, ...Object.values(r.swaps ?? {}).map(s => s.quote)];
		const key = `${r.kind}:${r.uid}`;
		let text: string;
		if (r.book) {
			if (!bookText.has(r.book)) bookText.set(r.book, allText(await readJson(`book/book-${r.book}.json`)));
			text = bookText.get(r.book)!;
		} else {
			const e = r.uid.includes("#") ? db.get(r.kind, r.uid.split("#")[0]) : db.get(r.kind, r.uid);
			if (!e) { problems.push(`Rule for "${key}", which isn't in the data`); continue; }
			const trait = r.uid.split("#")[1];
			if (trait && !e.entries.some((t: any) => t.name?.toLowerCase() === trait)) { problems.push(`Rule for "${key}": no such trait`); continue; }
			byKey.set(`${e._kind}:${e._uid}`, [...(byKey.get(`${e._kind}:${e._uid}`) ?? []), r]);
			text = allText(e);
			// Swap rules for a class or subclass are written in its features
			if (r.swaps) text += "\n" + inScope(db).filter(f => f._kind.endsWith("Feature") && JSON.stringify([f.className, f.subclassShortName]).toLowerCase().includes(r.uid.split("|")[0])).map(allText).join("\n");
			quotesFor.set(`${e._kind}:${e._uid}`, [...(quotesFor.get(`${e._kind}:${e._uid}`) ?? []), ...quotes]);
		}
		if (!quotes.length && !r.quiet && !r.replaces) problems.push(`Rule for "${key}" quotes nothing`);
		// A quote must lead to something, or it would hide a rule nobody carried out
		if (!r.gain && !r.finish && !r.replaces && !r.uses && !r.swaps && !r.gear && !r.quiet && !r.by) problems.push(`Rule for "${key}" quotes text but does nothing with it`);
		for (const q of quotes) if (!text.includes(q)) problems.push(`"${key}" quotes text that isn't in the book: ${q}`);
	}
	const swapQuotes = RULES.flatMap(r => Object.values(r.swaps ?? {}).map(s => s.quote));

	// 2. Every entry has a status, only known fields, and no unexplained permanent effects
	const entries: Record<string, [string, string]> = {};
	const usedInPlay = new Set<string>();
	for (const e of inScope(db)) {
		const key = `${e._kind}:${e._uid}`;
		const status = statusOf(e, byKey);
		counts[status] = (counts[status] ?? 0) + 1;
		entries[key] = [status, fingerprint(e)];
		for (const f of Object.keys(e)) if (!f.startsWith("_") && !APPLIED.has(f) && !NO_RULE.has(f)) problems.push(`${key}: the field "${f}" isn't handled`);
		const base = e._versionBase ? `${e._kind}:${e._versionBase.name}|${e._versionBase.source}`.toLowerCase().replace(/^\w+/, e._kind) : "";
		if (e._kind === "background" || e._kind === "class") problems.push(...packageProblems(db, e, byKey.get(key)?.find(r => r.gear)));
		// "Indomitable" is printed again at each level where it improves
		const same = `classFeature:${[e.name, e.className, e.classSource].join("|").toLowerCase()}|`;
		const twin = e._kind === "classFeature" ? [...quotesFor].filter(([k]) => k.startsWith(same)).flatMap(([, q]) => q) : [];
		const quotes = [...twin, ...(quotesFor.get(key) ?? []), ...(quotesFor.get(base) ?? []), ...swapQuotes];
		for (const {text, head} of linesOf(e)) {
			// Gear lists are compared item by item instead
			if (!soundsPermanent(text) || (e._kind === "background" && head === "Equipment:")) continue;
			if (quotes.some(q => text.includes(q) || q.includes(text))) continue;
			if (fieldSentence(e, text)) continue;
			const why = IN_PLAY.find(([q]) => text.includes(q));
			if (why) { usedInPlay.add(why[0]); continue; }
			open.push(`${key}${head ? ` [${head}]` : ""}: ${text}`);
		}
	}
	for (const [q] of IN_PLAY) if (!usedInPlay.has(q)) problems.push(`"In play" note no longer matches anything: ${q}`);

	// 3. Nothing changed since it was last read
	const seen: Record<string, [string, string]> = fs.existsSync(LEDGER) ? JSON.parse(fs.readFileSync(LEDGER, "utf8")) : {};
	if (!args.has("--accept")) {
		for (const [k, [, print]] of Object.entries(entries)) if (seen[k]?.[1] !== print) problems.push(`${k}: ${seen[k] ? "its text changed since it was reviewed" : "not reviewed yet"}`);
		for (const k of Object.keys(seen)) if (!entries[k]) problems.push(`${k}: was reviewed, but is gone from the data`);
	}
	return {problems, open, counts, total: Object.keys(entries).length, entries};
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(import.meta.filename)) {
	const r = await audit();
	if (args.has("--list")) for (const o of r.open) console.log(`OPEN  ${o}`);
	for (const p of r.problems.slice(0, 60)) console.log(`PROBLEM  ${p}`);
	if (r.problems.length > 60) console.log(`... and ${r.problems.length - 60} more`);
	console.log(`\n${r.total} entries: ${Object.entries(r.counts).map(([k, n]) => `${n} ${k}`).join(", ")}`);
	console.log(`${RULES.length} hand-written rules, ${RULES.reduce((n, x) => n + x.quotes.length + Object.keys(x.swaps ?? {}).length, 0)} quotes checked`);
	console.log(`${r.open.length} sentences unaccounted for, ${r.problems.length} problems`);
	if (args.has("--accept") && !r.open.length && !r.problems.length) {
		fs.writeFileSync(LEDGER, `${JSON.stringify(r.entries, null, "\t")}\n`);
		console.log("Recorded as reviewed.");
	}
	process.exitCode = r.open.length || r.problems.length ? 1 : 0;
}
