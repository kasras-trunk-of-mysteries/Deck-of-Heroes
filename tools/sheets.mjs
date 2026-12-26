// Opens the finished sheet of every class and subclass in a real browser, at low, middle and high levels, turns every page of it, starts a game, casts and rests.
// With DOH_WHAT=choices it visits every decision screen of every subclass instead, open and answered, and then those of the next level.
// Any mistake while drawing, any page the net had to catch, and any "undefined" that can be read ends in exit code 1.
// It once stayed hidden that three cantrips stopped the sheet below level 5, because only level 20 had been looked at.
//   node tools/sheets.mjs            all of them, on eight pages side by side
//   node tools/sheets.mjs wizard     only those with this word in them
//   DOH_PART=1/3 node tools/sheets.mjs     the first third
import {chromium} from "@playwright/test";
import {closed, derive, newCharacter} from "../engine/index.ts";
import {getDb} from "./read-node.ts";

const only = (process.argv[2] ?? "").toLowerCase(), url = process.env.DOH_URL || "http://localhost:5317/", db = await getDb();

/** Answers every open question, differently for each hero, a few times over. */
function rush (char, seed) {
	const c = {...char, picks: {...char.picks}};
	for (let round = 0; round < 6; round++) {
		const open = derive(c, db).choices.filter(x => x.picked.length < x.count);
		if (!open.length) break;
		for (const [i, x] of open.entries()) {
			const free = x.options.filter(o => !o.blocked && !x.picked.includes(o.id)).map(o => o.id), from = free.length ? (seed * 7 + i) % free.length : 0;
			c.picks[x.id] = [...x.picked, ...free.slice(from), ...free.slice(0, from)].slice(0, x.count);
		}
	}
	return c;
}

const choosing = process.env.DOH_WHAT === "choices", heroes = [], species = db.all("species"), backgrounds = db.all("background");
let turn = 0;
for (const edition of ["2014", "2024"]) for (const cls of db.all("class")) {
	if (closed(db, cls, {edition})) continue;
	const make = (level, picks = {}) => {
		const own = l => l.filter(e => !closed(db, e, {edition})), kin = own(species), from = own(backgrounds), n = turn++;
		return {...newCharacter(edition, `t${n}`, "2026-01-01T00:00:00Z"), levels: Array.from({length: level}, () => ({cls: cls._uid})), abilities: {method: "array", scores: {str: 15, dex: 14, con: 13, int: 12, wis: 10, cha: 8}},
			species: kin[n * 5 % kin.length]._uid, background: from[n * 3 % from.length]._uid, picks, sealed: ["hero", "shop"]};
	};
	const add = (level, sub) => {
		const base = make(level), ask = sub && derive(base, db).choices.find(x => x.kind === "subclass");
		if (sub && !ask) return;
		heroes.push({name: `${edition} ${sub ?? cls._uid} level ${level}`, base: {...base, picks: ask ? {[ask.id]: [sub]} : {}}, seed: turn});
	};
	for (const l of choosing ? [1] : [1, 2]) add(l);
	const subs = derive({...make(20), species: undefined, background: undefined}, db).choices.find(x => x.kind === "subclass")?.options.filter(o => !o.blocked) ?? [];
	for (const [i, o] of subs.entries()) for (const l of choosing ? [3 + i * 5 % 17] : [3 + i % 2, 5 + i % 6, 11 + i % 10]) add(l, o.id);
}
const [part, parts] = (process.env.DOH_PART ?? "1/1").split("/").map(Number);
const list = heroes.filter((h, i) => h.name.toLowerCase().includes(only) && i % parts === part - 1), bad = [], start = Date.now();
const b = await chromium.launch({channel: "msedge", args: ["--disable-gpu"]});
let next = 0, pages = 0;
await Promise.all(Array.from({length: 8}, async () => {
	const p = await (await b.newContext({viewport: {width: 1366, height: 768}})).newPage();
	let at = "", said = [];
	p.on("pageerror", e => said.push(e.message.split("\n")[0]));
	p.on("console", m => { if (m.type() === "error" && !/404/.test(m.text())) said.push(m.text().split("\n")[0]); });
	await p.addInitScript(() => performance.setResourceTimingBufferSize(5000));
	await p.goto(url); await p.waitForSelector(".new", {timeout: 60000});
	while (next < list.length) {
		const h = list[next++]; at = h.name; said = [];
		try {
			const r = await p.evaluate(async ([c, choosing, all]) => {
				// The very copy the page uses: after a change to the file the server hands out a second one under another address
				const {game} = await import(performance.getEntriesByType("resource").find(x => x.name.includes("/src/lib/game.svelte.ts")).name), rest = () => new Promise(r => setTimeout(r)), out = [];
				game.still = true;
				const look = where => {
					const t = document.querySelector(".app").innerText;
					if (/The cards got stuck/.test(t)) out.push(`${where}: got stuck, ${/What went wrong: (.*)/.exec(t)?.[1]}`);
					const odd = /.{0,40}(?:\bundefined\b|\bNaN\b|\[object |\{@|\{\{).{0,30}/.exec(t); if (odd) out.push(`${where}: shows "${odd[0]}"`);
				};
				game.take(c); await rest(); let n = 0;
				if (choosing) {
					const visit = async when => { for (const id of game.path.map(s => s.id)) { if (!all && ["class", "species", "background", "shop"].includes(id)) continue; game.go(id); await rest(); look(`${when} ${id}`); n++; } };
					game.edit(); await visit("choosing"); game.stage = "sheet"; await rest();
					if (game.sheet.level < 20) { game.levelUp(); await rest(); await visit("next level:"); }
					game.clear(); await game.toTable(); await rest(); localStorage.clear(); game.heroes = [];
					return {out, n};
				}
				if (game.stage !== "sheet") out.push(`the sheet didn't open, but ${game.stage}`);
				for (const x of [...document.querySelectorAll(".screen nav button")]) { x.click(); await rest(); look(x.textContent); n++; }
				// What is only seen on paper
				const paper = document.querySelector(".print")?.textContent; if (!paper) out.push("nothing to print"); else { const odd = /.{0,40}(?:\bundefined\b|\bNaN\b|\[object |\{@|\{\{).{0,30}/.exec(paper); if (odd) out.push(`on paper: "${odd[0]}"`); }
				game.changing = true; await rest(); look("change a choice"); game.changing = false; await rest(); n++;
				await game.startPlay(); await rest(); look("play"); n++;
				for (const x of ["short", "long", "days"]) { game.resting = x; await rest(); look(`rest: ${x}`); n++; }
				game.resting = null; const spells = game.sheet.spells, few = spells.filter((x, i) => i % Math.ceil(spells.length / 5) === 0);
				for (const spell of few) { game.casting = {spell}; await rest(); look(`casting ${spell.uid}`); n++; }
				game.casting = null; await rest();
				await game.stopPlay(); await rest(); await game.toTable(); await rest(); look("table");
				if (game.stage !== "table") out.push("no way back to the table");
				localStorage.clear(); game.heroes = [];
				return {out, n};
			}, [choosing && h.seed % 2 ? h.base : rush(h.base, h.seed), choosing, h.seed % 12 === 0]);
			pages += r.n; for (const o of r.out) bad.push(`${at}: ${o}`);
		} catch (e) { bad.push(`${at}: ${e.message.split("\n")[0]}`); await p.goto(url); await p.waitForSelector(".new", {timeout: 60000}); }
		for (const s of new Set(said)) bad.push(`${at}: ${s}`);
	}
}));
await b.close();
for (const x of [...new Set(bad)]) console.log(`BAD  ${x}`);
console.log(`sheets: ${list.length} heroes, ${pages} pages, ${bad.length ? `${new Set(bad).size} with trouble` : "all ok"} (${Math.round((Date.now() - start) / 1000)} s)`);
if (bad.length) process.exitCode = 1;
