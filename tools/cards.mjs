// Turns every class, species and background card at a mixed table: is all text on it, is the picture still big enough, did it load?
// node tools/cards.mjs [width] [height]     (needs "npm run dev")
import {chromium} from "@playwright/test";
const [w = "1366", h = "768"] = process.argv.slice(2);
const browser = await chromium.launch({channel: "msedge"});
const p = await browser.newPage({viewport: {width: Number(w), height: Number(h)}});
const bad = new Set(), seen = new Set();
await p.goto(process.env.DOH_URL || "http://localhost:5317/");
await p.click(".new");
await p.locator(".plate").last().click();
const plate = () => p.locator(".plate").last();
for (let i = 0; i < 12; i++) {
	await p.waitForTimeout(500);
	const title = (await p.locator("h1").first().innerText()).trim();
	if (/^Choose a (class|species|background)$/.test(title)) {
		const mix = p.locator("button", {hasText: /older printings|other edition|put away/i});
		if (await mix.count()) { await mix.first().click(); await p.waitForTimeout(400); }
		// The fan holds five cards at a time, so every third step shows them all
		for (let k = 0, still = 0; k < 90 && still < 6; k++) {
			const now = await p.evaluate(() => [...document.querySelectorAll(".card:not(.back)")].map(c => {
				const words = c.querySelector(".words-side"), img = c.querySelector("img");
				return {name: c.querySelector("h3").textContent, full: words.scrollHeight > words.clientHeight + 2, share: img ? img.offsetHeight / c.offsetHeight : 1, lost: !!img && img.complete && !img.naturalWidth};
			}));
			const before = seen.size;
			for (const c of now) { seen.add(`${title} ${c.name}`); if (c.full) bad.add(`${c.name}: too full`); if (c.share < .4) bad.add(`${c.name}: picture only ${Math.round(c.share * 100)}% of the card`); if (c.lost) bad.add(`${c.name}: picture missing`); }
			still = seen.size === before ? still + 1 : 0;
			for (let j = 0; j < 3; j++) await p.keyboard.press("ArrowRight");
			await p.waitForTimeout(60);
		}
		if (/background/.test(title)) break;
	}
	const field = p.locator(".seek input");
	if (await plate().isDisabled()) { const row = p.locator(".row[aria-pressed=false]:not(.off)").first(); if (await row.count()) await row.click(); }
	else await plate().click();
	void field;
}
console.log(`${seen.size} cards at ${w}×${h}, ${bad.size} with trouble`);
for (const b of bad) console.log(`  ${b}`);
if (bad.size) process.exitCode = 1;
await browser.close();
