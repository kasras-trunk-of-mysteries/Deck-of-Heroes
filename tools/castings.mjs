// Casting without a spell slot while playing: the moon of a Lunar sorcerer, a use shared by two spells, prices in Ki, charges of an item.
// node tools/castings.mjs <folder>     (needs the interface running)
import {hero, levels, stage} from "./stage.mjs";

const L = "lunar|sorcerer|phb|dsotdq";
await stage("castings", [
	hero({id: "h1", name: "Selune", edition: "2014", species: "human|phb", background: "sage|phb", levels: levels("sorcerer|phb", 7), picks: {"sorcerer|phb:subclass": [L]}, sealed: ["hero", "shop", "level"]}),
	hero({id: "h2", name: "Early", edition: "2014", species: "human|phb", background: "sage|phb", levels: levels("sorcerer|phb", 5), picks: {"sorcerer|phb:subclass": [L]}, sealed: ["hero", "shop", "level"]}),
	hero({id: "h3", name: "Ghost", edition: "2014", species: "human|phb", background: "sage|phb", levels: levels("monk|phb", 3), picks: {"monk|phb:subclass": ["shadow|monk|phb|phb"]}, sealed: ["hero", "shop", "level"], gear: [{uid: "necklace of fireballs|dmg", qty: 1}, {uid: "adze of annam|bgg", qty: 1}], attuned: ["adze of annam|bgg"]}),
], async ({p, at, shot, has, say, button, open}) => {
	const left = p.locator(".leaf").first(), right = p.locator(".leaf.right"), over = p.locator(".over");
	const play = async who => { await open(who); await button("Start playing").click(); await p.waitForTimeout(400); };
	const leave = async () => { await button("Back to the sheet").click(); await p.waitForTimeout(250); await p.getByText("Back to the table").click(); await p.waitForTimeout(350); };
	const cast = async name => { await right.getByRole("button", {name: `Cast ${name}`, exact: true}).first().click(); await p.waitForTimeout(250); };
	const way = text => over.locator(".ways button", {hasText: text}).first();

	// The sheet says of each spell which phase it belongs to
	await open("Selune"); await button("Spells").click(); await p.waitForTimeout(300);
	for (const [name, phase] of [["Shield", "Full Moon"], ["Ray of Sickness", "New Moon"], ["Color Spray", "Crescent Moon"], ["Confusion", "New Moon"]]) say(await p.locator(".leaf, .book, main").getByText(`Lunar Sorcery, Lunar Embodiment: ${phase}`).count() >= 1 && (await p.locator("body").innerText()).split("\n").some((l, i, all) => l.includes(name) && all.slice(i, i + 8).join(" ").includes(`Lunar Embodiment: ${phase}`)), `${at} ${name} comes from the ${phase}`);
	await shot("sources"); await p.getByText("Back to the table").click(); await p.waitForTimeout(350);

	await play("Selune");
	await has(left, "Moon phase", "the moon is asked for");
	await has(left, "Choose one. It stays until you finish a Long Rest", "how long a choice holds");
	await shot("choose");
	await cast("Shield"); await has(over, "choose your moon phase first", "no phase, no free casting"); await p.keyboard.press("Escape"); await p.waitForTimeout(200);
	await left.locator(".pick", {hasText: "Full Moon"}).click(); await p.waitForTimeout(200);
	await has(left, "Shield once without a spell slot", "what the phase brings"); await has(left, "for 1 Sorcery Point", "the price of changing");
	await shot("full-moon");
	await cast("Ray of Sickness"); await has(over, "only in the New Moon", "the other phase is closed"); await shot("closed"); await p.keyboard.press("Escape"); await p.waitForTimeout(200);
	await cast("Shield"); await way("Without a spell slot").click(); await p.waitForTimeout(200);
	await has(p.locator(".told"), "Shield, without a spell slot", "what happened is told");
	await cast("Shield"); say(await way("Without a spell slot").isDisabled(), `${at} the casting is used up`); await p.keyboard.press("Escape"); await p.waitForTimeout(200);
	await left.getByRole("button", {name: "New Moon", exact: true}).click(); await p.waitForTimeout(200);
	await has(p.locator(".told"), "Moon phase: New Moon, for 1 Sorcery Point", "a point was paid");
	say(await left.getByRole("button", {name: /^Sorcery Points: 6 of 7 left/}).count() === 1, `${at} 6 of 7 Sorcery Points are left`);
	await cast("Ray of Sickness"); say(!await way("Without a spell slot").isDisabled(), `${at} now it can be cast`); await p.keyboard.press("Escape"); await p.waitForTimeout(200);
	await button("Undo").click(); await p.waitForTimeout(150); await has(left, "Full Moon", "undo brings the phase back");
	// A Long Rest asks again
	await button("Take a rest").click(); await p.waitForTimeout(250); await over.locator(".ways button").nth(1).click(); await p.waitForTimeout(250); await over.locator(".end .plate").click(); await p.waitForTimeout(350);
	await has(left, "Choose one.", "a new day, a new moon");
	await leave();

	await play("Early");
	await left.locator(".pick", {hasText: "Crescent Moon"}).click(); await p.waitForTimeout(200);
	await has(left, "It stays until you finish a Long Rest", "before level 6 it stays");
	await left.getByRole("button", {name: "My DM lets me change it"}).click(); await left.getByRole("button", {name: "Full Moon", exact: true}).click(); await p.waitForTimeout(200);
	await cast("Shield"); await way("With your moon phase").click(); await p.waitForTimeout(200);
	await has(left, "Moon phase spell without a slot", "one casting for all phases");
	await leave();

	await play("Ghost");
	await cast("Silence"); await way("For 2 Ki Points").click(); await p.waitForTimeout(200);
	await cast("Darkness"); await has(over, "not enough left", "1 Ki Point isn't enough"); await shot("ki"); await p.keyboard.press("Escape"); await p.waitForTimeout(200);
	await cast("Fireball"); await has(over, "roll 1d6 + 3 first", "beads are rolled once"); await p.keyboard.press("Escape"); await p.waitForTimeout(200);
	await cast("Fabricate"); await way("With Adze of Annam").click(); await p.waitForTimeout(200);
	await cast("Move Earth"); await has(over, "used up", "one use for both spells"); await p.keyboard.press("Escape"); await p.waitForTimeout(200);
	await shot("ghost");
});
