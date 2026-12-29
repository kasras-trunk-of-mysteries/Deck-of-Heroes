// The rules ledger audit, over every class, subclass, feature, species, background, feat and option in the data.
// Fails when a quote isn't in the book, a rule does nothing, a field isn't handled, an entry changed since it was read,
// or a sentence that sounds lasting is neither carried out nor marked as read. Such a sentence would be shown on the sheet, in the book's words.
// node tools/audit.ts            check
// node tools/audit.ts --list     also print the open sentences
// node tools/audit.ts --accept   record the current text as reviewed and the open sentences as read. Only after reading every one of them.
import fs from "node:fs";
import path from "node:path";
import {BOOSTS, MOST_HEALED, fingerprint, ledger, openSentences, PLAY_RULES, RULES, textBits, type Edition} from "../engine/index.ts";
import {readKey} from "../engine/ledger/open.ts";
import {openThings} from "../engine/ledger/things.ts";
import {allText, APPLIED, inScope, NO_RULE, statusOf} from "../engine/ledger/scope.ts";
import {packageProblems} from "../engine/ledger/packages.ts";
import type {Rule} from "../engine/derive/build.ts";
import {getDb, readJson} from "./read-node.ts";

const LEDGER = path.resolve(import.meta.dirname, "../engine/ledger/reviewed.json");
const args = new Set(process.argv.slice(2));
const THINGS_FILE = path.resolve(import.meta.dirname, "../engine/ledger/read-things.ts");
const READ_FILE = path.resolve(import.meta.dirname, "../engine/ledger/read.ts");
interface Seen { entries: Record<string, [string, string]> }

export async function audit (): Promise<{problems: string[]; open: string[]; read: string[]; counts: Record<string, number>; total: number; entries: Seen["entries"]; things: {keys: string[]; items: number}}> {
	const db = await getDb();
	const problems: string[] = [], open: string[] = [], read = new Set<string>();
	const counts: Record<string, number> = {};
	const byKey = new Map<string, Rule[]>();
	const books = new Map<string, string>();

	// 0. The rules of playing are quoted from the rulebooks too
	for (const ed of ["2014", "2024"] as Edition[]) {
		const src = ed === "2014" ? "PHB" : "XPHB", book = (await readJson(`book/book-${src.toLowerCase()}.json`)).bookData[0].data;
		const text = [...textBits(book), ...(["condition", "status", "variantrule"] as const).flatMap(k => db.all(k).filter(e => e.source === src).flatMap(e => textBits(e.entries)))].map(b => b.text).join(" ");
		for (const [k, q] of Object.entries(PLAY_RULES[ed])) if (!text.includes(q)) problems.push(`The play rule "${k}" (${ed}) quotes text that isn't in the book: ${q}`);
	}

	// 0b. So is what features add to the dice of a spell
	for (const x of [...BOOSTS, ...MOST_HEALED]) {
		const l = db.all(x.kind).filter(e => e._uid === x.uid || e._uid.startsWith(`${x.uid}|`));
		if (!l.length) problems.push(`Something added to spells comes from "${x.uid}", which isn't in the data`);
		for (const e of l) if (!allText(e).includes(x.quote)) problems.push(`What "${e._uid}" adds to spells quotes text that isn't in the book: ${x.quote}`);
	}

	// 1. Every quote is in the data, word for word, and leads to something
	for (const r of RULES) {
		const key = `${r.kind}:${r.uid}`;
		const swaps = Object.values(r.swaps ?? {}).map(s => s.quote);
		let text: string;
		if (r.book) {
			if (!books.has(r.book)) books.set(r.book, allText(await readJson(r.book.includes("/") ? `${r.book}.json` : `book/book-${r.book}.json`)));
			text = books.get(r.book)!;
		} else {
			const [uid, part] = r.uid.split("#");
			const e = db.get(r.kind, uid);
			if (!e) { problems.push(`Rule for "${key}", which isn't in the data`); continue; }
			if (part && !JSON.stringify(e.entries).toLowerCase().includes(`"name":${JSON.stringify(part)}`)) { problems.push(`Rule for "${key}": no such part`); continue; }
			byKey.set(`${e._kind}:${e._uid}`, [...(byKey.get(`${e._kind}:${e._uid}`) ?? []), r]);
			text = allText(e);
			// Swap rules for a class or subclass are written in its features
			if (swaps.length) text += "\n" + ["classFeature", "subclassFeature"].flatMap(k => db.all(k as "classFeature")).filter(f => JSON.stringify([f.className, f.subclassShortName]).toLowerCase().includes(r.uid.split("|")[0])).map(allText).join("\n");
		}
		if (!r.quotes.length && !r.holds?.length && !swaps.length && !r.quiet && !r.replaces && !r.gear) problems.push(`Rule for "${key}" quotes nothing`);
		// A quote must lead to something, or it would hide a rule nobody carried out
		if (!r.gain && !r.finish && !r.early && !r.study && !r.holds && !r.replaces && !r.uses && !r.swaps && !r.gear && !r.quiet && !r.by && !r.choose && !r.schools) problems.push(`Rule for "${key}" quotes text but does nothing with it`);
		for (const q of [...r.quotes, ...r.holds ?? [], ...swaps]) if (!text.includes(q)) problems.push(`"${key}" quotes text that isn't in the book: ${q}`);
	}

	// 2. Every entry has a status and only known fields; what nothing carries out is listed
	const entries: Seen["entries"] = {};
	for (const e of inScope(db)) {
		const key = `${e._kind}:${e._uid}`;
		const status = statusOf(e, byKey);
		counts[status] = (counts[status] ?? 0) + 1;
		entries[key] = [status, fingerprint(e)];
		for (const f of Object.keys(e)) if (!f.startsWith("_") && !APPLIED.has(f) && !NO_RULE.has(f)) problems.push(`${key}: the field "${f}" isn't handled`);
		if ((e._kind === "background" || e._kind === "class") && e.startingEquipment && e.edition === "one") problems.push(...packageProblems(db, e, byKey.get(key)?.find(r => r.gear)));
		const edition = e.edition === "classic" || e.classSource === "PHB" || e.source === "PHB" ? "phb" : "xphb";
		for (const s of openSentences(e, e.entries, {db, coreSource: edition})) { open.push(`${key}: ${s}`); read.add(readKey(e, s)); }
	}

	// Magic items are too many for a line each, but every sentence in them is looked at the same way
	const things = openThings(db, RULES);
	open.push(...things.open);

	// 3. Nothing changed since it was last read, and no new sentence is open
	const seen: Seen = fs.existsSync(LEDGER) ? JSON.parse(fs.readFileSync(LEDGER, "utf8")) : {entries: {}};
	if (!args.has("--accept")) {
		if (open.length) problems.push(`${open.length} sentences are open. Read them with --list`);
		for (const [k, [, print]] of Object.entries(entries)) if (seen.entries?.[k]?.[1] !== print) problems.push(`${k}: ${seen.entries?.[k] ? "its text changed since it was reviewed" : "not in the ledger yet"}`);
		for (const k of Object.keys(seen.entries ?? {})) if (!entries[k]) problems.push(`${k}: was reviewed, but is gone from the data`);
	}
	return {problems, open, read: [...new Set([...ledger.known, ...read])].sort(), counts, total: Object.keys(entries).length, entries, things};
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(import.meta.filename)) {
	const r = await audit();
	if (args.has("--list")) for (const o of r.open) console.log(`OPEN  ${o}`);
	for (const p of r.problems.slice(0, 40)) console.log(`PROBLEM  ${p}`);
	if (r.problems.length > 40) console.log(`... and ${r.problems.length - 40} more`);
	console.log(`\n${r.things.items} magic items, ${r.things.keys.length} of their sentences read by a person`);
	console.log(`${r.total} entries: ${Object.entries(r.counts).map(([k, n]) => `${n} ${k}`).join(", ")}`);
	console.log(`${RULES.length} hand-written rules, ${RULES.reduce((n, x) => n + x.quotes.length + Object.keys(x.swaps ?? {}).length, 0)} quotes checked`);
	console.log(`${r.open.length} sentences open, ${r.problems.length} problems`);
	if (args.has("--accept") && !r.problems.length) {
		fs.writeFileSync(LEDGER, `${JSON.stringify({entries: r.entries}, null, "\t")}\n`);
		fs.writeFileSync(READ_FILE, fs.readFileSync(READ_FILE, "utf8").replace(/new Set\("[^"]*"/, `new Set("${r.read.join(" ")}"`));
		fs.writeFileSync(THINGS_FILE, fs.readFileSync(THINGS_FILE, "utf8").replace(/new Set\("[^"]*"/, `new Set("${r.things.keys.join(" ")}"`));
		console.log("Recorded as reviewed.");
	}
	process.exitCode = r.problems.length ? 1 : 0;
}
