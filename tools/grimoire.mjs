// Clicks through the Omniscient Grimoire: searching by name, by half a word, with a slip, by a sentence; every kind; books and adventures; links, areas and the way back.
import {hero, stage} from "./stage.mjs";

await stage("grimoire", [hero()], async ({p, at, shot, has, say, button, first}) => {
	const field = p.getByLabel("Search everything"), left = p.locator(".leaf").first(), right = p.locator(".right"), rows = p.locator(".row");
	const type = async q => { await field.fill(q); await p.waitForTimeout(450); };
	const title = async (want, what) => { await p.waitForTimeout(250); const t = await right.locator("h2").first().innerText(); say(t === want, `${at} ${what}${t === want ? "" : `: "${t}" instead of "${want}"`}`); };
	await shot("table");
	await button("Omniscient Grimoire").click();
	await p.locator(".group").first().waitFor({timeout: 25000});
	say(await field.evaluate(e => e === document.activeElement), `${at} the search is ready for typing`);
	await p.waitForFunction(() => !document.querySelector(".reading"), null, {timeout: 40000});
	await shot("open");
	say(await p.locator(".group").count() === 13, `${at} thirteen kinds of things`);
	await has(right, "69 books and 104 adventures", "it says what is inside");

	await type("fireball");
	await has(rows.first(), "Fireball Level 3 Evocation", "the exact name comes first");
	await field.press("Enter");
	await title("Fireball", "Enter opens the best answer");
	await has(right, "Player's Handbook (2014), page 241", "the page says which book it is from");
	await shot("spell");
	await field.press("ArrowDown"); await p.keyboard.press("ArrowDown"); await p.keyboard.press("Enter");
	await has(right, "Player's Handbook (2024), page 274", "the arrows walk through the answers");
	await type("magic missle");
	await has(rows.first(), "Magic Missile", "a slip is forgiven");
	await has(left, "These come closest", "and it says so");
	await type("tiny ball of bat guano");
	await has(left, "In the text", "words from a text are found");
	await type("solamn");
	await has(left, "In adventures", "adventures stand apart");
	const before = await rows.count();
	await has(left, "They can give a story away", "and are folded away");
	await button("Show them").click();
	say(await rows.count() > before, `${at} until they are asked for`);
	await shot("stories");
	await type("xyzzyq");
	await has(left, "Nothing in any book", "nothing found is said in words");

	// Narrowed to one kind
	await type("red dragon");
	await left.locator(".kinds .words", {hasText: "Creatures"}).click();
	await has(left, "Only Creatures", "one kind alone");
	await rows.filter({hasText: "Adult Red Dragon"}).filter({hasText: "2025"}).first().click();
	await title("Adult Red Dragon", "a creature opens");
	await has(right, "Lair", "with its lair");
	await shot("creature");
	await left.getByRole("button", {name: "Search everything"}).click();
	await field.fill(""); await p.waitForTimeout(300);

	// Every kind has a list, and its first entry opens
	for (const kind of ["Spells", "Creatures", "Items", "Classes", "Species and backgrounds", "Feats and gifts", "Rules", "Gods, groups and tongues", "Traps and vehicles", "Tables and cards", "Recipes and crafts"]) {
		await p.locator(".group", {hasText: kind}).click();
		await p.waitForTimeout(150);
		const name = await rows.nth(3).locator("b").innerText();
		await rows.nth(3).click();
		await p.waitForTimeout(200);
		say((await right.locator("h2").count()) === 1 && name.length > 1, `${at} ${kind}: ${name}`);
		if (first) await shot(kind.split(" ")[0].toLowerCase());
		await left.getByRole("button", {name: "Search everything"}).click();
	}

	// An adventure from cover to page, and its links
	await p.locator(".group", {hasText: "Adventures"}).click();
	await rows.filter({hasText: "Dragonlance: Shadow of the Dragon Queen"}).click();
	await title("Dragonlance: Shadow of the Dragon Queen", "an adventure opens at its contents");
	await has(right, "ask your DM before you read on", "with a word of warning");
	await shot("adventure");
	await right.locator("ol .link", {hasText: "When Home Burns"}).click();
	await right.locator(".way").waitFor();
	await title("Chapter 3: When Home Burns", "a chapter opens");
	await p.waitForTimeout(900);
	await shot("chapter");
	await right.locator(".link", {hasText: /^chapter 2$/}).first().click();
	await title("Preludes", "a link leads to its place in another chapter");
	await button("‹ Back").click();
	await title("Chapter 3: When Home Burns", "and back leads back");
	await right.locator("summary").click();
	await right.locator("details .link").nth(2).click();
	await p.waitForTimeout(400);
	say(await right.locator(".way .link").count() === 2, `${at} a passage shows where it stands`);
	await right.locator(".way .link").first().click();
	await button("Search only in this adventure").click();
	await has(left, "Only Dragonlance: Shadow of the Dragon Queen", "one book can be searched alone");
	await type("kender");
	await has(left, "By name", "and gives its own passages");
	say((await rows.locator("small").allInnerTexts()).every(t => t.includes("Dragon Queen")), `${at} and nothing else`);
	await shot("within");

	// The heroes are where they were, and the Grimoire stays open at its page
	await button("Heroes").click();
	await p.locator(".wrap .hero").first().waitFor();
	await button("Omniscient Grimoire").click();
	await p.waitForTimeout(400);
	say(await field.inputValue() === "kender", `${at} the search is still there`);
});
