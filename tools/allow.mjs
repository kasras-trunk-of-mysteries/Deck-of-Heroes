// The Dungeon Master's word: closed options, picks beyond the list and beyond the number, face-down cards, attunement, and changing one choice from the sheet.
import {hero, levels, stage} from "./stage.mjs";

const wizard = hero({id: "w", name: "Orla", levels: levels("wizard|xphb", 3), background: "sage|xphb", picks: {"wizard|xphb:cantrips": ["light|xphb"]}, gear: [{uid: "holy avenger|xdmg", qty: 1}]});
const mage = hero({id: "m", name: "Serah", edition: "2014", levels: levels("sorcerer|phb", 4), species: "human|phb", background: "mage of high sorcery|dsotdq", picks: {world: ["dragonlance"], "bg:feat:spells": ["lunitari"]}});
await stage("allow", [wizard, mage], async ({p, at, shot, has, say, button, open, saved}) => {
	const list = p.locator(".book .list"), foot = p.locator(".foot"), body = p.locator("body");
	const change = async title => { await button("Change a choice").click(); await p.waitForTimeout(250); await p.getByLabel("Search the choices").fill(title); await p.locator(".over .row", {hasText: title}).first().click(); await p.waitForTimeout(400); };
	const allow = async name => { await p.getByRole("button", {name: `My DM allows ${name}`, exact: true}).click(); await p.waitForTimeout(250); };
	const now = async id => { await p.waitForTimeout(600); return saved(id); };
	const home = async () => { await p.getByText("Back to the table").or(p.getByText("All heroes")).first().click(); await p.waitForTimeout(500); };
	await open("Serah");
	if (await p.getByText("See the whole sheet").count()) await p.getByText("See the whole sheet").click();
	await p.waitForTimeout(400);
	await button("Change a choice").click();
	await shot("choices");
	await p.keyboard.press("Escape");
	await change("Mage of High Sorcery: languages");
	// Draconic is rare in Ansalon: it stands open under a heading of its own, and one tap takes it
	await has(list, "With your DM's permission", "the rare languages are shown");
	await list.locator("button.row", {hasText: "Draconic"}).click();
	await has(foot, "1 more to choose", "one tap takes a language the DM has to allow");
	await shot("draconic");
	await list.locator("button.row", {hasText: "Solamnic"}).click();
	let c = await now("m");
	say(c.picks["bg:language"]?.join() === "Draconic,Solamnic" && c.dm.allow.join() === "bg:language>Draconic", `${at} saved with the DM's word: ${JSON.stringify([c.picks["bg:language"], c.dm])}`);
	// A third one: refused, then given
	await list.locator("button.row", {hasText: "Khur"}).first().click();
	await has(foot, "Put one back first", "a full list says so");
	await button("My DM allows one more").click();
	await p.waitForTimeout(300);
	await has(foot, "3 chosen", "the DM gives one more");
	await list.locator("button.row", {hasText: "Draconic"}).click();
	c = await now("m");
	say(!c.dm.allow.length, `${at} put back, the DM's word is gone too`);
	await button("Done").click(); await p.waitForTimeout(400);
	await has(body, "Start playing", "Done goes back to the sheet, although the extra pick is unused");
	// The bonus feat of level 4 asks for the moon the hero chose, and brings its own questions along
	await change("bonus feat, level 4");
	await list.locator("button.row", {hasText: "Adept of the Red Robes"}).click();
	await shot("red robes");
	await p.locator(".foot .plate").click(); await p.waitForTimeout(400);
	await has(p.locator("h1"), "Adept of the Red Robes", "what the feat asks for comes next");
	await p.getByText("Back to the sheet").click(); await p.waitForTimeout(400);
	// A feat the rules keep closed
	await change("bonus feat, level 4");
	await button("My DM allows more").click(); await p.waitForTimeout(300);
	await has(list, "On this list, but closed", "closed feats");
	await has(list, "Not on this list", "feats of other books");
	await shot("closed feats");
	await allow("Adept of the Black Robes");
	c = await now("m");
	say(c.picks["world:feat4"]?.join() === "adept of the black robes|dsotdq", `${at} the closed feat is taken: ${c.picks["world:feat4"]}`);
	await p.getByText("Back to the sheet").click(); await p.waitForTimeout(400);
	// A spell of another class
	await change("Sorcerer: spells");
	await p.getByLabel("Search the list").fill("cure wounds");
	await p.waitForTimeout(500);
	await p.getByText("Cure Wounds isn't open to your hero").click(); await p.waitForTimeout(400);
	await shot("cure wounds");
	await allow("Cure Wounds");
	c = await now("m");
	say(c.picks["sorcerer|phb:spells"]?.includes("cure wounds|phb"), `${at} a spell of another class: ${c.picks["sorcerer|phb:spells"]}`);
	await p.getByText("Back to the sheet").click(); await p.waitForTimeout(400);
	await button("Spells").click(); await p.waitForTimeout(300);
	await has(body, "Cure Wounds", "it stands on the sheet");
	await button("Features").click(); await p.waitForTimeout(300);
	await has(body, "Changed by your DM", "the sheet says what the DM changed");
	await shot("sheet");
	// The trinket of the background comes first, everybody's second
	await change("Name");
	await p.getByRole("button", {name: "Pick one"}).click();
	await p.getByRole("button", {name: "A broken wand made of black, red, or white wood"}).click();
	await shot("trinket");
	c = await now("m");
	say(/broken wand/.test(c.details.trinket ?? ""), `${at} trinket: ${c.details.trinket}`);
	await p.getByText("Back to the sheet").click(); await p.waitForTimeout(400);
	await p.getByText("Back to the table").click(); await p.waitForTimeout(500);

	// An item for Paladins in a Wizard's hands, and a weapon this Wizard never trained with
	await open("Orla");
	if (await p.getByText("See the whole sheet").count()) await p.getByText("See the whole sheet").click();
	await p.waitForTimeout(400);
	await change("Gear");
	await button("attune, if your DM allows it").click();
	c = await now("w");
	say(c.attuned?.length === 1 && c.dm.allow.join() === "attune>holy avenger|xdmg", `${at} attuned by the DM's word: ${JSON.stringify([c.attuned, c.dm])}`);
	await button("attuned").click();
	c = await now("w");
	say(!c.attuned.length && !c.dm.allow.length, `${at} let go: ${JSON.stringify([c.attuned, c.dm])}`);
	await p.getByText("Back to the sheet").click(); await p.waitForTimeout(400);
	// The background raises three scores. The others have a button of their own
	await change("Sage: ability scores");
	await p.locator(".stone", {hasText: "Charisma"}).getByRole("button", {name: "My DM allows it"}).click(); await p.waitForTimeout(300);
	await p.getByRole("button", {name: "Add a point to Charisma"}).click();
	await shot("charisma");
	c = await now("w");
	say(c.picks["bg:ability"]?.join() === "cha" && c.dm.allow.join() === "bg:ability>cha", `${at} a point in a score the background doesn't raise: ${JSON.stringify(c.picks["bg:ability"])}`);
});
