// Optional rules of a table: switched on under "Table rules", then on the sheet, at the scores, on "My turn" and in a game.
// node tools/optional.mjs <folder>     (needs the interface running)
import {hero, levels, stage} from "./stage.mjs";

await stage("optional", [
	hero({id: "h1", name: "Tamsin", edition: "2014", levels: levels("wizard|phb", 11), species: "human|phb", background: "sage|phb", abilities: {method: "array", scores: {str: 8, dex: 13, con: 14, int: 15, wis: 12, cha: 10}}, picks: {"wizard|phb:book": ["magic missile|phb", "fireball|phb", "disintegrate|phb"], "wizard|phb:spells": ["magic missile|phb", "fireball|phb", "disintegrate|phb"]}}),
	hero({id: "h2", name: "Orlo", edition: "2014", levels: levels("fighter|phb", 5), species: "human|phb", background: "soldier|phb"}),
], async ({p, at, shot, has, say, button, open, saved, first}) => {
	const rules = p.getByRole("dialog", {name: "Table rules"}), page = p.locator(".right .in");
	const flip = async name => { await rules.locator("label", {hasText: name}).first().click(); await p.waitForTimeout(200); };
	const table = async () => { await button("Features").click(); await button("Change the rules your table plays with").click(); await p.waitForTimeout(300); const show = rules.getByRole("button", {name: "Show them"}); if (await show.count()) await show.click(); await p.waitForTimeout(200); };
	const close = async () => { await rules.getByRole("button", {name: "Close"}).click(); await p.waitForTimeout(250); };

	await open("Tamsin");
	await table();
	await has(rules, "They change the sheet", "the optional rules are listed");
	await shot("rules");
	for (const n of ["Spell points", "Hero Points", "Sanity", "Proficiency dice", "Epic heroism", "Healing surges", "Flanking"]) await flip(n);
	await flip("Gritty realism");
	await p.waitForTimeout(900);
	say(!(await saved("h1")).table.rules.includes("rest variants|dmg#epic heroism"), `${at} only one way to rest at a time`);
	await flip("Epic heroism");
	await has(rules, "Your table plays with 7", "it counts them");
	await rules.getByRole("button", {name: "Read"}).first().click();
	await p.waitForTimeout(300);
	await shot("read");
	await p.locator(".ends").getByRole("button", {name: "Close"}).last().click();
	await close();
	await has(p.locator(".leaf").first(), "Sanity", "Sanity is on the sheet");
	await shot("stats");
	await button("Spells").click();
	await p.waitForTimeout(250);
	await has(page, "73 spell points", "spell points on the page of spells");
	await shot("points");
	await button("My turn").click();
	await p.waitForTimeout(250);
	await has(page, "Optional rules you play with", "My turn names the rules to read");

	await button("Start playing").click();
	await p.waitForTimeout(500);
	await has(p.locator("body"), "Spell points", "the pool of points in a game");
	await p.getByLabel("How many Hit Points").fill("30");
	await button("Damage").click();
	await p.waitForTimeout(250);
	await has(p.locator("body"), "Healing surge", "a healing surge is offered");
	await p.getByRole("button", {name: "Roll a d6"}).first().click();
	await p.waitForTimeout(300);
	await p.getByRole("button", {name: "That's enough"}).click();
	await p.waitForTimeout(200);
	await shot("play");
	await button("Take a rest").click();
	const rest = p.getByRole("dialog", {name: "Rest"});
	await has(rest, "At your table: 1 hour", "a Long Rest takes an hour here");
	await rest.getByRole("button", {name: /^Long Rest/}).click();
	await p.waitForTimeout(250);
	await shot("rest");
	await p.keyboard.press("Escape");
	await p.waitForTimeout(250);
	await button("Back to the sheet").click().catch(() => {});
	await p.waitForTimeout(300);
	await button("Back to the table").click().catch(() => button("Table").click());
	await p.waitForTimeout(400);

	// A werewolf, and abilities in place of skills
	await open("Orlo");
	await table();
	await flip("Abilities in place of skills");
	await close();
	await p.waitForTimeout(200);
	await button("Add something your DM gave you").click();
	await p.waitForTimeout(300);
	await p.locator(".find").last().fill("werewolf");
	await p.waitForTimeout(300);
	await shot("curse");
	await p.locator(".row", {hasText: "Werewolf Lycanthropy"}).first().click();
	await p.waitForTimeout(250);
	await p.waitForTimeout(900);
	say((await saved("h2")).extras?.includes("curse:werewolf lycanthropy|mm"), `${at} the curse is on the hero`);
	await p.keyboard.press("Escape");
	await p.waitForTimeout(300);
	await button("Combat").click();
	await p.waitForTimeout(250);
	await shot("werewolf");
	await has(p.locator("body"), "Bite (Wolf or Hybrid Form Only)", "the bite is an attack");
	await button("My turn").click();
	await p.waitForTimeout(250);
	await has(page, "Shapechanger", "changing shape is an action");
	if (first) await shot("turn");
});
