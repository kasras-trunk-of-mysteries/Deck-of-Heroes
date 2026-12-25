// Six scores handed out by the Dungeon Master: typed in, with the bonuses and the sum beside them, at three window sizes.
// node tools/given.mjs <folder>     (needs the interface running)
import fs from "node:fs";
import path from "node:path";
import {chromium} from "@playwright/test";
import {look} from "./look.mjs";
const [out = "build/walks/given"] = process.argv.slice(2);
const url = process.env.DOH_URL || "http://localhost:5317/";
fs.rmSync(out, {recursive: true, force: true});
fs.mkdirSync(out, {recursive: true});
const browser = await chromium.launch({channel: "msedge"});
const trouble = [];
let n = 0;
const say = (ok, what) => { console.log(`${ok ? "ok  " : "BAD "} ${what}`); if (!ok) process.exitCode = 1; };
const hero = (id, name, edition, cls, species, background) => ({v: 1, id, name, edition, created: "2026-01-01", updated: "2026-01-01", levels: [{cls}], species, background, abilities: {method: "array", scores: {str: 15, dex: 14, con: 13, int: 8, wis: 10, cha: 12}, auto: true}, picks: {}, gear: [], details: {}, sealed: ["level"]});
const heroes = [hero("g1", "Given", "2024", "fighter|xphb", "human|xphb", "soldier|xphb"), hero("g2", "Older", "2014", "fighter|phb", "dwarf (mountain)|phb", "soldier|phb")];

for (const [w, h] of [[1366, 768], [1024, 600], [1920, 1080]]) {
	const p = await (await browser.newContext({viewport: {width: w, height: h}})).newPage();
	p.setDefaultTimeout(6000);
	p.on("console", m => { if (m.type() === "error" && !/404/.test(m.text())) trouble.push(m.text()); });
	p.on("pageerror", e => trouble.push(e.stack ?? e.message));
	const at = `${w}x${h}`;
	const shot = async name => { await p.waitForTimeout(380); for (const b of await look(p)) trouble.push(`${at} ${name}: ${b}`); await p.screenshot({path: path.join(out, `${at}-${String(n++).padStart(2, "0")}-${name}.png`)}); };
	const plate = () => p.locator(".plate").last();
	const stone = a => p.locator(".stone", {hasText: a});
	const read = async a => { const s = stone(a), i = s.locator("input"); return [await i.count() ? await i.inputValue() : await s.locator(".score").innerText(), await s.locator(".bonus").innerText(), await s.locator(".sum").innerText(), await s.locator(".mod").innerText()].join(" / "); };
	const is = async (a, want, what) => { const got = await read(a); say(got === want, `${at} ${what}: ${got}${got === want ? "" : `   expected ${want}`}`); };
	const open = async name => { await p.goto(url); await p.waitForSelector(".wrap", {timeout: 30000}); await p.locator(".wrap .hero", {hasText: name}).click(); await p.waitForTimeout(400); for (let i = 0; i < 4 && !await p.locator(".ways").count(); i++) { await p.locator(".seals button", {hasText: "Abilities"}).click(); await p.waitForTimeout(350); } };

	await p.goto(url);
	await p.waitForSelector(".new", {timeout: 20000});
	await p.evaluate(list => { for (const c of list) localStorage.setItem(`deck-of-heroes:hero:${c.id}`, JSON.stringify(c)); }, heroes);
	await open("Given");
	await p.getByRole("button", {name: "From your DM"}).click();
	await p.waitForTimeout(200);
	await shot("empty");
	say(await plate().isDisabled(), `${at} nothing typed yet, so there is no way on`);
	// Numbers and Enter are all it takes
	for (const v of ["17", "12", "16", "9", "13", "11"]) { await p.keyboard.type(v); if (v !== "11") await p.keyboard.press("Enter"); }
	await is("Strength", "17 / + bonus, up next / = 17 / +3", "2024, before the background's points");
	await is("Intelligence", "9 / no bonus / = 9 / −1", "2024, a score the background can't raise");
	await shot("typed");
	await p.keyboard.press("Control+a"); await p.keyboard.type("31");
	await p.waitForTimeout(150);
	say(await plate().isDisabled() && await p.getByText("31 doesn't work: scores go from 1 to 30.").count() === 1, `${at} 31 is refused with a reason`);
	await shot("refused");
	await p.keyboard.press("Control+a"); await p.keyboard.type("11");
	await p.getByRole("button", {name: "Yes, they're in"}).click();
	await is("Strength", "17 / all counted / = 17 / +3", "2024, finished numbers");
	await p.getByRole("button", {name: "No, add them"}).click();
	await p.locator("input.score").last().focus();
	await p.keyboard.press("Enter");
	await p.waitForTimeout(400);
	for (const a of ["Strength", "Strength", "Constitution"]) await p.getByRole("button", {name: `Add a point to ${a}`}).click();
	await is("Strength", "17 / +2 Soldier / = 19 / +4", "2024, with the background's points");
	await is("Constitution", "16 / +1 Soldier / = 17 / +3", "2024, with the background's points");
	await shot("points");
	await p.locator(".seals button", {hasText: "Abilities"}).click(); await p.waitForTimeout(300);
	for (let i = 0; i < 3 && !await p.locator("input.score").count(); i++) { await p.locator(".seals button", {hasText: "Abilities"}).click(); await p.waitForTimeout(300); }
	await is("Strength", "17 / +2 Soldier / = 19 / +4", "back on the first screen");
	await shot("back");

	await open("Older");
	await p.getByRole("button", {name: "From your DM"}).click();
	for (const v of ["17", "12", "16", "9", "13", "11"]) { await p.keyboard.type(v); await p.waitForTimeout(40); if (v !== "11") await p.keyboard.press("Enter"); }
	await is("Strength", "17 / +2 Dwarf (Mountain) / = 19 / +4", "2014, with the species' points");
	await is("Wisdom", "13 / no bonus / = 13 / +1", "2014, nothing on top");
	await shot("older");
	// One undo takes back a whole number, not a digit
	await p.locator("input.score").last().blur();
	await p.keyboard.press("Control+z"); await p.waitForTimeout(150);
	say(await p.locator("input.score").last().inputValue() === "", `${at} undo takes back the last number whole`);
	await p.context().close();
}
await browser.close();
for (const t of [...new Set(trouble)]) console.log("TROUBLE", t);
if (trouble.length) process.exitCode = 1;
console.log(`${n} pictures in ${out}`);
