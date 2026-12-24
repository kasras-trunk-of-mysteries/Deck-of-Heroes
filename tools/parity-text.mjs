// Compares the words this project shows for every link and marking in the books with what 5etools' own code shows.
// Run: node tools/parity-text.mjs   (needs 5etools' code, see parity.mjs)
import fs from "node:fs";
import path from "node:path";
import {pathToFileURL} from "node:url";
import {plain} from "../engine/index.ts";
import {RULES_DIR} from "./read-node.ts";

const CODE = process.env.DOH_5E_JS || RULES_DIR;
const js = f => import(pathToFileURL(path.join(CODE, f)).href);
process.chdir(RULES_DIR);
await js("node/util.js");
for (const f of ["parser", "utils", "utils-config", "utils-ui", "filter", "filter-spells", "utils-dataloader", "utils-brew", "render", "render-dice"]) await js(`js/${f}.js`);
const {Renderer} = globalThis;

const all = new Map();
(function walk (dir) {
	for (const f of fs.readdirSync(dir, {withFileTypes: true})) {
		const p = path.join(dir, f.name);
		// Left out: the adventure stories, which the exe doesn't hold, and files with blanks that other programs fill in
		if (f.isDirectory()) { if (!/^(adventure|generated)$/.test(f.name)) walk(p); } else if (/\.json$/.test(f.name) && !/^(foundry|converter|makebrew|renderdemo|changelog|template)/.test(f.name)) {
			for (const m of JSON.stringify(JSON.parse(fs.readFileSync(p, "utf8"))).matchAll(/\{@\w+(?: [^{}]*)?\}/g)) all.set(JSON.parse(`"${m[0]}"`), f.name);
		}
	}
})(path.join(RULES_DIR, "data"));

const flat = s => String(s).replace(/<[^>]*>/g, "").replace(/\u00a0/g, " ").replace(/\u2212/g, "-").replace(/\s+/g, " ").trim();
const kinds = new Map();
let bad = 0;
for (const [s, file] of all) {
	let want;
	try { want = flat(Renderer.stripTags(s)); } catch (e) { want = `(5etools stops: ${e.message.slice(0, 60)})`; }
	const got = flat(plain(s));
	if (got === want) continue;
	bad++;
	const k = /\{@(\w+)/.exec(s)[1], had = kinds.get(k) ?? {n: 0, some: []};
	had.n++;
	if (had.some.length < 6) had.some.push(`${s}  ours "${got}"  theirs "${want}"  (${file})`);
	kinds.set(k, had);
}
console.log(`${all.size} different links and markings, ${bad} shown differently`);
for (const [k, {n, some}] of [...kinds].sort((a, b) => b[1].n - a[1].n)) console.log(`\n${k}: ${n}\n  ${some.join("\n  ")}`);
if (bad) process.exitCode = 1;
