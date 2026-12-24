// Puts off every single choice, seals the hero, then changes numbers as a Dungeon Master would.
// node tools/later.mjs <folder>     (needs the interface running)
import fs from "node:fs";
import path from "node:path";
import {chromium} from "@playwright/test";
import {look} from "./look.mjs";
const [out = "build/walks/later"] = process.argv.slice(2);
const url = process.env.DOH_URL || "http://localhost:5317/";
fs.rmSync(out, {recursive: true, force: true});
fs.mkdirSync(out, {recursive: true});
const browser = await chromium.launch({channel: "msedge"});
const p = await browser.newPage({viewport: {width: 1366, height: 768}});
const trouble = [];
p.on("console", m => { if (m.type() === "error" && !/404/.test(m.text())) trouble.push(m.text()); });
p.on("pageerror", e => trouble.push(e.stack ?? e.message));
let n = 0;
const shot = async name => { await p.waitForTimeout(400); for (const b of await look(p)) trouble.push(`${name}: ${b}`); await p.screenshot({path: path.join(out, `${String(n++).padStart(2, "0")}-${name.replace(/[^\w ]+/g, "").trim().slice(0, 34)}.png`)}); };
const say = (ok, what) => { console.log(`${ok ? "ok  " : "BAD "} ${what}`); if (!ok) process.exitCode = 1; };
const plate = () => p.locator(".plate").last();
const title = async () => (await p.locator("h1").first().innerText()).trim();
const later = p.getByRole("button", {name: "Decide later"});

/** Skips until the last screen. Returns the screens passed. */
async function skipAll (level = 1) {
	const seen = [];
	for (let i = 0; i < 60; i++) {
		await p.waitForTimeout(330);
		const t = await title();
		if (/^Who is this/.test(t)) return seen;
		seen.push(t);
		if (/^How seasoned/.test(t)) for (let l = 1; l < level; l++) await p.getByRole("button", {name: "One level higher"}).click();
		if (await later.count()) await later.first().click(); else await plate().click();
	}
	return seen;
}
const book = p.locator(".screen .book");
for (const edition of ["2024", "2014"]) {
	await p.goto(url);
	await p.waitForSelector(".new", {timeout: 20000});
	await p.click(".new");
	if (edition === "2014") await p.keyboard.press("ArrowRight");
	await p.waitForTimeout(300);
	await plate().click();
	await p.waitForTimeout(400);
	await shot(`${edition} class`);
	const bare = await skipAll();
	say(bare.length >= 4, `${edition}: an empty hero reaches the end (${bare.join(", ")})`);
	await shot(`${edition} finish empty`);
	await plate().click();
	await p.waitForTimeout(1100);
	say(await book.count() === 1, `${edition}: a hero without any choice opens as a sheet`);
	await shot(`${edition} sheet empty`);
	// Pick up a class later, and put off everything it brings
	await p.locator(".warn .link", {hasText: /^Class$/}).click();
	await p.waitForTimeout(500);
	await p.locator(".seek input").fill("wizard");
	await p.locator(".seek input").press("Enter");
	await p.waitForTimeout(500);
	await plate().click();
	await p.waitForTimeout(500);
	const more = await skipAll(edition === "2014" ? 9 : 7);
	say(new Set(more).size === more.length, `${edition}: no question comes twice`);
	say(more.length > 1, `${edition}: the class's own choices can wait too (${more.join(", ")})`);
	await shot(`${edition} finish`);
	await plate().click();
	await p.waitForTimeout(1100);
	await shot(`${edition} sheet`);
	const warn = await p.locator(".warn").first().innerText();
	say(/Still open: .*Species/.test(warn), `${edition}: the sheet lists what is open`);
	const open = await p.locator(".warn").first().locator(".link").allInnerTexts();
	say(new Set(open).size === open.length, `${edition}: each open choice is listed once (${open.join(", ")})`);
	// The Dungeon Master's word
	const read = async label => Number((await p.getByRole("button", {name: new RegExp(`^${label} -?\\d+, show`)}).first().innerText()).replace("−", "-").replace("+", ""));
	const set = async (label, to) => {
		await p.getByRole("button", {name: new RegExp(`^${label} -?\\d+, show`)}).first().click();
		await p.getByRole("button", {name: "DM override"}).click();
		await p.getByLabel("The number your DM gives").fill(String(to));
		await p.getByLabel("The number your DM gives").press("Tab");
		await shot(`${edition} override ${label}`);
		await p.keyboard.press("Escape");
		await p.waitForTimeout(150);
	};
	const hp = await read("Hit Point maximum");
	await set("Hit Point maximum", hp + 7);
	say(await read("Hit Point maximum") === hp + 7, `${edition}: Hit Points changed from ${hp} to ${hp + 7}`);
	const ac = await read("Armor Class"), dex = await read("Dexterity");
	await set("Dexterity", dex + 4);
	say(await read("Dexterity") === dex + 4 && await read("Armor Class") === ac + 2, `${edition}: Dexterity ${dex} to ${dex + 4} moves Armor Class ${ac} to ${await read("Armor Class")}`);
	await p.locator("nav button", {hasText: "Features"}).click();
	await shot(`${edition} changes`);
	const back = p.getByRole("button", {name: "Back to the rules"});
	say(await back.count() === 2, `${edition}: both changes are listed`);
	await back.first().click(); await back.first().click();
	await p.locator("nav button", {hasText: "Combat"}).click();
	say(await read("Hit Point maximum") === hp && await read("Armor Class") === ac, `${edition}: both go back to the rules`);
	await p.locator(".plate").click();
	await p.waitForTimeout(400);
	await shot(`${edition} level up`);
}
await browser.close();
if (trouble.length) { console.log([...new Set(trouble)].join("\n")); process.exitCode = 1; }
