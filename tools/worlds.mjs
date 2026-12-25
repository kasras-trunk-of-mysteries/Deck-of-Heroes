// The campaign's world: chosen while building, its bonus feats and gifts, and changed again from the finished sheet.
// node tools/worlds.mjs <folder>     (needs the interface running)
import {hero, levels, stage} from "./stage.mjs";
const old = hero({name: "Sturm", edition: "2014", levels: levels("fighter|phb", 4), species: "human|phb", background: "soldier|phb"});
await stage("worlds", [old], async ({p, shot, has, say, button, open, saved}) => {
	await button("New hero", false).click();
	const plate = () => p.locator(".plate").first(), title = () => p.locator("h1").first().innerText();
	await p.keyboard.press("ArrowRight");
	await plate().click();
	await p.locator(".seek input").fill("fighter"); await p.locator(".seek input").press("Enter"); await p.waitForTimeout(450);
	await plate().click();
	await p.waitForTimeout(400);
	if (/seasoned/.test(await title())) await plate().click();
	await p.getByRole("heading", {name: "The world you play in"}).waitFor();
	await shot("ask");
	say(await button("None of these").count() === 1, "nobody has to choose a world");
	await p.getByLabel("Search the list").fill("dragonlanse");
	await p.locator(".row", {hasText: "Dragonlance"}).click();
	await has(p.locator(".leaf.right"), "A bonus feat at level 4", "what Dragonlance brings");
	await has(p.locator(".leaf.right"), "Mage of High Sorcery", "its backgrounds are named");
	await shot("dragonlance");
	await button("Next").click();
	await p.getByRole("heading", {name: "Choose a species"}).waitFor();
	await shot("species");
	await has(p.locator(".slot.front"), "Kender", "the world's own people come first");
	await button("Back").click(); await button("Back").click(); await button("Back").click(); await button("Back to the table").click();
	await open("Sturm");
	await button("Story").click();
	await button("Features").click();
	await p.getByRole("button", {name: "The world you play in"}).click();
	await p.locator(".row", {hasText: "Dragonlance"}).click();
	await button("Next").click();
	await p.waitForTimeout(500);
	await shot("next");
	await button("Back to the table", false).count();
	const c = await saved("h1");
	say(c.picks.world?.[0] === "dragonlance", "the world is saved");
});
