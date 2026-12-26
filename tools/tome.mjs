// Makes the look of the Grimoire: its pages and cover from scans of real old books, and the uneven outline of its leaves.
// node tools/tome.mjs            fetches missing scans into build/art-src, writes ui/public/tex
import fs from "node:fs";
import path from "node:path";
import {chromium} from "@playwright/test";

const root = path.resolve(import.meta.dirname, ".."), src = path.join(root, "build/art-src"), out = path.join(root, "ui/public/tex");
fs.mkdirSync(src, {recursive: true});
const SCANS = {leaf: "Old paper6.jpg", cover: "Dendrologiae naturalis scilicet arborum historiae libri duo - Upper cover (Davis877).jpg"};
const headers = {"user-agent": "art-fetch/1.0 (personal offline use)"};
for (const [k, title] of Object.entries(SCANS)) {
	const f = path.join(src, `tome-${k}.jpg`);
	if (fs.existsSync(f)) continue;
	const j = await (await fetch(`https://commons.wikimedia.org/w/api.php?action=query&format=json&titles=${encodeURIComponent(`File:${title}`)}&prop=imageinfo&iiprop=url&iiurlwidth=1600`, {headers})).json();
	const r = await fetch(Object.values(j.query.pages)[0].imageinfo[0].thumburl, {headers});
	if (!r.ok) throw new Error(`${title}: ${r.status}`);
	fs.writeFileSync(f, Buffer.from(await r.arrayBuffer()));
}

const browser = await chromium.launch({channel: "msedge"}), page = await browser.newPage();
const draw = (k, fn, more) => page.evaluate(async ({data, body, more}) => {
	const img = await createImageBitmap(await (await fetch(`data:image/jpeg;base64,${data}`)).blob());
	const c = new Function("img", "more", `return (${body})(img, more)`)(img, more);
	return c.toDataURL("image/webp", more.q).split(",")[1];
}, {data: fs.readFileSync(path.join(src, `tome-${k}.jpg`)).toString("base64"), body: fn.toString(), more});
const save = (name, b64) => { fs.writeFileSync(path.join(out, name), Buffer.from(b64, "base64")); console.log(name, Math.round(b64.length * .75 / 1024), "KB"); };

// The scan is a right-hand leaf. Turned upside down it is a left-hand one, and no stain stands twice in the same place
const leaf = (img, m) => {
	const c = document.createElement("canvas"); c.width = m.w; c.height = m.h;
	const g = c.getContext("2d");
	g.filter = "saturate(.6) brightness(1.02)";
	if (m.turn) { g.translate(m.w, m.h); g.rotate(Math.PI); }
	g.drawImage(img, img.width * .02, img.height * .015, img.width * .955, img.height * .97, 0, 0, m.w, m.h);
	g.setTransform(1, 0, 0, 1, 0, 0);
	// A little darker and browner than the scanner saw it, so that ink and candlelight belong together
	g.filter = "none"; g.globalCompositeOperation = "multiply"; g.fillStyle = "#f3e4c6"; g.fillRect(0, 0, m.w, m.h);
	return c;
};
save("leaf-right.webp", await draw("leaf", leaf, {w: 880, h: 1180, q: .72}));
save("leaf-left.webp", await draw("leaf", leaf, {w: 880, h: 1180, q: .72, turn: true}));

// The near half of the cover, mirrored, lies open under the pages. Its tooled border is what shows
/** The same binding in the leather and the metal of each place: [leather, metal], see places.css. */
const BOUND = {"": null, "-moons": [[34, 46, 92], [206, 216, 236]], "-glade": [[34, 62, 26], [226, 204, 112]], "-lair": [[44, 17, 11], [224, 140, 72]], "-sea": [[14, 56, 62], [214, 190, 122]], "-castle": [[46, 12, 20], [150, 130, 122]], "-frost": [[28, 62, 100], [226, 236, 246]], "-temple": [[32, 56, 112], [236, 204, 128]]};
for (const [place, bound] of Object.entries(BOUND)) save(`cover${place}.webp`, await draw("cover", (img, m) => {
	const c = document.createElement("canvas"); c.width = m.w; c.height = m.h;
	const g = c.getContext("2d"), [x, y, w, h] = m.crop.map((v, i) => v * (i % 2 ? img.height : img.width));
	g.filter = "saturate(1.3) contrast(1.12) brightness(.82)";
	g.drawImage(img, x, y, w, h, m.w / 2, 0, m.w / 2, m.h);
	g.translate(m.w, 0); g.scale(-1, 1); g.drawImage(img, x, y, w, h, m.w / 2, 0, m.w / 2, m.h);
	if (m.bound) {
		// Gold is yellower and brighter than the red leather around it. Each keeps its own light and dark
		const d = g.getImageData(0, 0, m.w, m.h), p = d.data, soft = (a, b, v) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
		for (let i = 0; i < p.length; i += 4) {
			const [r, gr, b] = [p[i], p[i + 1], p[i + 2]], l = (r * .5 + gr * .4 + b * .1) / 255, gold = soft(.42, .66, gr / (r + 1)) * soft(.16, .34, l);
			for (let k = 0; k < 3; k++) p[i + k] = m.bound[0][k] * Math.min(2.6, l * 3.4) * (1 - gold) + m.bound[1][k] * Math.min(1.25, l * 1.55) * gold;
		}
		g.putImageData(d, 0, 0);
	}
	return c;
}, {w: 1100, h: 730, q: .72, crop: [.47, .0275, .412, .934], bound}));

/** A leaf cut by hand: the outer edges wander, and towards the spine the paper sinks into the fold. */
function outline (seed, left) {
	let s = seed;
	const rnd = () => ((s = Math.imul(s ^ (s >>> 15), 2246822519) + 0x9e3779b9 | 0) >>> 0) / 2 ** 32;
	const walk = (n, amp) => { let v = 0; return Array.from({length: n + 1}, () => (v = v * .72 + (rnd() - .5) * amp, Math.abs(v) + (rnd() > .965 ? rnd() * amp * 1.6 : 0))); };
	const fold = x => 9 * Math.exp(-x / 46) + 3.2 * (x / 1000) ** 2, pt = (x, y) => `${(left ? 1000 - x : x).toFixed(1)} ${y.toFixed(1)}`;
	const top = walk(70, 2.6), side = walk(90, 4.6), low = walk(70, 2.6);
	const pts = [...top.map((v, i) => pt(i / 70 * 995, fold(i / 70 * 1000) + v)), ...side.map((v, i) => pt(997 - v, 6 + i / 90 * 988)), ...low.map((v, i) => pt((1 - i / 70) * 995, 1000 - fold((1 - i / 70) * 1000) * .8 - v))];
	return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1000 1000" preserveAspectRatio="none"><path d="M${pts.join("L")}Z"/></svg>`;
}
fs.writeFileSync(path.join(out, "cut-left.svg"), outline(11, true));
fs.writeFileSync(path.join(out, "cut-right.svg"), outline(29, false));

/** The ground of a painted initial: a vine that winds in on itself, light on dark, as the scribes of the 15th century drew it. */
function vine () {
	const parts = [], leaf = (x, y, a, r) => { const p = (d, t) => `${(x + d * r * Math.cos(a + t)).toFixed(1)} ${(y + d * r * Math.sin(a + t)).toFixed(1)}`; return `M${x.toFixed(1)} ${y.toFixed(1)}Q${p(.75, -.75)} ${p(1.5, 0)}Q${p(.75, .75)} ${x.toFixed(1)} ${y.toFixed(1)}Z`; };
	for (const [cx, cy, from, dir, size] of [[33, 35, 2.4, 1, 27], [68, 66, 5.5, 1, 27], [74, 25, .6, -1, 17], [26, 76, 3.7, -1, 17]]) {
		const pts = Array.from({length: 46}, (_, i) => { const t = i / 45, r = size * (1 - t * .84), a = from + dir * t * 8.2; return [cx + r * Math.cos(a), cy + r * Math.sin(a), a]; });
		parts.push(`<path d="M${pts.map(p => `${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join("L")}" fill="none" stroke="#e9d3a0" stroke-width="2.1" stroke-linecap="round"/>`);
		const leaves = pts.filter((_, i) => i % 6 === 3 && i < 40).flatMap(([x, y, a], i) => [leaf(x, y, a + (i % 2 ? .5 : -.4), 6.4), leaf(x, y, a + Math.PI + .5 * dir, 4.6)]);
		parts.push(`<path d="${leaves.join("")}" fill="#e9d3a0"/><circle cx="${pts.at(-1)[0].toFixed(1)}" cy="${pts.at(-1)[1].toFixed(1)}" r="3.2" fill="#d9a441"/>`);
	}
	return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><rect width="100" height="100" fill="#5d1612"/><g opacity=".72">${parts.join("")}</g><rect x="2" y="2" width="96" height="96" fill="none" stroke="#d9b766" stroke-width="2.4"/><rect x="5.4" y="5.4" width="89.2" height="89.2" fill="none" stroke="#d9b766" stroke-width=".8"/></svg>`;
}
const INITIAL = {"": ["#5d1612", "#e9d3a0", "#d9a441", "#d9b766"], "-moons": ["#1c2750", "#d6deee", "#a51f3d", "#aab6cc"], "-glade": ["#28451a", "#ece6b4", "#d3b855", "#cdb257"], "-lair": ["#3a120a", "#f3c795", "#e2561c", "#d98c48"], "-sea": ["#10464e", "#ebe2bd", "#c9ab62", "#c9ab62"], "-castle": ["#4c0a14", "#d8c9c0", "#b3a3a0", "#97847f"], "-frost": ["#1b426c", "#e6eff8", "#9fc0de", "#b9cadb"], "-temple": ["#213c72", "#f4e4ba", "#e2b765", "#d9b159"]};
for (const [place, [ground, plant, berry, frame]] of Object.entries(INITIAL)) fs.writeFileSync(path.join(out, `initial${place}.svg`), vine().replaceAll("#5d1612", ground).replaceAll("#e9d3a0", plant).replaceAll("#d9a441", berry).replaceAll("#d9b766", frame));
await browser.close();
