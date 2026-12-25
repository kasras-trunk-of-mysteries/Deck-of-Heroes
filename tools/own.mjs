// Clicks through "Make your own": one of everything, from the place where a player would miss it, down to the sheet, and across to another hero.
import {hero, levels, stage} from "./stage.mjs";

const HEROES = [
	hero({id: "h1", name: "Tamsin", levels: levels("fighter|xphb", 4), sealed: ["hero", "shop"]}),
	hero({id: "h2", name: "Fresh", levels: [], species: undefined, background: undefined, sealed: [], abilities: {method: "array", scores: {}, auto: true}}),
	hero({id: "h3", name: "Orla", own: [{tag: "my1", kind: "species", name: "Reed Folk", text: "Tall and quiet.", f: {speed: 35}, gains: [{k: "resist", id: "g1", of: "poison"}]}]}),
	hero({id: "h4", name: "Quill", levels: levels("wizard|xphb", 1), sealed: []}),
];

/** What every walk does over and over: fill in a field, add an effect, search for a thing, finish. */
const hands = p => {
	const page = p.getByRole("dialog"), left = page.locator(".leaf").first(), right = page.locator(".leaf").last();
	const pick = (label, value) => left.getByLabel(label, {exact: true}).first().selectOption({label: value});
	const dot = name => left.getByRole("button", {name, exact: true}).first().click();
	const effect = async (name, search = name) => { await left.getByRole("button", {name: "Add an effect"}).last().click(); await left.getByLabel("Search the effects").fill(search); await left.locator(".kinds button", {hasText: name}).first().click(); };
	const seek = async (label, text, want) => { const f = left.getByLabel(label, {exact: true}).last(); await f.fill(text); await left.locator(".found button", {hasText: want ?? text}).first().click(); };
	const done = async () => { await p.locator(".under .plate").click(); await p.waitForTimeout(250); };
	const wait = () => p.waitForTimeout(550);
	return {page, left, right, pick, dot, effect, seek, done, wait};
};

/** A whole hero of nothing but one's own things. */
const whole = async ({p, at, shot, has, say, button, open, saved}) => {
	const {left, right, pick, dot, effect, seek, done, wait} = hands(p);
	await open("Fresh");
	await button("Make your own").click();
	await has(left, "Make a class", "the class form");
	// Nothing written: closing it leaves nothing behind
	await done();
	await wait();
	say(!((await saved("h2"))?.own ?? []).length, `${at} an empty form leaves nothing behind`);
	await button("Make your own").click();
	await left.getByLabel("Name", {exact: true}).fill("Blood Hunter");
	await pick("Hit Die", "d10");
	for (const x of ["Dexterity", "Light armor", "Simple weapons", "Martial weapons", "Athletics", "Arcana", "Stealth", "Subclass features at levels: 3", "Ability Score Improvement at levels: 4"]) await dot(x);
	await pick("Casts spells like a", "Paladin");
	await pick("Casts with", "Intelligence");
	await left.getByRole("button", {name: "Add a feature"}).click();
	await left.getByLabel("Name of this part").fill("Crimson Rite");
	await left.getByLabel("What does this part do?").fill("Your blood burns along the blade.");
	await effect("Bonus to weapon damage", "weapon dmage");
	await has(right, "Crimson Rite", "the feature in the class's text");
	await has(right, "+1 to damage with all weapons", "the effect in words");
	await shot("class");
	await done();
	await has(p.locator(".slot.front"), "Blood Hunter", "one's own class in front");
	await shot("class-card");
	await button("Choose the Blood Hunter").click();
	await wait();
	await button("Next").click();
	await wait();
	// The world, answered with a world of one's own
	if (await p.getByText("The world you play in").count()) { await p.getByRole("button", {name: "Make your own"}).click(); await left.getByLabel("Name", {exact: true}).fill("The Drowned Coast"); await effect("A language"); await done(); await has(p.locator(".list"), "The Drowned Coast", "one's own world in the list"); await has(p.locator(".leaf.right"), "1 language of your choice", "what one's own world brings"); await shot("world"); await p.locator(".plate").click(); await wait(); }
	await has(p.locator("main"), "Choose a species", "the species deck");
	await button("Make your own").click();
	await has(left, "Made for Orla: Reed Folk", "what another hero has");
	await left.getByRole("button", {name: "Use it here too"}).click();
	await has(right, "Resistance to Poison damage", "brought over with its effects");
	await left.getByRole("button", {name: "Add a trait"}).click();
	await left.getByLabel("Name of this part").fill("Marsh Step");
	await effect("Fly, swim, climb or burrow");
	await shot("species");
	await done();
	await button("Choose Reed Folk").click();
	await wait();
	await has(p.locator("main"), "Choose a background", "the background deck");
	await button("Make your own").click();
	await left.getByLabel("Name", {exact: true}).fill("Lamplighter");
	await left.getByLabel("What was life like?").fill("You lit the lamps.");
	for (const x of ["Strength", "Dexterity", "Constitution", "Insight"]) await dot(x);
	await seek("Tools", "smth tols", "Smith's Tools");
	await seek("Feat", "alrt", "Alert");
	await shot("background");
	await has(right, "Ability Scores: Strength, Dexterity, Constitution Feat: Alert Skill Proficiencies: Insight Tool Proficiencies: Smith's Tools", "the background's text");
	await done();
	await button("Choose Lamplighter").click();
	await wait();
	const c = await saved("h2");
	say(c.levels[0].cls === "my1|own" && c.species === "my3|own" && c.background === "my4|own", `${at} the hero is made of one's own things: ${JSON.stringify([c.levels[0], c.species, c.background])}`);
	await button("Back to the table").click().catch(async () => { while (await p.getByRole("button", {name: "Back", exact: true}).count()) await button("Back").click(); await button("Back to the table").click(); });
	await wait();
	await has(p.locator(".cards"), "Reed Folk Blood Hunter 1", "the hero's card names both");
};
/** A spell, found missing while searching for it. */
const spell = async ({p, at, shot, has, say, button, open}) => {
	const {left, right, pick, dot, done, wait} = hands(p);
	await open("Quill");
	for (let i = 0; i < 40 && !(await p.getByText("Choose the first spells").count()) && !(await p.locator("input.find[placeholder*='entries']").count() && /spell/i.test(await p.locator("main h1, main h2").first().innerText())); i++) { const later = p.getByRole("button", {name: "Decide later"}); if (await later.count()) await later.first().click(); else await p.locator(".plate").first().click(); await p.waitForTimeout(260); }
	const find = p.getByLabel("Search the list");
	await find.fill("Zzyqx");
	await p.getByRole("button", {name: "Make “Zzyqx” yourself"}).click();
	await left.getByLabel("What does it do?").fill("One creature takes 3d8 Cold damage.");
	await dot("Needs Concentration: no").catch(() => {});
	await pick("Saving throw", "Dexterity");
	await has(right, "Zzyqx", "the spell's name came along");
	await shot("spell");
	await done();
	await has(p.locator(".leaf").first(), "Made by you", "one's own spell under its heading");
	say((await p.locator(".row.on", {hasText: "Zzyqx"}).count()) === 1, `${at} the new spell is picked`);
	await p.locator(".row", {hasText: "Zzyqx"}).first().hover();
	await p.getByRole("button", {name: "Change it"}).click();
	await left.getByLabel("Name", {exact: true}).fill("Snow Lance");
	await done();
	say((await p.locator(".row.on", {hasText: "Snow Lance"}).count()) === 1, `${at} it stays picked under its new name`);
	await shot("spell-list");
	while (await p.getByRole("button", {name: "Back", exact: true}).count()) { await button("Back").click(); await p.waitForTimeout(120); }
	await button("Back to the table").click();
	await wait();
};
/** On a finished sheet: gear, gifts, a god, the overview. */
const later = async ({p, at, shot, has, say, button, open, saved}) => {
	const {left, right, pick, dot, effect, seek, done, wait} = hands(p);
	await open("Tamsin");
	await button("Features").click();
	for (const [kind, name] of [["feat", "Iron Stare"], ["creature", "Ember Wolf"], ["language", "Old Tidal"], ["skill", "Piloting"], ["god", "Marwen"], ["class option", "Mocking Shot"], ["gift or curse", "Kiss of the Sea"], ["subclass", "Lantern Knight"], ["gear or tool", "Starblade"]]) {
		await p.getByRole("button", {name: "Make something of your own"}).click();
		await p.getByRole("button", {name: kind, exact: true}).click();
		await left.getByLabel("Name", {exact: true}).fill(name);
		if (kind === "creature") { await seek("Start from", "wolf", "Wolf"); await has(right, "Pack Tactics", "the wolf's own trait"); await left.getByRole("button", {name: "Add a trait or action"}).click(); await left.getByLabel("Name of this part").fill("Coal Bite"); await left.getByLabel("Kind of part").selectOption("Action"); await left.getByLabel("Attack bonus").fill("5"); await left.getByLabel("Damage dice").fill("1d8 + 3"); await left.getByLabel("What does this part do?").fill("It smells of smoke."); }
		if (kind === "subclass") { await has(right, "Say which class", "a subclass asks for its class"); await seek("For which class", "fihgter", "Fighter"); await seek("Spells that are always prepared", "light", "Light"); await left.getByRole("button", {name: "Add a feature"}).click(); await left.getByLabel("Name of this part").fill("Lit Blade"); }
		if (kind === "gear or tool") { await pick("It is", "Melee weapon"); await left.getByLabel("Damage", {exact: true}).fill("1d1"); await has(left, "Write dice like", "a hint for dice"); await left.getByLabel("Damage", {exact: true}).fill("1d10"); await dot("Finesse"); await left.getByRole("button", {name: "Magic bonus: more"}).click(); }
		if (kind === "feat") { await effect("Raise an ability score"); await effect("Something you can use so often", "use"); await left.getByLabel("Something you can use so often: follows").selectOption("Proficiency Bonus"); await effect("A certain spell"); await seek("A certain spell", "shild", "Shield"); }
		await has(right, name, `${kind}: its text`);
		if (kind === "gear or tool") await has(right, "+1 to attack and damage rolls", "the magic bonus in words");
		if (kind === "subclass") await has(right, "Light (level 3)", "the spells a subclass brings");
		await shot(kind.replace(/ .*/, ""));
		await done();
	}
	await has(p.locator(".leaf.right"), "Starblade gear or tool", "the overview");
	await shot("overview");
	await p.getByRole("button", {name: "Add something your DM gave you"}).click();
	await p.getByRole("button", {name: /^Feats/}).click();
	await p.locator(".row", {hasText: "Iron Stare"}).first().click();
	await shot("gifts");
	await p.locator(".over .plate").click();
	await wait();
	await has(p.locator(".view"), "Iron Stare", "the feat on the sheet");
	const t = await saved("h1");
	say(t.own.length === 9 && t.extras[0].startsWith("feat:my"), `${at} nine things of one's own: ${t.own.length}, ${t.extras}`);
	// Thrown away, it is gone from the sheet as well, and comes back with one click
	await p.locator(".line", {hasText: "Iron Stare feat"}).getByRole("button").click();
	await p.getByRole("button", {name: "Throw it away"}).click();
	await wait();
	say(!(await saved("h1")).extras.length, `${at} thrown away, the gift is gone too`);
	await p.getByRole("button", {name: "Undo this"}).click();
	await wait();
	say((await saved("h1")).extras.length === 1, `${at} and it comes back`);
	await shot("end");
};
// None needs another, so they run side by side
await Promise.all([stage("own-whole", HEROES, whole), stage("own-spell", HEROES, spell), stage("own-later", HEROES, later)]);
