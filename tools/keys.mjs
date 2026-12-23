// Builds a whole hero without ever touching the mouse, and checks that the focused thing is always visible.
// node tools/keys.mjs     (needs "npm run dev")
import fs from "node:fs";
import {chromium} from "@playwright/test";
const out = "build/walks/keyboard";
fs.mkdirSync(out, {recursive: true});
const browser = await chromium.launch({channel: "msedge"});
const p = await browser.newPage({viewport: {width: 1366, height: 768}});
const trouble = [];
p.on("pageerror", e => trouble.push(e.message));
await p.goto(process.env.DOH_URL || "http://localhost:5317/");
await p.waitForSelector(".new", {timeout: 15000});

/** Tabs onward until something matching is focused. */
async function reach (sel, most = 90) {
	for (let i = 0; i < most; i++) {
		await p.keyboard.press("Tab");
		const at = await p.evaluate(s => {
			const e = document.activeElement;
			if (!e || e === document.body) return {hit: false, plain: true};
			const r = e.getBoundingClientRect(), st = getComputedStyle(e);
			return {hit: e.matches(s), name: (e.getAttribute("aria-label") || e.textContent).trim().slice(0, 40), out: r.width < 1 || r.bottom < 0 || r.top > innerHeight, ring: st.outlineStyle !== "none" || st.boxShadow !== "none" || e.matches("input, textarea")};
		}, sel);
		if (!at.plain && at.out) trouble.push(`Focus went out of sight on "${at.name}"`);
		if (!at.plain && !at.ring) trouble.push(`No sign of focus on "${at.name}"`);
		if (at.hit) return true;
	}
	return false;
}
const title = async () => (await p.locator("h1").first().innerText()).trim();
const ready = () => p.locator(".plate").last().isEnabled();

if (!await reach(".new")) trouble.push("The new-hero card can't be reached");
await p.keyboard.press("Enter");
let screens = 0;
for (let i = 0; i < 60; i++) {
	await p.waitForTimeout(320);
	if (await p.locator(".screen .book").count()) break;
	screens++;
	const t = await title();
	if (i === 3) { await p.keyboard.press("ArrowRight"); await p.waitForTimeout(150); await p.keyboard.press("ArrowLeft"); }
	for (let k = 0; k < 12 && !await ready(); k++) {
		const goal = await p.locator("input.name").count() ? "input.name" : await p.locator('.steps button[aria-label^="Add"]:not([disabled])').count() ? '.steps button[aria-label^="Add"]:not([disabled])' : ".row[aria-pressed=false]";
		if (!await reach(goal)) { trouble.push(`${t}: nothing to choose can be reached`); break; }
		if (goal === "input.name") { await p.keyboard.type("Keya of the Tab"); await p.keyboard.press("Tab"); } else await p.keyboard.press("Space");
		await p.waitForTimeout(60);
	}
	if (!await reach(".plate:not([disabled])")) { trouble.push(`${t}: the main button can't be reached`); break; }
	if (i === 6) await p.screenshot({path: `${out}/focus.png`});
	await p.keyboard.press("Enter");
	if (/Who is/.test(t)) await p.waitForTimeout(900);
}
if (!await p.locator(".screen .book").count()) trouble.push(`Never reached the sheet, stopped at "${await title()}"`);
// The sheet: open a sum, close it, undo, redo
else {
	if (!await reach(".tap")) trouble.push("Numbers on the sheet can't be reached");
	await p.keyboard.press("Enter"); await p.waitForTimeout(300);
	if (!await p.locator("[role=dialog]").count()) trouble.push("Enter doesn't open a sum");
	await p.keyboard.press("Escape"); await p.waitForTimeout(400);
	if (await p.locator("[role=dialog]").count()) trouble.push("Escape doesn't close a sum");
	await p.screenshot({path: `${out}/sheet.png`});
}
await browser.close();
console.log(`${screens} screens by keyboard alone`);
if (trouble.length) { console.log([...new Set(trouble)].join("\n")); process.exitCode = 1; }
