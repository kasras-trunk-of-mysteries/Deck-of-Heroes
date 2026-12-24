// Things nobody has to choose, but everybody should hear of: optional features while building, and the swaps a new level allows.
// node tools/offers.mjs <folder>     (needs the interface running)
import fs from "node:fs";
import path from "node:path";
import {chromium} from "@playwright/test";
import {derive, newCharacter} from "../engine/index.ts";
import {look} from "./look.mjs";
import {getDb} from "./read-node.ts";
const [out = "build/walks/offers"] = process.argv.slice(2);
const url = process.env.DOH_URL || "http://localhost:5317/";
fs.rmSync(out, {recursive: true, force: true});
fs.mkdirSync(out, {recursive: true});
const db = await getDb();

/** Every choice that has to be made, made with the first option that is allowed. */
function hero (id, name, cls, sub, n, more) {
	const c = {...newCharacter("2014", id, "2026-01-01"), name, levels: Array.from({length: n}, () => ({cls})), species: "human|phb", background: "acolyte|phb", abilities: {method: "array", scores: {str: 8, dex: 14, con: 13, int: 10, wis: 12, cha: 15}}, picks: {[`${cls}:subclass`]: [sub]}, sealed: ["level", "shop"], ...more};
	for (let i = 0; i < 80; i++) {
		const open = derive(c, db).choices.find(x => !x.optional && x.picked.length < x.count);
		if (!open) return c;
		c.picks[open.id] = [...open.picked, open.options.find(o => !o.blocked && (open.kind === "points" || !open.picked.includes(o.id))).id];
	}
	throw new Error(`${name} never settled`);
}
const heroes = [hero("a", "Ranger", "ranger|phb", "hunter|ranger|phb|phb", 5, {}), hero("b", "Sorcerer", "sorcerer|phb", "draconic|sorcerer|phb|phb", 11, {sealed: ["level", "shop", "hero"]})];
const optional = derive(heroes[0], db).choices.filter(c => c.optional).map(c => c.title);

const trouble = [];
const say = (ok, what) => { console.log(`${ok ? "ok  " : "BAD "} ${what}`); if (!ok) process.exitCode = 1; };
const browser = await chromium.launch({channel: "msedge"});
async function start (name) {
	const c = await browser.newContext({viewport: {width: 1366, height: 768}});
	await c.addInitScript(l => { for (const h of l) if (!localStorage.getItem(`deck-of-heroes:hero:${h.id}`)) localStorage.setItem(`deck-of-heroes:hero:${h.id}`, JSON.stringify(h)); }, heroes);
	const p = await c.newPage();
	p.setDefaultTimeout(8000);
	p.on("console", m => { if (m.type() === "error" && !/404/.test(m.text())) trouble.push(`${name}: ${m.text()}`); });
	p.on("pageerror", e => trouble.push(`${name}: ${e.stack ?? e.message}`));
	await p.goto(url);
	await p.waitForSelector(".new", {timeout: 30000});
	await p.locator(".hero", {hasText: name}).first().click();
	await p.waitForTimeout(700);
	let n = 0;
	const shot = async what => { await p.waitForTimeout(350); for (const b of await look(p)) trouble.push(`${name} ${what}: ${b}`); await p.screenshot({path: path.join(out, `${name}-${n++}.png`)}); };
	const title = async () => (await p.locator("h1").first().innerText()).trim();
	return {p, shot, title, next: async () => { await p.locator(".plate").last().click(); await p.waitForTimeout(450); }};
}
await Promise.all([
	(async () => {
		const {p, shot, title, next} = await start("Ranger");
		const seen = [];
		for (let i = 0; i < 20; i++) { const t = await title(); if (/^Who is this/.test(t)) break; seen.push(t); await shot(t); await next(); }
		say(optional.length > 1 && optional.every(t => seen.filter(x => x === t).length === 1), `Ranger: every optional choice is offered once (${seen.join(", ")})`);
		await p.getByRole("button", {name: "See the whole sheet"}).click();
		await p.waitForTimeout(400);
		say(!await p.locator(".warn", {hasText: "Still open"}).count(), "Ranger: nothing optional counts as still open");
		await p.locator("nav button", {hasText: "Features"}).click();
		await p.locator("h2", {hasText: "If you like"}).scrollIntoViewIfNeeded();
		await shot("sheet");
		say(await p.getByRole("button", {name: optional[0], exact: true}).count() === 1, "Ranger: the sheet still points at them");
	})(),
	(async () => {
		const {p, shot, title, next} = await start("Sorcerer");
		const known = () => p.evaluate(() => Object.entries(JSON.parse(localStorage.getItem("deck-of-heroes:hero:b")).picks).filter(([k]) => /:spells$/.test(k)).flatMap(([, v]) => v));
		const before = await known();
		await next();
		const seen = [];
		for (let i = 0; i < 12; i++) {
			const t = await title();
			seen.push(t);
			await shot(t);
			if (/^Sorcerer: spells/.test(t)) {
				await p.locator(".stage .row.on").first().click();
				await p.waitForTimeout(150);
				await p.locator(".stage .row:not(.on):not(.off)").nth(1).click();
				await shot(`${t} swapped`);
			}
			if (/^You are now/.test(t)) break;
			if (await p.locator(".plate").last().isDisabled()) { const row = p.locator(".stage .row:not(.on):not(.off)").first(); if (await row.count()) { await row.click(); await p.waitForTimeout(150); } else { await p.getByRole("button", {name: "Decide later"}).click(); await p.waitForTimeout(450); continue; } }
			await next();
		}
		await p.waitForTimeout(600);
		const after = await known();
		say(seen.some(t => /^Sorcerer: spells/.test(t)), `Sorcerer: a new level shows the spell that may be swapped (${seen.join(", ")})`);
		say(after.length === before.length && before.filter(x => !after.includes(x)).length === 1, `Sorcerer: exactly one spell was traded (${before.find(x => !after.includes(x))} for ${after.find(x => !before.includes(x))})`);
	})(),
]);
await browser.close();
if (trouble.length) { console.log([...new Set(trouble)].join("\n")); process.exitCode = 1; }
