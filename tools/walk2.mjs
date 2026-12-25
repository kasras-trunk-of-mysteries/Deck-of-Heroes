// Photographs the parts a straight walk misses: reading a card, dice, point buy, the shop, level up, rest swaps, rule notes, printing.
// node tools/walk2.mjs <folder> [width] [height]     (needs the interface running, and a hero file)
import fs from "node:fs";
import path from "node:path";
import {chromium} from "@playwright/test";
import {look} from "./look.mjs";
const [out, w = "1366", h = "768"] = process.argv.slice(2);
const url = process.env.DOH_URL || "http://localhost:5317/";
fs.rmSync(out, {recursive: true, force: true});
fs.mkdirSync(out, {recursive: true});
const browser = await chromium.launch({channel: "msedge"});
const p = await browser.newPage({viewport: {width: Number(w), height: Number(h)}});
p.setDefaultTimeout(5000);
const trouble = [];
p.on("console", m => { if (m.type() === "error" && !/404/.test(m.text())) trouble.push(m.text()); });
p.on("pageerror", e => trouble.push(e.stack ?? e.message));
let n = 0;
const shot = async name => { await p.waitForTimeout(420); for (const b of await look(p)) trouble.push(`${name}: ${b}`); await p.screenshot({path: path.join(out, `${String(n++).padStart(2, "0")}-${name}.png`)}); };
const plate = () => p.locator(".plate").last();
const step = async (name, f) => { try { await f(); await shot(name); } catch (e) { trouble.push(`${name}: ${e.message.split("\n")[0]}`); await shot(`${name}-failed`); } };
const heroes = fs.readdirSync("tests/heroes").map(f => JSON.parse(fs.readFileSync(`tests/heroes/${f}`, "utf8")));

await p.goto(url);
await p.waitForSelector(".new", {timeout: 15000});
await p.evaluate(list => { for (const c of list) localStorage.setItem(`deck-of-heroes:hero:${c.id}`, JSON.stringify(c)); }, heroes);
await p.reload();
await p.waitForSelector(".wrap", {timeout: 15000});
await step("table", async () => {});
await step("table-menu", async () => { await p.locator(".wrap").first().hover(); await p.locator(".wrap .more").first().click(); });
await step("table-rules", async () => { await p.mouse.click(5, 5); await p.getByText("Table rules").first().click(); });
await p.keyboard.press("Escape");
await p.click(".new");
await plate().click();
await step("read-class", async () => { await p.getByText("Read the whole card").click(); });
await p.getByText("Turn the card back").click();
await plate().click(); await p.waitForTimeout(300);
await plate().click(); await p.waitForTimeout(300);
await step("fan-middle", async () => { for (let i = 0; i < 3; i++) await p.keyboard.press("ArrowRight"); });
await step("read-species", async () => { await p.keyboard.press(" "); });
await p.keyboard.press("Escape");
await plate().click(); await p.waitForTimeout(400);
await step("lineage", async () => {});
await p.locator(".seals button", {hasText: "Abilities"}).click();
await step("dice", async () => { await p.getByText("Roll dice").click(); await plate().click(); await p.waitForTimeout(400); });
await step("points", async () => { await p.getByText("Point buy").click(); });
await p.getByText("Back to the table").click({timeout: 500}).catch(() => {});
await p.goto(url);
await p.waitForSelector(".wrap");
await p.locator(".wrap .hero", {hasText: "Ysolde"}).click(); await p.waitForTimeout(400);
await step("note", async () => { await p.locator(".right .link").first().click(); });
await p.keyboard.press("Escape");
await step("feature-open", async () => { await p.locator("nav button", {hasText: "Features"}).click(); await p.locator("summary").nth(1).click(); });
await step("rest", async () => { await p.locator(".link", {hasText: "Change"}).first().click(); });
await p.getByText("Back to the sheet").click(); await p.waitForTimeout(300);
await step("level-hp", async () => { await plate().click(); });
for (let i = 0; i < 6 && !await p.getByText("Back to the sheet").count(); i++) {
	await plate().click(); await p.waitForTimeout(350);
	const title = (await p.locator("h1").first().innerText()).trim().replace(/\W+/g, "-").toLowerCase();
	for (let k = 0; k < 30 && await plate().isDisabled(); k++) { await p.locator(".row[aria-pressed=false]").nth(k).click().catch(() => {}); }
	await step(`level-${title}`, async () => {});
}
await p.goto(url);
await p.waitForSelector(".wrap");
await p.locator(".wrap .hero", {hasText: "Ysolde"}).click(); await p.waitForTimeout(300);
await step("shop", async () => { await p.getByText("Change a choice").click(); await p.getByText("Go through everything again").click(); for (let i = 0; i < 6 && !await p.locator("summary").count(); i++) { await p.locator(".seals button", {hasText: "Gear"}).click(); await p.waitForTimeout(250); } await p.locator("summary").nth(2).click(); await p.locator("details[open] .ware").nth(2).click(); });
await step("portraits", async () => { await p.locator(".seals button", {hasText: "Name"}).click(); await p.getByText("Choose a portrait").click(); });
await p.goto(url);
await p.waitForSelector(".wrap");
await p.locator(".wrap .hero", {hasText: "Ysolde"}).click(); await p.waitForTimeout(300);
await p.emulateMedia({media: "print"});
await p.setViewportSize({width: 718, height: 958});
await p.screenshot({path: path.join(out, "print.png"), fullPage: true});
await p.pdf({path: path.join(out, "print.pdf"), format: "Letter", preferCSSPageSize: false, printBackground: true});
await browser.close();
console.log(`${n} pictures in ${out}`);
if (trouble.length) { console.log([...new Set(trouble)].join("\n").slice(0, 4000)); process.exitCode = 1; }
