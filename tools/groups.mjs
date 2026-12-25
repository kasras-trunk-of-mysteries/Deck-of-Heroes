// Belonging to something: joining, renown going up and down, what a step asks, a faction of one's own.
// node tools/groups.mjs <folder>     (needs the interface running)
import {hero, stage} from "./stage.mjs";

await stage("groups", [
	hero({id: "h1", name: "Tamsin", picks: {world: ["faerun"]}}),
	hero({id: "h2", name: "Orlo", background: "house cannith heir|efa", sealed: ["level"], levels: [{cls: "wizard|xphb"}]}),
], async ({p, at, shot, has, say, button, open, saved, first}) => {
	const page = p.locator(".right .in"), search = p.getByLabel("Search everything"), plate = () => p.locator(".over .plate").last();
	await open("Tamsin");
	await button("Campaign").click();
	await has(page, "Forgotten Realms", "the world is named");
	await has(page, "Nobody yet", "nobody joined yet");
	await shot("empty");
	await button("Join a faction, guild, god or patron").click();
	const list = p.locator(".list");
	await has(list, "From your world: Forgotten Realms", "the hero's own world comes first");
	await shot("join");
	// Half a word and a slip of the finger are enough
	await search.fill("harpr");
	await p.locator(".row", {hasText: "Forgotten Realms: Heroes of Faer"}).filter({hasText: "Harpers"}).first().click();
	await p.waitForTimeout(200);
	await has(p.locator(".leaf.right").last(), "Renown 10", "the steps are read on the right");
	await shot("harpers");
	await search.fill("documancer");
	await p.locator(".row", {hasText: "Documancer"}).first().click();
	await plate().click();
	await p.waitForTimeout(250);
	await has(page, "Harpers", "joined"); await has(page, "Documancer", "a company position too");
	await shot("joined");
	const more = p.getByLabel("Renown with Harpers: more");
	for (let i = 0; i < 9; i++) await more.click();
	say(!await page.locator("summary span", {hasText: /^Renown 10$/}).count(), `${at} 9 is not 10`);
	await more.click();
	await p.waitForTimeout(200);
	await has(page, "Renown 10", "step reached at 10");
	await has(p.locator("body"), "Harpers: Renown 10.", "a new step is told");
	await shot("ten");
	await p.getByRole("button", {name: "Choose now"}).click();
	await p.waitForTimeout(350);
	await has(p.locator("body"), "Harper persona", "the persona is asked for");
	await p.getByRole("button", {name: /^Roll 1?d8$/}).click();
	await p.waitForTimeout(150);
	await has(p.locator("body"), "You rolled", "the table is rolled on");
	await shot("rolled");
	say(await p.locator(".row.on").count() === 1, `${at} the roll takes one line`);
	await p.waitForTimeout(500);
	await p.reload(); await p.waitForSelector(".new", {timeout: 30000});
	await open("Tamsin");
	await button("Campaign").click();
	const c = await saved("h1");
	say(c.groups.find(g => g.uid === "harpers|frhof").score === 10 && c.groups.length === 2, `${at} the score is saved`);
	await p.locator("summary", {hasText: "Renown 10"}).first().click(); await p.waitForTimeout(150);
	await has(page, "Yours", "the persona stands with its step");
	await shot("page");
	// What a step hands out goes straight into the pack
	await p.locator("summary", {hasText: "Harper Kit"}).first().click(); await p.waitForTimeout(150);
	await p.locator("section", {hasText: "Harpers"}).locator(".entry .ref, .entry button").first().click(); await p.waitForTimeout(300);
	await shot("paper");
	await p.getByRole("button", {name: "Put it in your pack"}).click(); await p.waitForTimeout(500);
	say((await saved("h1")).gear.length === 1, `${at} the kit is in the pack`);
	// Leaving, and thinking better of it
	await p.locator("section", {hasText: "Documancer"}).getByRole("button", {name: "Leave"}).click(); await p.waitForTimeout(150);
	say(await page.locator("section").count() === 1, `${at} left`);
	await p.getByRole("button", {name: "Undo this"}).click(); await p.waitForTimeout(150);
	say(await page.locator("section").count() === 2, `${at} and back`);
	// One of their own
	await button("Join a faction, guild, god or patron").click();
	await search.fill("Lamplighters of Suzail");
	await p.waitForTimeout(150);
	await p.getByRole("button", {name: /yourself$/}).first().click();
	await p.waitForTimeout(250);
	const form = p.getByRole("dialog", {name: "Make a group"});
	await form.getByText("Add a step").click();
	await form.getByLabel("Name of this part").fill("A Bed in Every Town");
	await form.locator(".part input[type=number]").first().fill("5"); await form.locator(".part input[type=number]").first().blur();
	await form.getByLabel("What does this part do?").fill("Any lamplighter gives you a bed for the night.");
	await shot("own");
	await has(form, "Renown 5+: A Bed in Every Town", "the own step is read on the right");
	await p.locator(".under .plate").click(); await p.waitForTimeout(250);
	await p.locator(".over .plate").last().click(); await p.waitForTimeout(250);
	await has(page, "Lamplighters of Suzail", "their own group stands on the page");
	for (let i = 0; i < 5; i++) await p.getByLabel("Renown with Lamplighters of Suzail: more").click();
	await p.waitForTimeout(150);
	await has(p.locator("section", {hasText: "Lamplighters"}), "Renown 5+: A Bed in Every Town", "and its step is reached");
	await p.locator("section", {hasText: "Lamplighters"}).last().evaluate(e => e.scrollIntoView({block: "start"}));
	await p.locator(".word").waitFor({state: "detached", timeout: 12000}).catch(() => {});
	await shot("own-page");
	await button("Back to the table").click(); await p.waitForTimeout(400);
	// Before a hero is finished it is offered at the end, and the background points the way
	await open("Orlo");
	for (let i = 0; i < 4 && !await p.getByText("Who is this hero?").count(); i++) { await p.locator(".seals button", {hasText: "Name"}).click(); await p.waitForTimeout(300); }
	await p.getByRole("button", {name: "Does your hero belong to a faction, guild or patron?"}).click();
	await has(p.locator(".list"), "Your hero's story points here House Cannith", "an heir of House Cannith is led to it");
	await p.locator(".row", {hasText: "House Cannith"}).first().click();
	await plate().click(); await p.waitForTimeout(200);
	await has(p.locator("body"), "Belongs to: House Cannith", "named at the end");
	await shot("finish");
	if (first) await has(p.locator("body"), "Still open", "nothing else changed");
});
