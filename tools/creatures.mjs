// Opens heroes that bring creatures, and a sidekick from its first card to its sheet. Takes pictures and reports what looks wrong.
// node tools/creatures.mjs <folder>     (needs the interface running)
import fs from "node:fs";
import path from "node:path";
import {chromium} from "@playwright/test";
import {look} from "./look.mjs";
const [out = "build/walks/creatures"] = process.argv.slice(2);
const url = process.env.DOH_URL || "http://localhost:5317/";
fs.rmSync(out, {recursive: true, force: true});
fs.mkdirSync(out, {recursive: true});
const levels = (cls, n) => Array.from({length: n}, () => ({cls}));
const hero = (id, name, edition, lv, picks = {}, more = {}) => ({v: 1, id, name, edition, created: "2026-01-01", updated: "2026-01-01", levels: lv, abilities: {method: "array", scores: {str: 8, dex: 14, con: 13, int: 12, wis: 15, cha: 10}}, picks, gear: [], details: {}, sealed: ["hero", "level", "shop"], ...more});
const heroes = [
	hero("a", "Druid", "2024", levels("druid|xphb", 9), {"druid|xphb:subclass": ["moon|druid|xphb|xphb"], "druid|xphb:L2:wild shape:forms": ["wolf|xmm", "brown bear|xmm", "giant spider|xmm"], "druid|xphb:spells": ["summon beast|xphb", "conjure animals|xphb"]}, {species: "elf|xphb", extras: ["reward:charm of heroism|dmg"]}),
	hero("b", "Ranger", "2014", levels("ranger|phb", 5), {"ranger|phb:subclass": ["beast master|ranger|phb|phb"], "ranger|phb:beast master|ranger|phb|phb:L3:ranger's companion:beast": ["wolf|mm"]}, {species: "human|phb"}),
	hero("c", "Warlock", "2024", levels("warlock|xphb", 5), {"warlock|xphb:eldritch invocations": ["pact of the chain|xphb"], "familiar:form": ["imp|xmm"]}, {species: "tiefling|xphb"}),
	hero("d", "Old druid", "2014", levels("druid|phb", 4), {}, {species: "dwarf|phb"}),
];
const trouble = [];
const say = (ok, what) => { console.log(`${ok ? "ok  " : "BAD "} ${what}`); if (!ok) process.exitCode = 1; };
const browser = await chromium.launch({channel: "msedge"});
async function page (name) {
	const c = await browser.newContext({viewport: {width: 1366, height: 768}});
	await c.addInitScript(l => { for (const h of l) if (!localStorage.getItem(`deck-of-heroes:hero:${h.id}`)) localStorage.setItem(`deck-of-heroes:hero:${h.id}`, JSON.stringify(h)); }, heroes);
	const p = await c.newPage();
	p.on("console", m => { if (m.type() === "error" && !/404/.test(m.text())) trouble.push(`${name}: ${m.text()}`); });
	p.on("pageerror", e => trouble.push(`${name}: ${e.stack ?? e.message}`));
	await p.goto(url);
	await p.waitForSelector(".new", {timeout: 30000});
	let n = 0;
	return {p, shot: async what => { await p.waitForTimeout(350); for (const b of await look(p)) trouble.push(`${name} ${what}: ${b}`); await p.screenshot({path: path.join(out, `${name}-${n++} ${what}.png`)}); }};
}
const open = async (p, name) => { await p.locator(".hero", {hasText: name}).first().click(); await p.waitForSelector(".screen .book"); };
const tab = (p, name) => p.locator("nav button", {hasText: name}).click();
const right = p => p.locator(".leaf.right");

const jobs = {
	async druid () {
		const {p, shot} = await page("druid");
		await open(p, "Druid"); await tab(p, "Companions"); await shot("list");
		const text = await right(p).innerText();
		say(/Wolf/.test(text) && /Bestial Spirit/.test(text), "Druid: shapes and summoned spirits are listed");
		await p.locator("summary", {hasText: "Bestial Spirit (Land)"}).click(); await shot("spirit");
		const hp = async () => (await right(p).locator("details[open] dd").nth(1).innerText()).trim();
		const low = await hp();
		await p.getByRole("button", {name: "Higher slot"}).click();
		say(low === "30" && await hp() === "35", `Druid: a higher spell slot raises the spirit's Hit Points (${low}, ${await hp()})`);
		await p.locator("summary", {hasText: "Bestial Spirit (Land)"}).click();
		await p.locator("summary", {hasText: "Brown Bear"}).click(); await shot("bear");
		await right(p).locator("details[open] .tap").first().click();
		await p.getByRole("button", {name: "DM override"}).click();
		await p.getByRole("button", {name: "One more"}).click(); await shot("bear changed");
		await p.locator(".ends .words", {hasText: "Close"}).last().click();
		await tab(p, "Features");
		say(/Brown bear: Armor Class: \+1/i.test(await right(p).innerText()), "Druid: the DM's change to the bear is listed");
		await tab(p, "Companions");
		await p.locator(".pick .link").first().click(); await shot("choose forms");
	},
	async ranger () {
		const {p, shot} = await page("ranger");
		await open(p, "Ranger"); await tab(p, "Companions");
		await p.locator("summary", {hasText: "Wolf"}).click(); await shot("wolf");
		say(/16/.test(await right(p).locator("details[open] dd").first().innerText()), "Ranger: the wolf's Armor Class counts the Proficiency Bonus");
	},
	async warlock () {
		const {p, shot} = await page("warlock");
		await open(p, "Warlock"); await tab(p, "Companions");
		await p.locator("summary", {hasText: "Imp"}).click(); await shot("imp");
		await p.locator(".pick .link").first().click(); await p.waitForTimeout(400); await shot("choose familiar");
	},
	async gifts () {
		const {p, shot} = await page("gifts");
		await open(p, "Old druid"); await tab(p, "Features");
		await p.getByRole("button", {name: "Add something your DM gave you"}).click(); await shot("kinds");
		await p.locator(".kind").first().click(); await shot("charms");
		await p.locator(".find").fill("lukcy"); await p.waitForTimeout(400); await shot("search");
		await p.locator(".row", {hasText: /^Lucky/}).first().click();
		await p.locator(".plate", {hasText: "Done"}).click();
		say(/Given by your DM\s+Lucky/.test(await right(p).innerText()), "Gifts: a mistyped feat is found and given");
		await shot("given");
		await tab(p, "Gear");
		await p.getByRole("button", {name: "a proficiency"}).click(); await shot("training");
		await p.locator(".row", {hasText: /^Longsword/}).first().click();
		await p.locator(".kind", {hasText: "Weapons, armor and gear"}).click(); await p.locator(".row", {hasText: /^Longsword/}).last().click();
		await p.locator(".find").fill("clock of protecton"); await p.waitForTimeout(400); await p.locator(".row", {hasText: /^Cloak of Protection/}).first().click(); await shot("hand out gear");
		await p.locator(".plate", {hasText: "Done"}).click(); await p.waitForTimeout(300);
		const pack = await right(p).innerText();
		say(/Longsword\s/.test(pack.split("Training")[0]) && /Cloak of Protection/.test(pack), "Gifts: a longsword and a cloak lie in the pack");
		say(/Weapons\.[^\n]*Longsword/.test(pack.split("Training")[1]), "Gifts: trained with the longsword");
		await shot("handed out");
	},
	async sidekick () {
		const {p, shot} = await page("sidekick");
		const plate = () => p.locator(".plate").last();
		await p.click(".new"); await p.keyboard.press("ArrowRight"); await p.waitForTimeout(300); await plate().click(); await p.waitForTimeout(400);
		await p.locator(".seek input").fill("warrior sidekick"); await p.locator(".seek input").press("Enter"); await p.waitForTimeout(500); await shot("card");
		await plate().click(); await p.waitForTimeout(600); await shot("creature");
		await p.locator(".find").fill("wolf"); await p.waitForTimeout(500);
		await p.locator(".row .name", {hasText: /^Wolf$/}).first().click(); await shot("wolf");
		await plate().click(); await p.waitForTimeout(500);
		for (let i = 0; i < 4; i++) await p.getByRole("button", {name: "One level higher"}).click();
		await shot("level");
		const seen = [];
		for (let i = 0; i < 30; i++) {
			const t = (await p.locator("h1").first().innerText()).trim();
			if (/^Who is this/.test(t)) break;
			seen.push(t); await shot(t.replace(/[^\w ]/g, ""));
			const later = p.getByRole("button", {name: "Decide later"});
			if (await later.count()) await later.first().click(); else await plate().click();
			await p.waitForTimeout(450);
		}
		say(!seen.some(t => /species|background|ability scores/i.test(t)), `Sidekick: only its own choices are asked (${seen.join(", ")})`);
		await plate().click(); await p.waitForTimeout(1100); await shot("sheet");
		const t = await p.locator(".screen .book").innerText();
		say(/Wolf Warrior Sidekick 5/.test(t) && /\b35\b/.test(t), "Sidekick: the sheet shows a level 5 wolf with 35 Hit Points");
		await p.locator(".foot .plate").click(); await p.waitForTimeout(500); await shot("level up");
	},
};
const only = process.argv[3]?.split(",");
await Promise.all(Object.entries(jobs).filter(([k]) => !only || only.includes(k)).map(([k, f]) => f().catch(e => say(false, `${k} stopped: ${e.message.split("\n").slice(0, 3).join(" ")}`))));
await browser.close();
for (const t of new Set(trouble)) console.log("LOOK", t.slice(0, 260));
if (trouble.length) process.exitCode = 1;
