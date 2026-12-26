// Clicks around at random, like an impatient player, and reports whatever breaks together with the clicks that led there.
//   node tools/monkey.mjs [seconds] [seed]      eight players side by side; the same seed gives the same heroes and the same choices of clicks
import {chromium} from "@playwright/test";

const seconds = Number(process.argv[2] ?? 45), seed = Number(process.argv[3] ?? 1), url = process.env.DOH_URL || "http://localhost:5317/";
const mk = (id, name, edition, cls, n, more = {}) => ({v: 1, id, name, edition, created: "2026-01-01", updated: "2026-01-01", levels: Array.from({length: n}, () => ({cls})), species: edition === "2024" ? "human|xphb" : "human|phb", background: edition === "2024" ? "sage|xphb" : "sage|phb",
	abilities: {method: "array", scores: {str: 13, dex: 14, con: 12, int: 15, wis: 10, cha: 8}}, picks: {}, gear: [], details: {}, sealed: ["hero", "shop"], ...more});
const CAST = [
	[mk("a", "Artificer", "2014", "artificer|tce", 6)], [mk("b", "Wizard", "2024", "wizard|xphb", 9)], [mk("c", "Druid", "2014", "druid|phb", 4)], [mk("d", "Fighter", "2024", "fighter|xphb", 5, {gear: [{uid: "longsword|xphb", qty: 1}, {uid: "longsword|xphb", qty: 1}]})],
	[mk("e", "Both", "2024", "warlock|xphb", 3, {levels: [...Array(3).fill({cls: "warlock|xphb"}), ...Array(3).fill({cls: "sorcerer|xphb"})]})], [mk("f", "Monk", "2014", "monk|phb", 11)], [mk("g", "Bard", "2024", "bard|xphb", 13)], [],
	[mk("h", "Sidekick", "2014", "spellcaster sidekick|tce", 5)], [mk("i", "Dragonlance", "2014", "sorcerer|phb", 7, {picks: {world: ["dragonlance"]}, background: "mage of high sorcery|dsotdq"})], [mk("j", "Cleric", "2024", "cleric|xphb", 10)], [mk("k", "Rogue", "2014", "rogue|phb", 17)],
	[mk("l", "Paladin", "2014", "paladin|phb", 20)], [mk("m", "Ranger", "2024", "ranger|xphb", 6)], [mk("n", "Barbarian", "2024", "barbarian|xphb", 1)], [mk("o", "Mystic", "2014", "mystic|uathemysticclass", 8), mk("p", "Unnamed", "2024", "fighter|xphb", 2, {name: ""})],
];
// Eight of them each time, others with the next seed
const START = Array.from({length: 8}, (_, i) => CAST[(seed * 8 + i) % CAST.length]);
const b = await chromium.launch({channel: "msedge", args: ["--disable-gpu"]}), found = new Map(), t0 = Date.now();
let clicks = 0;
const been = {};
const note = (what, trail) => { const k = what.slice(0, 130); if (!found.has(k)) found.set(k, {what, trail, n: 0}); found.get(k).n++; };
await Promise.all(START.map(async (heroes, who) => {
	const p = await (await b.newContext({viewport: {width: 1366, height: 768}})).newPage(), said = [];
	p.on("pageerror", e => said.push(`${e.message.split("\n")[0]} ${/at .*/.exec((e.stack ?? "").split("\n").slice(1).join("\n"))?.[0].replace(/http:\/\/localhost:\d+/, "").slice(0, 120) ?? ""}`));
	p.on("console", m => { if (m.type() === "error" && !/404/.test(m.text())) said.push(m.text().split("\n")[0]); });
	p.on("dialog", d => void d.dismiss());
	await p.addInitScript(s => {
		window.print = () => {}; performance.setResourceTimingBufferSize(5000);
		let x = s * 2654435761 >>> 0 || 1; window.deal = n => { x ^= x << 13; x >>>= 0; x ^= x >>> 17; x ^= x << 5; x >>>= 0; return x % n; };
	}, seed * 100 + who + 1);
	const begin = async () => {
		await p.goto(url); await p.waitForSelector(".new", {timeout: 60000});
		await p.evaluate(l => { localStorage.clear(); for (const c of l) localStorage.setItem(`deck-of-heroes:hero:${c.id}`, JSON.stringify(c)); }, heroes);
		await p.goto(url); await p.waitForSelector(".new", {timeout: 60000});
		await p.evaluate(async () => { const {game} = await import(performance.getEntriesByType("resource").find(x => x.name.includes("/src/lib/game.svelte.ts")).name); game.still = true; window.game = game; window.trail = []; });
	};
	await begin();
	while (Date.now() - t0 < seconds * 1000) {
		said.length = 0;
		const r = await p.evaluate(async () => {
			const deal = window.deal, been = {}, odd = /.{0,50}(?:\bundefined\b|\bNaN\b|\[object |\{@|\{\{).{0,30}/, out = []; let n = 0;
			for (; n < 25 && !out.length; n++) {
				const all = [...document.querySelectorAll("button, summary, input, select, textarea")].filter(e => {
					if (e.disabled) return false;
					const r = e.getBoundingClientRect(), x = r.x + r.width / 2, y = r.y + r.height / 2; if (!r.width || x < 0 || y < 0 || x > innerWidth || y > innerHeight) return false;
					const top = document.elementFromPoint(x, y); return top && (e.contains(top) || top.contains(e));
				});
				// Nobody is stuck for good: now and then back to the table
				if (!all.length || deal(120) === 0) { game.clear(); await game.toTable(); window.trail.push("(table)"); await new Promise(r => setTimeout(r)); continue; }
				const e = all[deal(all.length)], name = (e.getAttribute("aria-label") || e.textContent || e.placeholder || e.type || "").trim().replace(/\s+/g, " ").slice(0, 45);
				if (/^(?:Remove from the table|Roll dice)$/.test(name)) continue;
				window.trail.push(`${e.tagName.toLowerCase()}:${name}`); if (window.trail.length > 14) window.trail.shift();
				if (e.tagName === "SELECT") { e.selectedIndex = deal(e.options.length); e.dispatchEvent(new Event("change", {bubbles: true})); }
				else if (/^(?:INPUT|TEXTAREA)$/.test(e.tagName) && !/checkbox|radio/.test(e.type)) { e.value = e.type === "number" ? ["0", "3", "-2", "", "999", "2.5"][deal(6)] : ["", "fire", "a", "Zzzyx", "sword of", "2d6"][deal(6)]; e.dispatchEvent(new Event("input", {bubbles: true})); e.dispatchEvent(new Event("change", {bubbles: true})); }
				else e.click();
				await new Promise(r => setTimeout(r, deal(8) ? 0 : 30));
				const where = game.stage === "build" ? `choosing: ${game.stop?.view}` : game.stage === "sheet" ? `sheet: ${document.querySelector(".screen nav .on")?.textContent}` : game.stage;
				for (const w of [where, ...["gifts", "changing", "supplying", "joining", "making", "owning", "resting", "casting", "words", "drawer", "ahead", "versus", "history", "sum"].filter(k => game[k]), ...(game.notes.length ? ["reading"] : [])]) been[w] = (been[w] ?? 0) + 1;
				const t = document.querySelector(".app").textContent;
				if (t.includes("The cards got stuck") || t.includes("This sheet couldn't be written")) out.push(`stuck: ${/(?:What went wrong|couldn't be written): (.{0,120})/.exec(t)?.[1]}`);
				const o = odd.exec(t); if (o) out.push(`shows "${o[0]}"`);
			}
			return {n, been, out, trail: [...window.trail], at: game.stage, hero: game.hero ? JSON.stringify(game.hero) : ""};
		}).catch(e => ({n: 0, been: {}, out: [e.message.split("\n")[0]], trail: ["?"], at: "?", hero: ""}));
		clicks += r.n; for (const [k, v] of Object.entries(r.been)) been[k] = (been[k] ?? 0) + v;
		for (const w of [...new Set([...r.out, ...said])]) note(w, `${START[who][0]?.name ?? "New"} on ${r.at}: ${r.trail.join(" > ")}\n      ${r.hero}`);
		if (r.out.length || said.length) await begin();
	}
}));
await b.close();
for (const {what, trail, n} of found.values()) console.log(`BAD  ${what} (${n} times)\n      ${trail}`);
console.log(`been: ${Object.entries(been).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ${v}`).join(", ")}`);
console.log(`monkey: ${clicks} clicks in ${seconds} s with seed ${seed}, ${found.size ? `${found.size} kinds of trouble` : "all ok"}`);
if (found.size) process.exitCode = 1;
