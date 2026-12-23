// Compares this project's loader with 5etools' own code, entry by entry.
// Run: node tools/parity.mjs   (needs the full 5etools release in rules-dev/)
import path from "node:path";
import {pathToFileURL} from "node:url";
import {getDb, RULES_DIR} from "./read-node.ts";

const db = await getDb();

const js = f => import(pathToFileURL(path.join(CODE, f)).href);
// 5etools' own code may lie elsewhere: DOH_5E_JS names the folder that holds js/ and node/
const CODE = process.env.DOH_5E_JS || RULES_DIR;
process.chdir(RULES_DIR);
const ut = await js("node/util.js");
for (const f of ["parser", "utils", "utils-config", "utils-ui", "filter", "filter-spells", "utils-dataloader", "utils-brew", "render", "render-dice", "hist"]) await js(`js/${f}.js`);
ut.patchLoadJson();

const {DataUtil, DataLoader, Renderer} = globalThis;

// Bookkeeping fields that carry no rule
const strip = v => {
	if (Array.isArray(v)) return v.map(strip);
	if (v && typeof v === "object") {
		const out = {};
		for (const k of Object.keys(v).sort()) {
			if (k.startsWith("_") || k === "__prop" || v[k] === undefined) continue;
			out[k] = strip(v[k]);
		}
		return out;
	}
	return v;
};
const diffKeys = (a, b) => [...new Set([...Object.keys(a), ...Object.keys(b)])].filter(k => JSON.stringify(a[k]) !== JSON.stringify(b[k]));

let bad = 0;
function compare (label, mine, theirs, key, {ignore = [], prep = x => x} = {}) {
	const index = new Map();
	for (const e of theirs) if (!index.has(key(e))) index.set(key(e), e);
	const seen = new Set();
	const problems = [];
	const fields = {};
	for (const e of mine) {
		const k = key(e);
		if (seen.has(k)) continue;
		seen.add(k);
		const o = index.get(k);
		if (!o) { problems.push(`only in ours: ${k}`); continue; }
		const [a, b] = [strip(prep(e)), strip(prep(o))];
		for (const i of ignore) { delete a[i]; delete b[i]; }
		const d = diffKeys(a, b);
		for (const x of d) fields[x] = (fields[x] || 0) + 1;
		if (d.length) problems.push(`${k}: ${d.map(x => `${x} ${JSON.stringify(a[x])?.slice(0, 110)} <> ${JSON.stringify(b[x])?.slice(0, 110)}`).join("; ")}`);
	}
	for (const k of index.keys()) if (!seen.has(k)) problems.push(`missing in ours: ${k}`);
	bad += problems.length;
	console.log(`${problems.length ? "DIFF" : "same"}  ${label}: ${seen.size} ours, ${index.size} theirs, ${problems.length} differences`);
	if (problems.length) console.log(`      fields: ${JSON.stringify(fields)}`);
	for (const p of problems.slice(0, 24)) console.log(`      ${p}`);
}

const ns = e => `${e.name}|${e.source}`.toLowerCase();
const withVersions = (prop, list) => list.flatMap(e => [e, ...DataUtil.proxy.getVersions(prop, e)]);

const cls = await DataUtil.class.loadRawJSON();
const scKey = e => `${e.shortName}|${e.className}|${e.classSource}|${e.source}`.toLowerCase();
const cfKey = e => `${e.name}|${e.className}|${e.classSource}|${e.level}|${e.source}`.toLowerCase();
const sfKey = e => `${e.name}|${e.className}|${e.classSource}|${e.subclassShortName}|${e.subclassSource}|${e.level}|${e.source}`.toLowerCase();
compare("classes", db.all("class"), cls.class, ns);
compare("subclasses", db.all("subclass"), cls.subclass, scKey);
compare("class features", db.all("classFeature"), cls.classFeature, cfKey);
compare("subclass features", db.all("subclassFeature"), cls.subclassFeature, sfKey);

const races = withVersions("race", (await DataUtil.race.loadJSON()).race);
// raceName/raceSource only name the parent, which ours keeps as _baseName/_baseSource
compare("species", db.all("species"), races, ns, {ignore: ["raceName", "raceSource"]});
for (const k of ["background", "feat", "optionalfeature", "charoption", "reward", "condition"]) compare(k, db.all(k), withVersions(k, (await DataUtil[k].loadJSON())[k]), ns);
compare("languages", db.all("language"), (await DataUtil.language.loadJSON()).language, ns);

const mon = await DataUtil.monster.pLoadAll();
compare("creatures", db.all("creature"), withVersions("monster", mon), ns);

const spells = await DataLoader.pCacheAndGetAllSite("spell");
const SPELL_LISTS = ["classes", "races", "backgrounds", "feats", "optionalfeatures", "rewards"];
compare("spells", db.all("spell"), spells, ns, {ignore: SPELL_LISTS});
const flatClasses = l => Object.entries(l || {}).flatMap(([src, o]) => Object.keys(o).map(n => `${n}|${src}`)).sort();
const classLists = list => list.map(s => ({
	name: s.name,
	source: s.source,
	list: s._lists ? flatClasses(s._lists.class) : (s.classes?.fromClassList || []).map(c => `${c.name}|${c.source}`).sort(),
	variant: s._lists ? flatClasses(s._lists.classVariant) : (s.classes?.fromClassListVariant || []).map(c => `${c.name}|${c.source}`).sort(),
}));
compare("spell class lists", classLists(db.all("spell")), classLists(spells), ns);

const items = await Renderer.item.pBuildList();
const mergedText = e => ({...e, entries: undefined});
compare("items", db.all("item"), items, ns, {prep: mergedText, ignore: ["variants", "genericVariant", "lootTables", "baseItem", "hasFluffImages", "hasFluff", "additionalSources"]});
const own = new Map(db.all("item").map(e => [ns(e), e]));
let textBad = 0;
for (const i of items) {
	const mine = own.get(ns(i));
	if (!mine) continue;
	const full = JSON.stringify(strip(i._fullEntries || i.entries || []));
	for (const ent of mine.entries || []) if (!full.includes(JSON.stringify(strip(ent)))) { textBad++; if (textBad <= 4) console.log(`      text: ${ns(i)}: ${JSON.stringify(ent).slice(0, 200)}\n        theirs: ${full.slice(0, 260)}`); break; }
}
console.log(`${textBad ? "DIFF" : "same"}  item text: ${textBad} items whose text differs`);
bad += textBad;

console.log(bad ? `\n${bad} differences` : "\nIdentical");
process.exit(bad ? 1 : 0);
