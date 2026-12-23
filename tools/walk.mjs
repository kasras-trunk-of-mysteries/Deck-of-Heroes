// Builds a hero by clicking through the real interface and photographs every screen.
// node tools/walk.mjs <folder> [width] [height] [level]     (needs the interface running, see "npm run dev")
import fs from "node:fs";
import path from "node:path";
import {chromium} from "@playwright/test";
import {look} from "./look.mjs";
// EDITION=2014 CLASS="Wizard" SPECIES="Tabaxi" SUBCLASS="Samurai" pick those cards by searching for them
const [out, w = "1366", h = "768", level = "1"] = process.argv.slice(2);
const {EDITION = "2024", CLASS = "Fighter", SPECIES, BACKGROUND, SUBCLASS} = process.env;
const url = process.env.DOH_URL || "http://localhost:5317/";
fs.rmSync(out, {recursive: true, force: true});
fs.mkdirSync(out, {recursive: true});
const browser = await chromium.launch({channel: "msedge"});
const p = await browser.newPage({viewport: {width: Number(w), height: Number(h)}});
const trouble = [];
p.on("console", m => { if (m.type() === "error" && !/404/.test(m.text())) trouble.push(m.text()); });
p.on("pageerror", e => trouble.push(e.stack ?? e.message));
let n = 0;
const shot = async name => { await p.waitForTimeout(420); for (const b of await look(p)) trouble.push(`${name}: ${b}`); await p.screenshot({path: path.join(out, `${String(n++).padStart(2, "0")}-${name.replace(/[^\w-]+/g, "-").toLowerCase()}.png`)}); };
const plate = () => p.locator(".plate").last();

await p.goto(url);
await p.waitForSelector(".new, .opening .plate", {timeout: 15000}).catch(() => {});
if (!await p.locator(".new").count()) { await shot("stuck"); console.log((await p.locator("body").innerText()).slice(0, 600)); console.log(trouble.join("\n").slice(0, 3000)); await browser.close(); process.exit(1); }
await shot("table");
await p.click(".new");
if (EDITION === "2014") await p.keyboard.press("ArrowRight");
await shot("edition");
await plate().click();
/** Finds a card the way a person would: type its name, press Enter. */
const card = async name => {
	const field = p.locator(".seek input");
	if (await field.count()) { await field.fill(name); await p.waitForTimeout(150); await shot(`search ${name}`); await field.press("Enter"); } else await p.locator(".names button", {hasText: name}).first().click();
	await p.waitForTimeout(450);
};
const sheet = p.locator(".screen .book");
for (let i = 0; i < 90; i++) {
	await p.waitForTimeout(300);
	if (await sheet.count()) break;
	const title = (await p.locator("h1").first().innerText()).trim();
	if (/^Choose a class$/.test(title)) await card(CLASS);
	if (SPECIES && /^Choose a species$/.test(title)) await card(SPECIES);
	if (BACKGROUND && /^Choose a background$/.test(title)) await card(BACKGROUND);
	if (SUBCLASS && await p.locator(".hand").count() && /(Subclass|Archetype|Path|College|Domain|Circle|Tradition|Oath|Origin|Patron|Specialist)$/.test(title)) await card(SUBCLASS);
	if (/seasoned/.test(title)) for (let l = 1; l < Number(level); l++) await p.click('[aria-label="One level higher"]');
	// Take the first free options until the main button lights up
	const free = p.locator(".row[aria-pressed=false]:not(.off)");
	let skip = 0;
	for (let k = 0; k < 70 && await plate().isDisabled(); k++) {
		const before = await free.count();
		const point = p.locator('.steps button[aria-label^="Add"]:not([disabled])').first();
		const row = free.nth(skip);
		const name = p.locator("input.name");
		if (await name.count()) { await name.fill("Brannoch the Steady"); await name.blur(); } else if (await point.count()) await point.click();
		else if (await row.count()) { await row.click(); await p.waitForTimeout(30); if (await free.count() >= before) skip++; }
		else { trouble.push(`Stuck at: ${title}`); break; }
		await p.waitForTimeout(40);
	}
	await shot(title);
	if (await plate().isDisabled()) break;
	await plate().click();
	await p.waitForTimeout(/Who is/.test(title) ? 900 : 60);
}
if (await sheet.count()) {
	for (const page of await p.locator("nav button").allInnerTexts()) { await p.locator("nav button", {hasText: page}).click(); await shot(`sheet ${page}`); }
	await p.locator(".tap").nth(4).click();
	await shot("sum");
}
await browser.close();
console.log(`${n} pictures in ${out}`);
if (trouble.length) { console.log([...new Set(trouble)].join("\n")); process.exitCode = 1; }
