// Takes the pictures the README and the guide show, from the running interface, and paints the banner out of the program's own cards and textures.
//   node tools/showcase.mjs             all of them, into docs/images (needs the interface running)
//   node tools/showcase.mjs banner dice     only these
// Screens with a lot of book text stay out: the repository shows the program, not the books.
import fs from "node:fs";
import {chromium} from "@playwright/test";
import {PLACES} from "../ui/src/lib/places.ts";

const out = "docs/images", url = process.env.DOH_URL || "http://localhost:5317/", only = process.argv.slice(2);
fs.mkdirSync(out, {recursive: true});
const heroes = ["ysolde", "brannoch", "tamsin"].map(n => JSON.parse(fs.readFileSync(`tests/heroes/${n}.json`, "utf8")));
const browser = await chromium.launch({channel: "msedge", args: ["--ignore-gpu-blocklist", "--use-angle=d3d11", "--enable-gpu"]});

async function table (place = "tavern", size = {width: 1440, height: 860}) {
	const p = await (await browser.newContext({viewport: size})).newPage();
	p.setDefaultTimeout(9000);
	await p.goto(url); await p.waitForSelector(".new", {timeout: 40000});
	await p.evaluate(l => { for (const c of l) localStorage.setItem(`deck-of-heroes:hero:${c.id}`, JSON.stringify(c)); }, heroes);
	await p.goto(url); await p.waitForSelector(".new", {timeout: 40000});
	await move(p, place);
	return {p, open: async who => { await p.locator(".wrap .hero", {hasText: who}).click(); await p.waitForTimeout(600); }, tab: async t => { await p.locator("nav button", {hasText: t}).first().click(); await p.waitForTimeout(500); }};
}
async function move (p, place) {
	await p.evaluate(x => { document.documentElement.dataset.place = document.querySelector(".app").dataset.place = x; }, place);
	await p.evaluate(() => document.fonts.ready); await p.waitForTimeout(400);
}
const shot = async (p, name, quality = 86) => { await p.waitForTimeout(500); await p.screenshot({path: `${out}/${name}.jpg`, type: "jpeg", quality}); console.log(name, Math.round(fs.statSync(`${out}/${name}.jpg`).size / 1024), "KB"); };

const CARDS = ["class-druid", "class-paladin", "class-wizard", "species-dragonborn", "class-barbarian"];
/** Cards in a fan, as if held in a hand. */
const fan = (cards, wide, spread) => cards.map((c, i) => { const k = i - (cards.length - 1) / 2; return `<i style="width:${wide}px;height:${wide * 1.42}px;transform:translate(-50%,-50%) rotate(${k * 9}deg) translate(${k * spread}px,${Math.abs(k) * 7 - 6}px);background-image:url(/art/${c}.webp)"></i>`; }).join("");
/** Paints a page of its own over the running one, so that its letters and textures are at hand. */
const paint = (p, html, css) => p.evaluate(([h, c]) => {
	const e = document.createElement("div"); e.id = "show"; e.dataset.place = "tavern"; e.innerHTML = `<style>#show { position: fixed; inset: 0; z-index: 9999; overflow: hidden; background: var(--tex-table) center / 900px; font-family: var(--text); color: var(--chalk); } #show::before { content: ""; position: absolute; inset: 0; background: var(--light); } ${c}</style>${h}`;
	document.body.append(e);
}, [html, css]);
const HAND = `#show .hand { position: absolute; } #show i { position: absolute; background-size: cover; background-position: center 20%; border: 7px solid #1a0f08; outline: 2px solid var(--brass); outline-offset: -5px; border-radius: 13px; box-shadow: 0 18px 34px rgb(0 0 0 / .6); }
	#show h1 { font: 700 var(--big)/.95 var(--title); margin: 0; background: linear-gradient(178deg, #f8e9bd 8%, #d9b566 48%, #a47a33 86%); -webkit-background-clip: text; color: transparent; filter: drop-shadow(0 3px 2px rgb(0 0 0 / .8)); padding-bottom: .12em; white-space: nowrap; }
	#show p { margin: 0; color: var(--chalk); text-shadow: 0 2px 4px #000; } #show hr { border: 0; height: 2px; background: linear-gradient(90deg, var(--brass), transparent); } #show .words { position: absolute; }`;

const jobs = {
	async banner () {
		const {p} = await table("tavern", {width: 1600, height: 560});
		await paint(p, `<div class="words" style="left:92px;top:158px;width:900px"><h1>Deck of Heroes</h1><hr style="margin:14px 0 20px;width:640px"><p style="font-size:33px;font-style:italic;line-height:1.35">Build a hero card by card at a candle-lit table.<br>Then take them out to play.</p></div><div class="hand" style="left:1262px;top:262px">${fan(CARDS, 222, 80)}</div>`, `${HAND} #show { --big: 118px; }`);
		await p.evaluate(() => Promise.all([...document.querySelectorAll("#show i")].map(i => { const m = new Image(); m.src = i.style.backgroundImage.slice(5, -2); return m.decode(); })));
		await shot(p, "banner", 90);
	},
	async social () {
		const {p} = await table("tavern", {width: 1280, height: 640});
		await paint(p, `<div class="hand" style="left:640px;top:232px">${fan(CARDS, 190, 84)}</div><div class="words" style="left:0;right:0;top:438px;text-align:center"><h1>Deck of Heroes</h1><p style="font-size:28px;font-style:italic;margin-top:6px">Build a hero card by card at a candle-lit table</p></div>`, `${HAND} #show { --big: 96px; }`);
		await p.waitForTimeout(500); await shot(p, "social", 90);
	},
	async table () { const {p} = await table(); await shot(p, "table"); },
	async deck () { const {p} = await table(); await p.locator(".new").click(); await p.locator(".plate").last().click(); await p.waitForTimeout(900); await shot(p, "deck"); },
	async sheet () { const {p, open} = await table(); await open("Ysolde"); await shot(p, "sheet"); },
	async sum () { const {p, open} = await table(); await open("Ysolde"); await p.locator(".big .tap").first().click(); await shot(p, "override"); },
	async play () { const {p, open} = await table(); await open("Ysolde"); await p.getByRole("button", {name: /start playing/i}).first().click(); await p.waitForTimeout(700); await shot(p, "play"); },
	async hand () { const {p, open, tab} = await table(); await open("Ysolde"); await tab("Gear"); await p.getByRole("button", {name: "a proficiency"}).click(); await shot(p, "handout"); },
	async grimoire () { const {p, tab} = await table(); await tab("Grimoire"); await p.waitForFunction(() => !/Opening the books/.test(document.body.innerText), null, {timeout: 60000}); await shot(p, "grimoire"); },
	async dice () {
		const {p} = await table(), box = p.locator(".dicebox"), press = n => p.getByRole("button", {name: n, exact: true}).first().click();
		await press("Roll dice"); await box.locator(".here").waitFor({timeout: 30000});
		for (const d of ["d4", "d6", "d6", "d8", "d10", "d12"]) await press(`Take a ${d}`);
		await press("Roll"); await box.locator(".told strong").waitFor({timeout: 30000}); await p.waitForTimeout(3500);
		await shot(p, "dice", 90);
	},
	async places () {
		const {p} = await table("tavern", {width: 1440, height: 860}), pics = [];
		await p.locator(".new").click(); await p.locator(".plate").last().click(); await p.waitForTimeout(800);
		for (const x of PLACES) { await move(p, x.id); pics.push([x.name, x.say, (await p.screenshot({type: "jpeg", quality: 92})).toString("base64")]); }
		await move(p, "tavern"); await p.setViewportSize({width: 1600, height: 1010});
		await paint(p, `<div class="all">${pics.map(([n, s, d]) => `<figure><img src="data:image/jpeg;base64,${d}"><figcaption>${n}<small>${s}</small></figcaption></figure>`).join("")}</div>`, `#show .all { position: absolute; inset: 26px 34px; display: grid; grid-template-columns: repeat(4, 1fr); gap: 20px 22px; align-content: center; } #show figure { margin: 0; } #show img { width: 100%; display: block; border: 2px solid var(--brass-dark); border-radius: 6px; box-shadow: 0 10px 22px rgb(0 0 0 / .6); } #show figcaption { font: 700 25px/1.2 var(--title); color: var(--brass-light); text-align: center; padding-top: 9px; } #show small { display: block; font: italic 16.5px/1.3 var(--text); color: var(--chalk-soft); }`);
		await p.setViewportSize({width: 1600, height: 700}); await shot(p, "places", 88);
	},
};
// The dice want the graphics card for themselves
const names = Object.keys(jobs).filter(k => !only.length || only.includes(k)), run = k => jobs[k]().catch(e => { console.log(`BAD ${k}: ${e.message.split("\n").slice(0, 3).join(" ")}`); process.exitCode = 1; });
for (let i = 0, l = names.filter(k => k !== "dice"); i < l.length; i += 4) await Promise.all(l.slice(i, i + 4).map(run));
if (names.includes("dice")) await run("dice");
await browser.close();
