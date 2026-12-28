// Goes through the screens and lays each of them in all eight places: is everything still there, does nothing run over with the other letters,
// and can every word be read? For that each screen is photographed a second time without its words, and the colour of every word is held against what lies behind it.
//   node tools/places.mjs             all places
//   DOH_PART=1 node tools/places.mjs     a sixth of the screens; the six parts can run side by side
//   DOH_PLACES=frost,temple node tools/places.mjs     only these
// A word may be as faint as it is in the tavern, but no fainter than about 4.5 to 1 (3 to 1 for big letters) allows.
import fs from "node:fs";
import path from "node:path";
import {look} from "./look.mjs";
import {stage} from "./stage.mjs";
import {PLACES} from "../ui/src/lib/places.ts";

const only = process.env.DOH_PLACES?.split(","), places = PLACES.map(p => p.id).filter(p => p === "tavern" || !only || only.includes(p)), out = `build/walks/places${process.env.DOH_PART ?? ""}`;

/** Every piece of text on screen with its colour and place. */
const words = () => {
	const found = [], seen = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
	const rgba = s => { const m = s.match(/[\d.]+/g).map(Number); return /^color\(srgb/.test(s) ? [m[0] * 255, m[1] * 255, m[2] * 255, m[3] ?? 1] : /^oklab/.test(s) ? null : [m[0], m[1], m[2], m[3] ?? 1]; };
	const paint = document.createElement("canvas").getContext("2d", {willReadFrequently: true});
	const real = s => { const q = rgba(s); if (q) return q; paint.clearRect(0, 0, 1, 1); paint.fillStyle = s; paint.fillRect(0, 0, 1, 1); const d = paint.getImageData(0, 0, 1, 1).data; return [d[0], d[1], d[2], d[3] / 255]; };
	while (seen.nextNode()) {
		const t = seen.currentNode, e = t.parentElement;
		if (!t.data.trim() || !e || e.closest("[disabled], .print, .mini, script, style")) continue;
		const r = document.createRange(); r.selectNodeContents(t);
		// A painted first letter has a colour and a ground of its own, so such a paragraph is judged by the words after it
		const box = [...r.getClientRects()].find(b => b.width > 6 && b.height > 6 && !(e.matches(".painted") && b.height > 40));
		if (!box) continue;
		const x = box.x + box.width / 2, y = box.y + box.height / 2, top = document.elementFromPoint(x, y);
		if (!top || !(top === e || e.contains(top) || top.contains(e) && !top.matches(".over, .all"))) continue;
		// A line cut off by the lower edge of a scrolled page is on its way out, not faint
		let whole = true; for (let n = e.parentElement; n && whole; n = n.parentElement) if (/auto|scroll|hidden/.test(getComputedStyle(n).overflowY)) { const v = n.getBoundingClientRect(); whole = box.bottom <= v.bottom + 1 && box.top >= v.top - 1; }
		if (!whole) continue;
		const s = getComputedStyle(e); let c = real(e instanceof SVGElement ? s.fill === "none" ? s.color : s.fill : s.color), o = 1;
		for (let n = e; n; n = n.parentElement) o *= Number(getComputedStyle(n).opacity);
		if (o < .3) continue;
		const size = parseFloat(s.fontSize) * Number(getComputedStyle(document.querySelector(".app")).zoom || 1);
		found.push({text: t.data.trim().slice(0, 40), who: `${e.tagName.toLowerCase()}.${[...e.classList].filter(k => !k.startsWith("svelte")).join(".")}`, c: [c[0], c[1], c[2], c[3] * o], big: size >= 24 || size >= 18.6 && Number(s.fontWeight) >= 700, box: [box.x, box.y, box.width, box.height]});
	}
	return found;
};
/** How well each of them stands out from the picture without words. */
const against = async ({png, list}) => {
	const img = await createImageBitmap(await (await fetch(`data:image/png;base64,${png}`)).blob()), g = new OffscreenCanvas(img.width, img.height).getContext("2d", {willReadFrequently: true});
	g.drawImage(img, 0, 0);
	const lum = c => { const f = v => (v /= 255) <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; return .2126 * f(c[0]) + .7152 * f(c[1]) + .0722 * f(c[2]); };
	return list.map(w => {
		const [x, y, W, H] = w.box.map(Math.round), d = g.getImageData(Math.max(0, x), Math.max(0, y), Math.max(1, Math.min(W, 400)), Math.max(1, H)).data, b = [0, 0, 0];
		for (let i = 0; i < d.length; i += 4) for (let k = 0; k < 3; k++) b[k] += d[i + k] / (d.length / 4);
		const f = b.map((v, k) => v * (1 - w.c[3]) + w.c[k] * w.c[3]), [m, n] = [lum(f), lum(b)].sort((p, q) => q - p);
		return Math.round((m + .05) / (n + .05) * 100) / 100;
	});
};

const heroes = ["ysolde", "brannoch", "tamsin"].map(n => JSON.parse(fs.readFileSync(`tests/heroes/${n}.json`, "utf8")));
process.argv[2] = out;
const poor = new Map();
await stage("places", heroes, async ({p, say, button, open, at}) => {
	let n = 0;
	const see = async what => {
		await p.waitForTimeout(420);
		await p.evaluate(() => Promise.race([Promise.all(document.getAnimations().filter(a => a.effect?.getComputedTiming().endTime < 5000).map(a => a.finished.catch(() => {}))), new Promise(r => setTimeout(r, 2500))]));
		const file = `${String(n++).padStart(2, "0")}-${what.replaceAll(" ", "-")}`, was = await p.evaluate(() => document.documentElement.dataset.place), first = {};
		for (const place of places) {
			await p.evaluate(x => { document.documentElement.dataset.place = document.querySelector(".app").dataset.place = x; }, place);
			await p.evaluate(() => document.fonts.ready);
			await p.waitForTimeout(140);
			for (const b of await look(p)) say(false, `${what} in ${place}: ${b}`);
			await p.screenshot({path: path.join(out, `${file}-${place}.jpg`), type: "jpeg", quality: 82});
			const list = await p.evaluate(words), hide = await p.addStyleTag({content: "* { color: transparent !important; -webkit-text-fill-color: transparent !important; text-shadow: none !important; text-decoration-color: transparent !important; transition: none !important; } svg text { fill: transparent !important; } .dice svg { visibility: hidden; }"});
			const png = (await p.screenshot()).toString("base64");
			await hide.evaluate(e => e.remove());
			const sight = await p.evaluate(against, {png, list});
			list.forEach((w, i) => {
				const key = `${w.who}|${w.text}`, need = Math.min(w.big ? 2.9 : 4.4, place === "tavern" ? 9 : (first[key] ?? 4.5) * .88);
				if (place === "tavern") first[key] = sight[i];
				else if (sight[i] < need && (first[key] ?? 9) > 1.6) { const k = `${place}  ${w.who}`; if (!poor.has(k) || poor.get(k).v > sight[i]) poor.set(k, {v: sight[i], need, text: w.text, what}); }
			});
			say(true, "");
		}
		await p.evaluate(x => { document.documentElement.dataset.place = document.querySelector(".app").dataset.place = x; }, was);
	};
	const esc = async () => { await p.keyboard.press("Escape"); await p.waitForTimeout(250); };
	const part = process.env.DOH_PART ?? "all", on = k => part === "all" || part === k;
	if (on("1")) {
		await see("heroes");
		await button("Themes").click(); await see("themes");
		for (const id of ["Frozen North", "Haunted Castle"]) { await p.locator(".places button", {hasText: id}).click(); await p.waitForTimeout(500); }
		say(await p.evaluate(() => JSON.parse(localStorage.getItem("deck-of-heroes:settings")).place) === "castle", `${at} the place is remembered`);
		await p.locator(".all input[type=checkbox]").check();
		say(await p.evaluate(() => { const s = JSON.parse(localStorage.getItem("deck-of-heroes:settings")); return s.wander && s.place !== "castle" && s.place === localStorage.getItem("deck-of-heroes:place"); }), `${at} the next start is somewhere else`);
		const next = await p.evaluate(() => localStorage.getItem("deck-of-heroes:place"));
		await p.reload(); await p.waitForSelector(".new", {timeout: 30000});
		say(await p.evaluate(() => document.documentElement.dataset.place) === next, `${at} it opens where it said it would`);
		say(await p.evaluate(() => localStorage.getItem("deck-of-heroes:place")) !== next, `${at} and will move on again`);
		await button("Themes").click(); await p.locator(".all input[type=checkbox]").uncheck(); await p.locator(".places button", {hasText: "Candlelit"}).click(); await esc();
		await p.waitForTimeout(400); say(!await p.locator(".all").count(), `${at} Escape closes the themes`);
		await button("Table rules").click(); await see("table rules"); await esc();
		await p.locator(".new").click(); await see("edition");
		await p.locator(".plate").last().click(); await p.waitForTimeout(500); await see("class deck");
		await p.locator(".slot.front").click(); await see("class page"); await esc();
		const list = p.getByRole("button", {name: /as a list|all .* cards|list/i}).first(); if (await list.count()) { await list.click(); await see("class list"); await esc(); }
	}
	if (on("2")) {
		await open("Ysolde");
		for (const page of await p.locator("nav button").allInnerTexts()) { await p.locator("nav button", {hasText: page}).first().click(); await see(`sheet ${page}`); }
		await p.locator("nav button", {hasText: "Combat"}).click();
		await p.locator(".tap").nth(4).click(); await see("sum"); await esc();
	}
	if (on("3")) {
		await open("Ysolde");
		await p.locator("nav button", {hasText: "Spells"}).click(); await p.locator(".spell").first().click(); await see("note"); await esc();
		await p.locator("nav button", {hasText: "Features"}).click(); await p.getByRole("button", {name: "Add something your DM gave you"}).click(); await see("gifts"); await esc();
		await p.locator("nav button", {hasText: "Gear"}).click(); await p.getByRole("button", {name: "open the deck of potions and scrolls"}).click(); await see("supplies"); await esc();
		await p.locator(".line .link").first().click(); await p.waitForTimeout(300); const dm = button("DM override"); if (await dm.count()) { await dm.click(); await see("dm override"); await esc(); } await esc();
		const play = p.getByRole("button", {name: /start a game|play/i}).first(); if (await play.count()) { await play.click(); await see("play"); await p.locator("nav button", {hasText: "Rolls"}).click(); await see("play rolls"); await button("Take a rest").click(); await see("rest"); await esc(); await button("Look up a word").click(); await see("word"); await esc(); }
	}
	if (on("4")) {
		await p.locator("nav button", {hasText: "Grimoire"}).click(); await see("grimoire");
		await p.locator(".tome input").first().fill("fireball"); await p.waitForTimeout(900); await p.locator(".row").first().click(); await p.waitForTimeout(700); await see("grimoire page");
		await p.locator("nav button", {hasText: "Heroes"}).click();
		await p.locator(".dice").click(); await p.waitForTimeout(1500); await see("dice"); await esc();
	}
	if (on("5") || on("6")) {
		await p.locator(".new").click(); await p.locator(".plate").last().click(); await p.waitForTimeout(500);
		const titles = [];
		for (let i = 0; i < 16; i++) {
			const title = (await p.locator("h1").first().innerText()).trim();
			if (titles.includes(title)) break; titles.push(title);
			if (i && (part === "all" || (i > 7) === (part === "6"))) await see(`build ${title.replace(/[^\w ]/g, "")}`);
			const main = p.locator(".plate").last(), later = p.getByRole("button", {name: /Decide later/i}).first();
			if (await main.isEnabled()) await main.click(); else if (await later.count()) await later.click(); else break;
			await p.waitForTimeout(500);
		}
	}
}, [[1366, 768]]);
for (const [k, v] of [...poor].sort((a, b) => a[1].v / a[1].need - b[1].v / b[1].need)) console.log(`FAINT  ${k}  ${v.v} of ${v.need.toFixed(1)}  "${v.text}"  (${v.what})`);
if (poor.size) process.exitCode = 1;
