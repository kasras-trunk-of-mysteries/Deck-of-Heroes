// Clicks through an attack: the die beside it on the sheet, the roll to hit, a Critical Hit, its damage and what comes along with it.
import {hero, levels, stage} from "./stage.mjs";

const gear = (...l) => l.map(uid => ({uid, qty: 1, equipped: true}));
const heroes = [
	hero({id: "h1", name: "Tamsin", levels: levels("fighter|xphb", 3), gear: gear("longsword|xphb", "greatsword|xphb")}),
	hero({id: "h2", name: "Pell", levels: levels("rogue|xphb", 5), gear: gear("rapier|xphb"), abilities: {method: "array", scores: {str: 8, dex: 16, con: 13, int: 12, wis: 10, cha: 14}}}),
];

await stage("strike", heroes, async ({p, at, shot, say, button, open}) => {
	const box = p.locator(".dicebox"), told = box.locator(".told"), name = box.locator(".name"), words = async () => (await told.innerText()).replace(/\s+/g, " ").trim();
	const aim = async who => { await button(`Roll ${who}`).click(); await box.locator(".here").waitFor({timeout: 20000}); };
	const settle = async () => { await told.locator("strong").waitFor({timeout: 16000}); return Number(await told.locator("strong").innerText()); };
	const away = async () => { await button("Put the dice away").click(); await box.waitFor({state: "detached"}); };

	await open("Tamsin"); await button("Combat").click();
	await shot("sheet");
	await aim("Longsword");
	// Strength 15 is +2, and +2 for being trained
	say((await name.innerText()).includes("Longsword") && (await words()).includes("1d20 +4"), `${at} the d20 lies ready: ${await name.innerText()}, ${await words()}`);
	await shot("aim");
	await button("Roll to hit").click();
	const hit = await settle();
	say(hit >= 5 && hit <= 24, `${at} to hit: ${hit}`);
	await shot("hit");
	// Straight to the damage, whatever the d20 showed
	if (await button("Attack again").count() && !(await button("Roll the damage").count())) { say((await words()).includes("natural 1"), `${at} only a 1 has no damage: ${await words()}`); await button("Attack again").click(); await button("Only the damage").click(); }
	else await button("Roll the damage").click();
	await box.locator(".along").waitFor();
	const crit = box.getByRole("checkbox", {name: "Critical Hit"});
	if (await crit.getAttribute("aria-checked") === "true") await crit.click();
	say((await words()).includes("1d8 +2"), `${at} one hand: ${await words()}`);
	await box.getByRole("radio", {name: "Two hands"}).click();
	say((await words()).includes("1d10 +2"), `${at} two hands: ${await words()}`);
	await crit.click();
	say((await words()).includes("2d10 +2"), `${at} a Critical Hit has twice the dice: ${await words()}`);
	await shot("damage");
	await button("Roll the damage").click();
	const hurt = await settle();
	say(hurt >= 4 && hurt <= 22 && (await words()).includes("Slashing damage"), `${at} damage: ${await words()}`);
	await shot("hurt");
	await button("Roll it again").click(); await settle();
	await button("Attack again").click();
	say((await words()).includes("1d20 +4"), `${at} back to the d20: ${await words()}`);
	await away();
	await button("Roll dice").click(); await box.locator(".here").waitFor({timeout: 20000});
	say((await words()).includes("1d20") && !(await words()).includes("+4") && await button("Roll").isVisible(), `${at} the hand is as it was before: ${await words()}`);
	await away();

	// Nothing to roll for a fist: 1 + 2
	await aim("Unarmed Strike"); await button("Only the damage").click();
	say(/^3 .*Bludgeoning damage/.test(await words()), `${at} a fist: ${await words()}`);
	await shot("fist"); await away();
	await button("Close").or(button("Heroes")).first().click().catch(() => {});
	await p.goto(p.url()); await p.waitForSelector(".new", {timeout: 30000});

	await open("Pell"); await button("Combat").click();
	await aim("Rapier"); await button("Only the damage").click();
	await box.getByRole("checkbox", {name: /Sneak Attack/}).click();
	say((await words()).includes("3d6 + 1d8 +3"), `${at} Sneak Attack comes along: ${await words()}`);
	await shot("sneak");
	await button("Roll the damage").click();
	const all = await settle();
	say(all >= 7 && all <= 29, `${at} a sneak attack: ${await words()}`);
	await p.keyboard.press("Escape"); await box.waitFor({state: "detached"});
	await button("My turn").click();
	say(await button("Roll Rapier").isVisible(), `${at} it is there under "My turn" too`);
});
