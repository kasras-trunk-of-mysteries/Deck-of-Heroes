// Prepares the CC0 textures of every place to play: node tools/textures.mjs <folder with the originals> [place...]
// The folder holds <name>.jpg from Poly Haven (2k) and <name>/<name>_1K-JPG_Color.jpg from ambientCG. art/CREDITS.md names them all.
import fs from "node:fs";
import path from "node:path";
import {chromium} from "@playwright/test";
const from = path.resolve(process.argv[2]), only = process.argv.slice(3);
const out = path.resolve(import.meta.dirname, "../ui/public/tex");
fs.mkdirSync(out, {recursive: true});
const T = {w: 2048, h: 1280, q: .78}, P = {w: 1024, h: 1024, q: .72}, L = {w: 512, h: 512, q: .75, file: "brown_leather"};
// `gain` keeps the colours of the original and darkens them, `tone` takes only its light and dark and lays them over one colour
const jobs = [
	{name: "table", ...T, file: "wood_cabinet_worn_long", turn: true, gain: [.62, .52, .44], contrast: 1.12, q: .8},
	{name: "leather", ...L, gain: [.62, .5, .5], contrast: 1.15},
	{name: "paper", ...P, file: "Paper005", tone: [236, 221, 190], strength: 1.1},
	// Three Moons: planks painted the colour of the night
	{name: "table-moons", ...T, file: "black_painted_planks", turn: true, gain: [.8, 1, 1.5], contrast: 1.02, lift: 5},
	{name: "leather-moons", ...L, tone: [30, 38, 66], strength: .62},
	{name: "paper-moons", ...P, file: "Paper005", tone: [222, 225, 232], strength: .8},
	// Elven Glade: an old log under moss
	{name: "table-glade", ...T, file: "moss_wood", turn: true, gain: [.36, .42, .38], mute: .42, contrast: .92},
	{name: "leather-glade", ...L, tone: [38, 54, 32], strength: .62},
	{name: "paper-glade", ...P, file: "Paper001", tone: [233, 230, 200], strength: .9},
	// Dragon's Lair: black rock with veins of gold
	{name: "table-lair", ...T, file: "dark_rock", gain: [1.12, .92, .8], contrast: 1.25, lift: 2},
	{name: "leather-lair", ...L, tone: [48, 18, 13], strength: .62},
	{name: "paper-lair", ...P, file: "Paper006", tone: [226, 200, 162], strength: .8},
	// Captain's Cabin: planks that have seen a lot of water
	{name: "table-sea", ...T, file: "blue_painted_planks", gain: [.34, .46, .46], contrast: 1.02},
	{name: "leather-sea", ...L, tone: [20, 50, 56], strength: .62},
	{name: "paper-sea", ...P, file: "Paper006", tone: [231, 220, 188], strength: .75},
	// Haunted Castle: panelling as dark as old blood, and paper that was never meant to be read by day
	{name: "table-castle", ...T, file: "dark_paneled_wood", gain: [.62, .5, .62], contrast: 1.05},
	{name: "leather-castle", ...L, tone: [44, 26, 40], strength: .55},
	{name: "paper-castle", ...P, file: "Paper003", tone: [47, 37, 40], strength: .5},
	// Frozen North: a lake under ice
	{name: "table-frost", ...T, file: "Marble012", tone: [178, 194, 211], strength: .72},
	{name: "leather-frost", ...L, tone: [38, 62, 86], strength: .62},
	{name: "paper-frost", ...P, file: "Paper001", tone: [241, 243, 244], strength: 1},
	// Sunlit Temple: white marble
	{name: "table-temple", ...T, file: "Marble021", tone: [233, 226, 212], strength: 1.25},
	{name: "leather-temple", ...L, tone: [92, 36, 34], strength: .7},
	{name: "paper-temple", ...P, file: "Paper001", tone: [246, 235, 210], strength: 1},
].filter(j => !only.length || only.includes(j.name.split("-")[1] ?? "tavern"));
const browser = await chromium.launch({channel: "msedge"});
await Promise.all(jobs.map(async j => {
	const file = [path.join(from, `${j.file}.jpg`), path.join(from, j.file, `${j.file}_1K-JPG_Color.jpg`)].find(f => fs.existsSync(f));
	if (!file) return console.log(j.name, "left as it is, no original:", j.file);
	const page = await browser.newPage();
	const webp = await page.evaluate(async ({data, j}) => {
		const img = await createImageBitmap(await (await fetch(`data:image/jpeg;base64,${data}`)).blob());
		const c = document.createElement("canvas");
		c.width = j.w; c.height = j.h;
		const g = c.getContext("2d", {willReadFrequently: true});
		g.imageSmoothingQuality = "high";
		if (j.turn) { g.translate(j.w / 2, j.h / 2); g.rotate(Math.PI / 2); g.drawImage(img, -j.w / 2, -j.w / 2, j.w, j.w); g.setTransform(1, 0, 0, 1, 0, 0); } else if (j.w > j.h) g.drawImage(img, 0, (j.h - j.w) / 2, j.w, j.w); else g.drawImage(img, 0, 0, j.w, j.h);
		const d = g.getImageData(0, 0, j.w, j.h), p = d.data;
		let mean = 0;
		for (let i = 0; i < p.length; i += 4) mean += (p[i] + p[i + 1] + p[i + 2]) / 3;
		mean /= p.length / 4;
		for (let i = 0; i < p.length; i += 4) {
			const l = (p[i] + p[i + 1] + p[i + 2]) / 3, m = j.mute ?? 0;
			for (let k = 0; k < 3; k++) p[i + k] = j.tone ? j.tone[k] + (l - mean) * j.strength : ((p[i + k] * (1 - m) + l * m - 128) * (j.contrast ?? 1) + 128) * j.gain[k] + (j.lift ?? 0);
		}
		g.putImageData(d, 0, 0);
		return c.toDataURL("image/webp", j.q).split(",")[1];
	}, {data: fs.readFileSync(file).toString("base64"), j});
	await page.close();
	fs.writeFileSync(path.join(out, `${j.name}.webp`), Buffer.from(webp, "base64"));
	console.log(j.name, Math.round(webp.length * .75 / 1024), "KB");
}));
await browser.close();
