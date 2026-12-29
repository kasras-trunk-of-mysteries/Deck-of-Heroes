// A hero at the table: game words, looking ahead, comparing, "My turn", damage, dying, casting, rests and earlier versions, at three window sizes.
// node tools/table.mjs <folder>     (needs the interface running)
import fs from "node:fs";
import path from "node:path";
import {chromium} from "@playwright/test";
import {look} from "./look.mjs";
const [out = "build/walks/table"] = process.argv.slice(2);
const url = process.env.DOH_URL || "http://localhost:5317/";
fs.rmSync(out, {recursive: true, force: true});
fs.mkdirSync(out, {recursive: true});
const heroes = fs.readdirSync("tests/heroes").map(f => JSON.parse(fs.readFileSync(`tests/heroes/${f}`, "utf8")));
const wait = ms => new Promise(r => setTimeout(r, ms));

async function sit (hero, width, height) {
	const said = [], browser = await chromium.launch({channel: "msedge"});
	const must = (ok, what) => { if (!ok) said.push(what); };
	try {
		const p = await browser.newPage({viewport: {width, height}});
		p.setDefaultTimeout(9000);
		p.on("console", m => { if (m.type() === "error" && !/404/.test(m.text())) said.push(m.text()); });
		p.on("pageerror", e => said.push(e.stack ?? e.message));
		await p.addInitScript(h => { if (!localStorage.getItem(`deck-of-heroes:hero:${h.id}`)) localStorage.setItem(`deck-of-heroes:hero:${h.id}`, JSON.stringify(h)); }, hero);
		await p.goto(url);
		await p.waitForSelector(".new", {timeout: 30000});
		let n = 0;
		const see = async name => { await wait(330); for (const b of await look(p)) said.push(`${name}: ${b}`); await p.screenshot({path: path.join(out, `${width}-${String(++n).padStart(2, "0")}-${name}.png`)}); };
		const button = (name, exact = true) => p.getByRole("button", {name, exact});
		const page = name => p.locator("nav button", {hasText: name}).click();

		// The deck: a class over twenty levels, then two side by side
		await p.click(".new"); await wait(350); await p.locator(".plate").last().click(); await wait(700);
		await button("Levels 1 to 20").click(); await see("ahead"); await p.keyboard.press("Escape"); await wait(250);
		await button("Compare").click(); await see("compare-with"); await p.locator(".cols button").nth(3).click(); await see("compare"); await p.keyboard.press("Escape"); await wait(250);
		await p.reload(); await p.waitForSelector(".new", {timeout: 30000}); await wait(400);

		// The sheet: a word, and the turn
		await p.locator(".hero", {hasText: hero.name}).first().click(); await p.locator(".screen .book").waitFor(); await wait(300);
		await p.locator(".term", {hasText: "Hit Dice"}).first().click(); await see("word"); await p.keyboard.press("Escape"); await wait(250);
		await page("My turn"); await see("turn");
		must(await p.locator("section h2").count() >= 4, "My turn has fewer than four groups");

		// Playing
		await button("Start playing").click(); await wait(500); await see("play");
		const life = p.locator(".leaf").first(), amount = life.locator("input[type=number]").first();
		const hp = async () => Number(await life.locator(".now b").textContent());
		const type = async (x, what) => { await amount.fill(String(x)); await life.getByRole("button", {name: what, exact: true}).click(); await wait(120); };
		const full = await hp();
		await type(5, "Temporary"); await type(8, "Damage");
		must(await hp() === full - 3, `5 temporary and 8 damage leave ${await hp()} of ${full}`);
		const cast = p.locator(".right .do", {hasText: "cast"});
		if (await cast.count()) { await cast.first().click(); await see("cast"); await p.locator(".ways button:enabled").first().click(); await wait(200); if (await p.locator(".dicebox").count()) { await p.getByRole("button", {name: "Put the dice away"}).click(); await p.locator(".dicebox").waitFor({state: "detached"}); } must(/concentrating|slot|level|free|Cast/i.test(await p.locator(".told").textContent()), "casting said nothing"); }
		const use = p.locator(".right .do", {hasText: "use"});
		if (await use.count()) { await use.first().click(); await wait(150); must(/left/.test(await p.locator(".told").textContent()), "using something said nothing"); }
		await button("none, add one").click(); await see("conditions"); await p.locator(".pick button", {hasText: "Poisoned"}).click(); await wait(150);
		must(await life.locator(".on", {hasText: "Poisoned"}).count() === 1, "Poisoned wasn't added");
		await button("Take a rest").click(); await see("rests"); await p.locator(".ways button").first().click(); await see("short-rest");
		await p.getByRole("button", {name: /^Roll a d/}).first().click(); await wait(150); must(/ = \d+ Hit Point/.test(await p.locator(".over .soft").first().textContent()), "the Hit Die said nothing");
		await p.locator(".end .plate").click(); await wait(250);
		await type(await hp(), "Damage"); must(await hp() === 0, "the hero should be down"); await see("dying");
		await life.getByRole("button", {name: "2 to 9", exact: true}).click(); await life.getByRole("button", {name: "10 to 19", exact: true}).click(); await wait(100);
		must(await life.locator(".saves .full").count() === 2, "one success and one failure should be marked");
		await life.getByRole("button", {name: "20", exact: true}).click(); await wait(100); must(await hp() === 1, "a 20 should give 1 Hit Point");
		await button("Undo").click(); await wait(100); must(await hp() === 0, "undo should take the 20 back"); await type(4, "Healing"); must(await hp() === 4, "healing from 0 should give 4");
		await button("Take a rest").click(); await wait(250); await p.locator(".ways button").nth(1).click(); await see("long-rest"); await p.locator(".end .plate").click(); await wait(250);
		must(await hp() === full, `a Long Rest leaves ${await hp()} of ${full}`);
		must(await life.locator(".marks i:not(.full)").count() <= Math.max(1, Math.floor(hero.levels.length / 2)), "too much is still spent after a Long Rest");
		await page("Rolls"); await see("rolls");
		await button("Look up a word").click(); await p.locator(".over input").fill("grapled"); await see("look-up"); must(/Grappled/.test(await p.locator(".over li").first().textContent()), "\"grapled\" should find Grappled"); await p.keyboard.press("Escape"); await wait(250);

		// What happened is still there after a break, and the hero's choices are untouched
		await type(6, "Damage"); await button("Back to the sheet").click(); await wait(300); await button("Start playing").click(); await wait(400); must(await hp() === full - 6, "the game wasn't remembered");
		const kept = await p.evaluate(id => JSON.parse(localStorage.getItem(`deck-of-heroes:hero:${id}`)), hero.id);
		must(JSON.stringify([kept.levels, kept.picks, kept.abilities, kept.gear]) === JSON.stringify([hero.levels, hero.picks, hero.abilities, hero.gear]), "playing changed the hero");
		await button("Back to the sheet").click(); await wait(300);

		// Earlier versions
		await page("Story"); await p.locator("textarea").first().fill("Owes the ferryman two silver."); await p.locator("textarea").first().blur(); await wait(700);
		await p.getByText("Back to the table").click(); await wait(400);
		await p.locator(".wrap").first().hover(); await p.locator(".wrap .more").first().click(); await p.getByText("Go back to an earlier version").click(); await see("history");
		must(await p.locator(".row", {hasText: "Go back to this"}).count() >= 1, "there is no earlier version");
	} catch (e) { said.push(e.message.slice(0, 600)); } finally { await browser.close(); }
	console.log(said.length ? `BAD  ${hero.name} ${width}x${height}\n${said.join("\n")}` : `ok   ${hero.name} ${width}x${height}`);
	if (said.length) process.exitCode = 1;
}
await Promise.all([sit(heroes[0], 1366, 768), sit(heroes[1], 1024, 600), sit(heroes[2], 1920, 1080)]);
