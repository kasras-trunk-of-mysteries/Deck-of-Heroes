// Clicks through the dice: they can be had on every screen, what they show is what is added up, and they stay as they were left.
// Run it once as it is, where they are painted, and once with DOH_GPU=1, where their light is traced.
import {hero, levels, stage} from "./stage.mjs";

const heroes = [hero({id: "h1", name: "Tamsin", levels: levels("fighter|xphb", 3)})];

await stage("dice", heroes, async ({p, at, shot, say, button, open, first}) => {
	const box = p.locator(".dicebox"), told = box.locator(".told");
	const take = async () => { await button("Roll dice").click(); await box.locator(".here").waitFor({timeout: 20000}); };
	const away = async () => { await button("Put the dice away").click(); await box.waitFor({state: "detached"}); };
	/** Rolls, waits until all lies still, and adds up again what the line says. */
	const roll = async what => {
		await button("Roll").click();
		await told.locator("strong").waitFor({timeout: 16000});
		const sum = Number(await told.locator("strong").innerText()), why = (await told.innerText()).split("\n").slice(1).join(" ").replace(/A natural \S+/, "");
		const parts = why.split("·").map(s => s.trim()).filter(Boolean), added = parts.reduce((a, s) => a + (/^[+−]/.test(s) ? Number(s.replace("−", "-")) : s.replace(/\(not \d+\)/g, "").split(":")[1].split(",").reduce((x, y) => x + Number(y), 0)), 0);
		say(!parts.length || added === sum, `${at} ${what}: ${sum} is the sum of "${why.trim()}"`);
		return {sum, why};
	};

	// Everywhere the same little die in the corner
	await take(); await shot("open"); await away();
	await button("Omniscient Grimoire").click(); await p.waitForSelector(".tome"); await take(); await away();
	say(await p.locator(".tome").isVisible(), `${at} the Grimoire is still open`);
	await button("Heroes").click();
	await p.locator(".new").click(); await p.waitForTimeout(500); await take(); await away();
	await p.goto(p.url()); await p.waitForSelector(".new", {timeout: 30000});
	await open("Tamsin");
	for (const tab of ["My turn", "Features", "Gear", "Campaign", "Story", "Combat"]) { await button(tab).click(); await take(); await p.keyboard.press("Escape"); await box.waitFor({state: "detached"}); }
	say(await button("Combat").isVisible(), `${at} Escape goes back to the sheet`);

	// One d20, then a hand full
	await take();
	let r = await roll("one d20");
	say(r.sum >= 1 && r.sum <= 20 && !r.why.includes(":"), `${at} one die needs no explanation: ${r.sum}`);
	await shot("d20");
	for (const d of ["d4", "d6", "d6", "d8", "d10", "d12", "d100"]) await button(`Take a ${d}`).click();
	await button("One more").click(); await button("One more").click();
	say((await told.innerText()).includes("1d4 + 2d6 + 1d8 + 1d10 + 1d12 + 1d20 + 1d100 +2"), `${at} the hand is named: ${await told.innerText()}`);
	r = await roll("one of each");
	say(/d6: \d, \d/.test(r.why) && r.why.includes("+2"), `${at} each kind is told: ${r.why}`);
	await shot("each");
	await button("Put back a d6").click();
	say((await told.innerText()).includes("1d6"), `${at} one d6 went back`);
	await button("Empty my hand").click();
	say(await button("Roll").isDisabled(), `${at} an empty hand can't roll`);

	// A click must not blur the picture or fill it with grain: an empty spot of the cloth looks the same right after it as when all has settled
	if (process.env.DOH_GPU) {
		const spot = async () => { const b = await box.locator(".tray").boundingBox(), clip = {x: Math.round(b.x + b.width * .2), y: Math.round(b.y + b.height * .68), width: 120, height: 60}; return p.evaluate(async u => { const i = new Image(); i.src = u; await i.decode(); const c = document.createElement("canvas"); c.width = 120; c.height = 60; const g = c.getContext("2d"); g.drawImage(i, 0, 0); return [...g.getImageData(0, 0, 120, 60).data]; }, "data:image/png;base64," + (await p.screenshot({clip})).toString("base64")); };
		await button("Take a d6").click(); await p.waitForTimeout(3000);
		for (const what of ["Take a d6", "One more", "Put back a d6"]) {
			await button(what).click(); await p.waitForTimeout(30); const now = await spot(); await p.waitForTimeout(2500); const then = await spot();
			const off = now.reduce((a, x, i) => a + Math.abs(x - then[i]), 0) / now.length;
			say(off < .3, `${at} no blur after "${what}": off by ${off.toFixed(2)} of 255`);
		}
		await button("Empty my hand").click();
	}

	// Advantage asks for a d20 by itself
	for (const [way, better] of [["Advantage", Math.max], ["Disadvantage", Math.min]]) {
		await box.getByRole("radio", {name: way, exact: true}).click();
		for (let i = 0; i < 2; i++) {
			r = await roll(way);
			const m = /d20: (\d+) \(not (\d+)\)/.exec(r.why);
			say(m && r.sum === better(Number(m[1]), Number(m[2])), `${at} ${way}: ${r.why} gives ${r.sum}`);
		}
		await shot(way.toLowerCase());
	}

	// All the dice one can hold
	await button("Empty my hand").click();
	for (let i = 0; i < 40; i++) await button("Take a d6").click();
	say(await button("Take a d6").isDisabled() && await button("Take a d100").isDisabled(), `${at} forty dice are the most`);
	r = await roll("forty d6");
	say(r.sum >= 40 && r.sum <= 240 && r.why.split(",").length === 40, `${at} forty d6 make ${r.sum}`);
	await shot("forty");
	await button("Empty my hand").click(); await button("Take a d20").click();

	// The keyboard alone
	await away(); await take();
	await p.keyboard.press("Enter"); await told.locator("strong").waitFor({timeout: 9000});
	await p.keyboard.press("Tab");
	say(await p.evaluate(() => !!document.activeElement?.closest(".dicebox")), `${at} Tab stays with the dice`);

	// What they are made of is remembered, and so is silence
	const names = await box.locator(".set").evaluateAll(l => l.map(x => x.getAttribute("aria-label")));
	say(names.length === 9, `${at} nine kinds of dice`);
	for (const n of names) { await box.getByRole("radio", {name: n, exact: true}).click(); await p.waitForTimeout(first ? 900 : 200); say((await box.locator(".name").innerText()).includes(n), `${at} ${n}`); if (first) { await roll(n); await p.waitForTimeout(1500); await shot(n.toLowerCase()); } }
	await button("Sound is on").click();
	await away(); await p.waitForTimeout(200);
	await p.goto(p.url()); await p.waitForSelector(".new", {timeout: 30000}); await take();
	say(await box.locator(".name").innerText().then(t => t.includes(names.at(-1))) && await button("Sound is off").isVisible(), `${at} the choice of dice is kept`);
	await away();

	// With animations off the dice simply lie there
	await button("Table rules").click(); await p.getByLabel("Cards slide, dice tumble, candles flicker").uncheck(); await p.keyboard.press("Escape");
	await take(); const since = Date.now(); await button("Roll").click(); await told.locator("strong").waitFor();
	say(Date.now() - since < 1500, `${at} no tumbling when animations are off`);
	say(await box.locator(".tray").getAttribute("data-kind") === (process.env.DOH_GPU ? "traced" : "painted"), `${at} ${await box.locator(".tray").getAttribute("data-kind")}`);
	await away();
});
