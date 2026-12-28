// The Grimoire as a dealer: a table is rolled on, a deck is drawn from, and dice named in a text are taken into the hand. Then a card is handed to a hero.
//   node tools/draw.mjs     (needs the interface running)
import {hero, levels, stage} from "./stage.mjs";
await stage("draw", [hero({levels: levels("fighter|xphb", 5)})], async ({p, at, shot, say, button, open, first}) => {
	const search = async (what, row) => {
		await p.getByLabel("Search everything").fill(what); await p.waitForTimeout(700);
		await p.locator(".row", {hasText: row}).first().click(); await p.waitForTimeout(600);
		// The page that turns away is a copy of the old one
		await p.waitForFunction(() => !document.querySelector(".turning"), null, {timeout: 6000});
	};
	await button("Omniscient Grimoire").click();
	await p.waitForFunction(() => !/pages are turning/.test(document.body.innerText), null, {timeout: 60000});
	// A dice table
	await search("wild magic surge", /Wild Magic/i);
	const cast = p.locator(".recto .cast button").first();
	say(await cast.count() > 0 && /Roll 1?d100/.test(await cast.innerText()), `${at} a dice table can be rolled on`);
	await cast.click(); await p.waitForTimeout(500);
	const n = Number(/You rolled (\d+)/.exec(await p.locator(".recto .cast").first().innerText())?.[1]), line = await p.locator(".recto .came").first().innerText();
	const [a, b] = /(\d+)(?:[–-](\d+))?/.exec(line).slice(1).map(x => (x === "00" ? 100 : Number(x)));
	say(n >= a && n <= (b || a), `${at} ${n} leads to the line "${line.slice(0, 20)}"`);
	await shot("table");
	// A deck. Cards of the Tarokka deck stay out once they are drawn
	await search("tarokka deck", /Tarokka Deck/);
	const inDeck = async () => Number(/(\d+) cards? in the deck/.exec(await p.locator(".draw").innerText())?.[1]);
	const had = await inDeck();
	await button("Draw a card").click(); await p.waitForTimeout(400); await button("Draw another card").click(); await p.waitForTimeout(400);
	say(had === 54 && await inDeck() === 52, `${at} two cards are out of the deck of ${had}`);
	say((await p.locator(".draw .card h3").innerText()).length > 2 && await p.locator(".draw .before").count() === 1, `${at} the card can be read, and the one before it is named`);
	await shot("deck");
	await button("Shuffle all of them").click(); say(await inDeck() === 54, `${at} shuffled, all are back`);
	// Here they go back by themselves
	await search("deck of many more things", /Deck of Many More Things/);
	{ const all = await inDeck(); await button("Draw a card").click(); await p.waitForTimeout(400); say(all > 40 && await inDeck() >= all - 1, `${at} the magic item can be drawn from, and its cards go back by themselves`); }
	// Dice of a text
	await search("fireball", /^Fireball/);
	await p.locator(".recto .dice", {hasText: "8d6"}).first().click(); await p.waitForTimeout(900);
	const box = p.locator(".dicebox");
	say(/8d6/.test(await box.innerText()), `${at} the dice of Fireball are in the hand`);
	if (first) await shot("dice");
	await p.keyboard.press("Escape"); await p.waitForTimeout(300);
	// The card on a hero
	await button("Heroes").click(); await p.waitForTimeout(400);
	await open("Tamsin");
	await p.locator("nav button", {hasText: "Features"}).click();
	await button("Add something your DM gave you").click(); await p.waitForTimeout(600);
	await p.getByRole("dialog").locator("input").first().fill("giant deck of many more"); await p.waitForTimeout(700);
	await p.getByRole("dialog").getByText("Giant, Deck of Many More Things").first().click(); await p.waitForTimeout(500);
	await shot("handed");
	await p.keyboard.press("Escape"); await p.waitForTimeout(500);
	// Fighter 5 with Constitution 13: 10 + 4 × 6 + 5, and 20 from the card
	await p.locator("nav button", {hasText: "Combat"}).click(); await p.waitForTimeout(300);
	say(/\b59\b/.test(await p.locator(".big").first().innerText()), `${at} the hero has 20 more Hit Points`);
});
