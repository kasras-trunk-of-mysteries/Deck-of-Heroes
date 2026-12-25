// What the smaller click-throughs share: a browser with heroes already on the table, pictures, and a check that nothing is cut off.
import fs from "node:fs";
import path from "node:path";
import {chromium} from "@playwright/test";
import {look} from "./look.mjs";

export const SIZES = [[1366, 768], [1920, 1080], [1024, 700]];
export const hero = (more = {}) => ({v: 1, id: "h1", name: "Tamsin", edition: "2024", created: "2026-01-01", updated: "2026-01-01", levels: [{cls: "fighter|xphb"}], species: "human|xphb", background: "soldier|xphb",
	abilities: {method: "array", scores: {str: 15, dex: 14, con: 13, int: 12, wis: 10, cha: 8}}, picks: {}, gear: [], details: {}, sealed: ["hero", "shop"], ...more});
export const levels = (cls, n) => Array.from({length: n}, () => ({cls}));

/** Runs `walk` at each size, all side by side. Trouble of any kind ends in exit code 1. */
export async function stage (name, heroes, walk, sizes = SIZES) {
	// While writing a new one, a single window is quicker
	if (process.env.DOH_ONE) sizes = sizes.slice(0, 1);
	const out = process.argv[2] ?? `build/walks/${name}`, url = process.env.DOH_URL || "http://localhost:5317/";
	fs.rmSync(out, {recursive: true, force: true});
	fs.mkdirSync(out, {recursive: true});
	// The dice need a graphics card for their light. DOH_GPU=1 lets the browser have it
	const browser = await chromium.launch({channel: "msedge", args: process.env.DOH_GPU ? ["--ignore-gpu-blocklist", "--use-angle=d3d11", "--enable-gpu"] : ["--disable-gpu"]});
	const trouble = [];
	let checks = 0;
	const say = (ok, what) => { checks++; if (!ok) { console.log(`BAD  ${what}`); process.exitCode = 1; } };
	const ends = await Promise.allSettled(sizes.map(async ([w, h]) => {
		const at = `${w}x${h}`, p = await (await browser.newContext({viewport: {width: w, height: h}})).newPage();
		let n = 0;
		p.setDefaultTimeout(6000);
		p.on("console", m => { if (m.type() === "error" && !/404/.test(m.text())) trouble.push(`${at}: ${m.text()}`); });
		p.on("pageerror", e => trouble.push(`${at}: ${e.stack ?? e.message}`));
		const shot = async what => { await p.waitForTimeout(350); for (const b of await look(p)) trouble.push(`${at} ${what}: ${b}`); await p.screenshot({path: path.join(out, `${at}-${String(n++).padStart(2, "0")}-${what}.png`)}); };
		const has = async (where, want, what) => { const t = (await where.innerText()).replace(/\s+/g, " "); say(t.includes(want), `${at} ${what}${t.includes(want) ? "" : `: "${want}" is missing in "${t.slice(0, 400)}"`}`); };
		const button = (name, exact = true) => p.getByRole("button", {name, exact}).first();
		await p.goto(url);
		await p.waitForSelector(".new", {timeout: 30000});
		await p.evaluate(l => { for (const c of l) localStorage.setItem(`deck-of-heroes:hero:${c.id}`, JSON.stringify(c)); }, heroes);
		await p.goto(url);
		await p.waitForSelector(".new", {timeout: 30000});
		const open = async who => { await p.locator(".wrap .hero", {hasText: who}).click(); await p.waitForTimeout(400); };
		const saved = id => p.evaluate(i => JSON.parse(localStorage.getItem(`deck-of-heroes:hero:${i}`)), id);
		try { await walk({p, at, shot, has, say, button, open, saved, first: w === sizes[0][0]}); } catch (e) { await p.screenshot({path: path.join(out, `${at}-stuck.png`)}); throw new Error(`${at}: ${e.message.split("\n").slice(0, 6).join(" ")}`); }
	}));
	await browser.close();
	for (const e of ends) if (e.status === "rejected") trouble.push(e.reason.message);
	for (const t of new Set(trouble)) console.log(`TROUBLE  ${t}`);
	if (trouble.length) process.exitCode = 1;
	console.log(`${name}: ${checks} checks at ${sizes.length} window sizes${process.exitCode ? ", with trouble" : ", all ok"}`);
}
