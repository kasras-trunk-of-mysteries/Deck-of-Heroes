// Faults that once stopped a page, each clicked through the way it was found, and the net that catches the next one.
import {hero, levels, stage} from "./stage.mjs";

const old = {edition: "2014", species: "human|phb", background: "sage|phb"};
const HEROES = [
	hero({id: "w", name: "Orla", ...old, levels: levels("wizard|phb", 3), picks: {"wizard|phb:subclass": ["chronurgy|wizard|phb|egw"], "wizard|phb:cantrips": ["booming blade|tce", "green-flame blade|tce", "druidcraft|phb"]}}),
	hero({id: "a", name: "Tock", ...old, levels: levels("artificer|tce", 6), picks: {"artificer|tce:infusions": ["replicate magic item|tce>alchemy jug|dmg", "replicate magic item|tce>bag of holding|dmg"]}}),
	hero({id: "b", name: "Bryn", levels: levels("bard|xphb", 5)}),
	hero({id: "s", name: "Pip", ...old, sealed: [], levels: []}),
	hero({id: "k", name: "Shade", ...old, species: "dhampir|vrgr", levels: levels("rogue|phb", 3), picks: {"rogue|phb:subclass": ["soulknife|rogue|phb|tce"]}}),
	// Nothing the program itself would ever save, but a file can be edited by hand
	hero({id: "x", name: "Broken", levels: [null]}),
];
await stage("stuck", HEROES, async ({p, at, shot, has, say, button, open}) => {
	const right = p.locator(".right"), page = async n => { await p.locator(".screen nav button", {hasText: n}).click(); await p.waitForTimeout(120); }, home = async () => { await button("Back to the table").click(); await p.locator(".new").waitFor(); };
	// Three cantrips whose dice only begin at level 5
	await open("Orla");
	await page("My turn");
	await has(right, "1d8 Thunder damage on moving", "Booming Blade before level 5");
	say(!(await right.innerText()).includes("on hit"), `${at} nothing extra on a hit before level 5`);
	await shot("booming blade");
	await button("Start playing").click(); await button("Take a rest").waitFor(); await button("Back to the sheet").click();
	await home();
	// Weapons that a feature makes stand in no list of gear, yet can be tapped
	await open("Shade");
	for (const [name, words] of [["Psychic Blade", "manifest your psionic power as shimmering blades"], ["Vampiric Bite", "Your fanged bite is a natural weapon"]]) { await button(name).click(); await has(p.locator(".over").last(), words, `${name} opens its text`); await shot(name); await button("Close").click(); await p.waitForTimeout(250); }
	await home();
	// The same infusion learned twice
	await open("Tock");
	await page("Features");
	await has(right, "Replicate Magic Item: Alchemy Jug", "the first infusion"); await has(right, "Replicate Magic Item: Bag of Holding", "the same infusion again");
	await shot("infusions");
	await home();
	// A spell from outside the list, beside one of the list
	await open("Bryn");
	await button("Change a choice").click();
	await p.waitForTimeout(250); await p.getByLabel("Search the choices").fill("spells"); await p.locator(".over .row", {hasText: /spells/i}).first().click(); await p.waitForTimeout(250);
	await button("My DM allows more").click();
	await p.getByPlaceholder(/search/i).first().fill("fireball"); await p.waitForTimeout(250);
	await p.getByRole("button", {name: /^Fireball/}).first().click();
	await button("Compare with another").click();
	await has(p.locator(".wide"), "Compare Fireball with", "a spell from outside the list");
	await shot("compare"); await button("Close").click();
	await button("Back to the sheet").click(); await home();
	// The card of a class without a table of core traits
	await open("Pip");
	await p.getByRole("button", {name: /Spellcaster Sidekick/}).first().click(); await p.waitForTimeout(250);
	await button("Read the whole card").click(); await p.waitForTimeout(250);
	say(await p.getByText("The cards got stuck").count() === 0, `${at} the page of a sidekick opens`);
	await shot("sidekick");
});
// Apart from the others, because this one is meant to break: the net must catch it, and the rest of the table must go on
await stage("stuck-net", HEROES, async ({p, at, shot, say, button, open}) => {
	const real = p.listeners("console"), loud = p.listeners("pageerror"); for (const f of real) p.off("console", f); for (const f of loud) p.off("pageerror", f);
	await open("Broken");
	say(await p.getByText("The cards got stuck").count() === 1, `${at} a word stands where the page couldn't be drawn`);
	await shot("net");
	await button("Back to the table").click(); await p.locator(".new").waitFor();
	await open("Orla"); await p.locator(".screen .book").waitFor();
	say(await p.getByText("The cards got stuck").count() === 0, `${at} and the next hero opens as if nothing had happened`);
});
