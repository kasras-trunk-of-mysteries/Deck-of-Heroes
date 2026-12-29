// Clicks through casting: the dice open with what the spell throws at that slot, for saves, attacks, rays and healing.
// node tools/spelldice.mjs     (needs the interface running)
import {hero, levels, stage} from "./stage.mjs";

/** `DOH_PART=1` to `3`: one hero alone. */
const part = n => !process.env.DOH_PART || process.env.DOH_PART === n;
const mind = {method: "array", scores: {str: 8, dex: 12, con: 13, int: 16, wis: 16, cha: 16}}, done = {sealed: ["hero", "shop", "level"], abilities: mind};
await stage(`spelldice${process.env.DOH_PART ?? ""}`, [
	hero({id: "h1", name: "Ember", levels: levels("wizard|xphb", 7), ...done, gear: [{uid: "spell scroll (level 3)|xdmg", qty: 1, spell: "lightning bolt|xphb"}], picks: {
		"wizard|xphb:subclass": ["evoker|wizard|xphb|xphb"], "wizard|xphb:cantrips": ["fire bolt|xphb", "toll the dead|xphb"],
		"wizard|xphb:book": ["fireball|xphb", "scorching ray|xphb", "magic missile|xphb", "shield|xphb", "detect magic|xphb"], "wizard|xphb:spells": ["fireball|xphb", "scorching ray|xphb", "magic missile|xphb", "shield|xphb", "detect magic|xphb"]}}),
	hero({id: "h2", name: "Balm", levels: levels("cleric|xphb", 5), ...done, picks: {"cleric|xphb:subclass": ["life|cleric|xphb|xphb"], "cleric|xphb:cantrips": ["sacred flame|xphb"], "cleric|xphb:spells": ["healing word|xphb", "guiding bolt|xphb"]}}),
	hero({id: "h3", name: "Pact", levels: levels("warlock|xphb", 5), ...done, picks: {"warlock|xphb:cantrips": ["eldritch blast|xphb"], "warlock|xphb:spells": ["hex|xphb", "hellish rebuke|xphb"], "warlock|xphb:eldritch invocations": ["agonizing blast|xphb>eldritch blast|xphb"]}}),
], async ({p, at, shot, say, button, open}) => {
	const box = p.locator(".dicebox"), told = box.locator(".told"), right = p.locator(".leaf.right"), over = p.locator(".over");
	const words = async () => (await told.innerText()).replace(/\s+/g, " ").trim(), name = async () => (await box.locator(".name").innerText()).replace(/\s+/g, " ");
	const ready = () => box.locator(".here").waitFor({timeout: 20000}), settle = async () => { await told.locator("strong").waitFor({timeout: 20000}); return Number(await told.locator("strong").innerText()); };
	const away = async () => { await button("Put the dice away").click(); await box.waitFor({state: "detached"}); };
	const play = async who => { await open(who); await button("Start playing").click(); await p.waitForTimeout(400); };
	const leave = async () => { await button("Back to the sheet").click(); await p.waitForTimeout(250); await p.getByText("Back to the table").click(); await p.waitForTimeout(350); };
	const cast = async (spell, way) => { await right.getByRole("button", {name: `Cast ${spell}`, exact: true}).first().click(); await p.waitForTimeout(250); await over.locator(".ways button", {hasText: way}).first().click(); };
	const main = box.locator("footer .plate");

	if (part("1")) {
	await play("Ember");
	await shot("turn");
	// 8 + 3 for level 7 + 3
	await cast("Fireball", "Level 3"); await ready();
	say((await words()).includes("8d6") && !(await words()).includes("+"), `${at} Fireball: ${await words()}`);
	say(/^Fireball damage. Dexterity save, DC 14$/.test(await name()), `${at} what it is about: ${await name()}`);
	say(await box.getByRole("checkbox", {name: "Critical Hit"}).count() === 0, `${at} no Critical Hit against a save`);
	await shot("fireball");
	say(await main.innerText() === "Roll the damage", `${at} the main button: ${await main.innerText()}`);
	await main.click(); const burn = await settle();
	say(burn >= 8 && burn <= 48 && (await words()).includes("Fire damage") && (await words()).includes(`On a successful save: ${Math.floor(burn / 2)}`), `${at} ${await words()}`);
	await shot("burnt");
	await button("Roll it again").click(); await settle();
	await main.click(); await box.waitFor({state: "detached"});
	await right.getByRole("button", {name: "Cast Fireball", exact: true}).click(); await p.waitForTimeout(250);
	say(/2 of 3 left/.test(await over.locator(".ways button", {hasText: "Level 3"}).innerText()), `${at} the slot is spent`); await p.keyboard.press("Escape"); await p.waitForTimeout(200);
	await cast("Fireball", "Level 4"); await ready();
	say((await words()).includes("9d6") && (await name()).includes("cast at level 4"), `${at} with a higher slot: ${await name()}, ${await words()}`); await away();
	await cast("Magic Missile", "Level 2"); await ready(); say((await words()).includes("4d4 +4"), `${at} four darts: ${await words()}`); await away();
	await cast("Shield", "Level 1"); await p.waitForTimeout(400); say(await box.count() === 0, `${at} Shield throws nothing`);

	// Without a slot: a Ritual, or what a feature gives for free
	await cast("Detect Magic", "Ritual"); await p.waitForTimeout(400); say(await box.count() === 0 && await over.count() === 0, `${at} a Ritual without dice just happens`);

	// Three rays, one after the other
	await cast("Scorching Ray", "Level 2"); await ready();
	for (let i = 1; i <= 3; i++) {
		say((await name()).includes(`ray ${i} of 3, to hit`) && (await words()).includes("1d20 +6"), `${at} ${await name()}: ${await words()}`);
		if (i === 1) await shot("ray");
		// With nothing to choose, its dice fall at once
		await button("Only the damage").click(); const n = await settle(); say(n >= 2 && n <= 12 && /Fire damage ?d6: \d, \d$/.test(await words()), `${at} its damage: ${await words()}`);
		say(await main.innerText() === (i < 3 ? "Next ray" : "Done"), `${at} after ray ${i}: ${await main.innerText()}`);
		await main.click();
	}
	await box.waitFor({state: "detached"});

	// A cantrip costs nothing: its die lies beside it
	await button("Roll Fire Bolt").click(); await ready(); say((await words()).includes("1d20 +6"), `${at} Fire Bolt: ${await words()}`);
	await main.click(); await settle(); const missed = (await words()).includes("natural 1");
	const crit = (await words()).includes("Critical Hit");
	if (!missed) { await main.click(); await settle(); say((await words()).match(/d10: ([\d, ]+)/)?.[1].split(",").length === (crit ? 4 : 2), `${at} Fire Bolt at level 7${crit ? ", a Critical Hit" : ""}: ${await words()}`); }
	await away();
	await button("Roll Toll the Dead").click(); await ready(); say((await words()).includes("2d8"), `${at} Toll the Dead: ${await words()}`);
	await box.getByRole("radio", {name: /2d12/}).click(); say((await words()).includes("2d12"), `${at} against somebody hurt: ${await words()}`); await shot("toll"); await away();
	// Read from a scroll: the scroll's own save DC, 15 for level 3
	await p.locator(".leaf").first().getByRole("button", {name: "Read it"}).click(); await ready();
	say((await words()).includes("8d6") && (await name()).includes("DC 15"), `${at} a scroll: ${await name()}`); await away();
	await leave();

	}
	if (part("2")) {
	await play("Balm");
	await cast("Healing Word", "Level 2"); await ready();
	// 4d4 + 3, and 2 + 2 from Disciple of Life
	say((await words()).includes("4d4 +7") && await box.getByRole("checkbox", {name: /4 with Disciple of Life/}).getAttribute("aria-checked") === "true", `${at} healing: ${await words()}`);
	say(await main.innerText() === "Roll the healing" && (await name()).includes("healing"), `${at} it heals: ${await name()}`); await shot("heal");
	await main.click(); const back = await settle(); say(back >= 11 && back <= 23 && /Hit Points/.test(await words()) && !/damage/.test(await words()), `${at} ${await words()}`); await shot("healed"); await away();
	await leave();

	}
	if (part("3")) {
	await play("Pact");
	await cast("Hex", "Pact Magic"); await p.waitForTimeout(400); say(await box.count() === 0, `${at} Hex waits for a hit`);
	await button("Roll Hex").click(); await ready(); say((await words()).includes("1d6"), `${at} and then its die is there: ${await words()}`); await away();
	await button("Roll Eldritch Blast").click(); await ready(); say((await name()).includes("beam 1 of 2"), `${at} ${await name()}`);
	await button("Only the damage").click(); say((await words()).includes("1d10 +3"), `${at} with Agonizing Blast: ${await words()}`); await shot("blast");
	await box.getByRole("checkbox", {name: "Critical Hit"}).click(); say((await words()).includes("2d10 +3"), `${at} a Critical Hit: ${await words()}`); await away();
	// Pact Magic makes everything as strong as its slots: level 3
	await cast("Hellish Rebuke", "Pact Magic"); await ready(); say((await words()).includes("4d10"), `${at} Hellish Rebuke: ${await words()}`); await away();
	await leave();
	}
});
