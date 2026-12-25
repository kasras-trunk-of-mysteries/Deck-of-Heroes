// A Bastion from level 5: choosing its rooms, building with gold, giving orders in a game, and what happens at home.
// node tools/bastion.mjs <folder>     (needs the interface running)
import {hero, levels, stage} from "./stage.mjs";

await stage("bastion", [
	hero({id: "h1", name: "Tamsin", levels: levels("wizard|xphb", 9), background: "sage|xphb", abilities: {method: "array", scores: {str: 8, dex: 13, con: 14, int: 15, wis: 12, cha: 10}}, coins: 900000}),
	hero({id: "h2", name: "Orlo", edition: "2014", levels: levels("fighter|phb", 4)}),
], async ({p, at, shot, has, say, button, open, saved, first}) => {
	const page = p.locator(".right .in"), rest = p.getByRole("dialog", {name: "Rest"});
	await open("Orlo");
	await button("Campaign").click();
	say(!await page.getByText("Bastion").count(), `${at} no Bastion at level 4`);
	await button("Back to the table").click().catch(() => button("Table").click());
	await p.waitForTimeout(300);
	await open("Tamsin");
	await button("Campaign").click();
	await has(page, "From level 5 your hero can have a home of their own", "a Bastion is offered");
	await page.getByRole("button", {name: /Build one, or say/}).click();
	await p.waitForTimeout(350);
	await shot("offer");
	await p.locator(".row", {hasText: "Build one"}).first().click();
	await p.locator(".plate").last().click();
	await p.waitForTimeout(350);
	await shot("cramped");
	const pick = async name => { await p.locator(".row", {hasText: name}).first().click(); await p.waitForTimeout(120); };
	const next = async () => { await p.locator(".plate").last().click(); await p.waitForTimeout(350); };
	await pick("Bedroom"); await next();
	await pick("Kitchen"); await next();
	await shot("special");
	await p.locator(".find").first().fill("barak");
	await pick("Barrack");
	await p.locator(".find").first().fill("");
	await pick("Arcane Study");
	await next();
	await p.locator(".find").first().fill("smity");
	await pick("Smithy");
	await p.locator(".find").first().fill("training");
	await pick("Training Area");
	await next();
	await shot("trainer");
	const c = await saved("h1");
	say(JSON.stringify(c.picks["bastion:L5"]) === JSON.stringify(["barrack|xdmg", "arcane study|xdmg"]), `${at} rooms are saved: ${JSON.stringify(c.picks)}`);
	await p.goto(p.url());
	await p.waitForSelector(".new");
	await open("Tamsin");
	await button("Campaign").click();
	await p.getByLabel("Its name").fill("The Rusty Flagon");
	await page.locator("summary", {hasText: "Barrack"}).click();
	await p.waitForTimeout(200);
	await shot("campaign");
	await page.getByRole("button", {name: "Enlarge it to Vast"}).first().click();
	await p.waitForTimeout(250);
	await has(page.locator("summary", {hasText: "Barrack"}), "Vast", "a special room grows at once");
	await page.getByRole("button", {name: "Add a basic room"}).click();
	await p.getByLabel("Which room").selectOption({label: "Courtyard"});
	await p.getByRole("button", {name: "Build it for 500 GP, 20 days"}).click();
	await p.waitForTimeout(250);
	await has(page, "still being built, 20 days", "building takes its time");
	await p.waitForSelector(".word", {state: "detached", timeout: 15000}).catch(() => {});
	await shot("building");

	// A game: orders, days, what came of them
	await button("Start playing").click();
	await p.waitForTimeout(500);
	await p.waitForSelector(".word", {state: "detached", timeout: 15000}).catch(() => {});
	await has(p.locator(".leaf").first(), "Purse", "the purse is at hand");
	await p.getByLabel("Gold pieces").fill("25");
	await p.getByRole("button", {name: "Take out"}).click();
	await button("Take a rest").click();
	await rest.getByRole("button", {name: /Days between adventures/}).click();
	await p.waitForTimeout(300);
	await has(rest, "The Rusty Flagon", "the page of days has the Bastion");
	await p.getByLabel("Order for Barrack").selectOption({label: "Recruit: Bastion Defenders"});
	await p.getByLabel("Order for Arcane Study").selectOption({label: "Craft: Book"});
	await p.waitForTimeout(200);
	await shot("orders");
	await rest.getByRole("button", {name: "Let 7 days pass for 10 GP"}).click();
	await p.waitForTimeout(300);
	await has(rest, "Barrack: Bastion Defenders", "the work is finished after 7 days");
	await shot("finished");
	await rest.getByRole("button", {name: /join your Bastion/}).click();
	await p.waitForTimeout(200);
	await has(rest, "Bastion Defenders", "they live there now");
	await rest.getByRole("button", {name: "Done with this"}).first().click();
	// Away: the whole Bastion is only kept running, and something may happen
	await rest.getByText("Only keep it running").click();
	await rest.getByRole("button", {name: "Let 7 days pass"}).click();
	await p.waitForTimeout(300);
	await p.getByLabel("What happened").selectOption("Attack");
	await p.waitForTimeout(200);
	await has(rest, "Roll the attack: 6d6", "an attack is rolled with six dice");
	await shot("attack");
	await rest.getByRole("button", {name: /Roll the attack/}).click();
	await p.waitForTimeout(250);
	say(!await p.getByLabel("What happened").count(), `${at} the attack is over`);
	await rest.getByText("Only keep it running").click().catch(() => {});
	await rest.getByRole("button", {name: "Let 7 days pass"}).click();
	await p.waitForTimeout(250);
	await p.getByLabel("What happened").selectOption("Guest");
	await p.waitForTimeout(200);
	await rest.getByRole("button", {name: "Roll 1d4"}).click();
	await shot("guest");
	await rest.getByRole("button", {name: "Done with this"}).first().click();
	const packed = p.getByLabel("Put something in your pack");
	say(!await packed.count(), `${at} nothing to pack is left over`);
	await rest.getByRole("button", {name: "Close"}).click();
	await p.waitForTimeout(600);
	const s = await saved("h1");
	say(s.purse === -3500, `${at} 25 and 10 GP went out: ${s.purse}`);
	say(!s.bastion.built.some(x => x.days === 20) && s.bastion.built.some(x => !x.days || x.days < 20), `${at} building went on: ${JSON.stringify(s.bastion.built)}`);
	// Everything can be undone, gold too
	for (let i = 0; i < 12; i++) if (await button("Undo").isEnabled()) await button("Undo").click();
	await p.waitForTimeout(600);
	say(!(await saved("h1")).purse, `${at} undo gives the gold back`);
	if (first) await shot("play");
});
