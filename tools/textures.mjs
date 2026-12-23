// Prepares the CC0 textures: node tools/textures.mjs <folder with the originals>
// Table and leather: Poly Haven "Wood Cabinet Worn Long" and "Brown Leather". Paper: ambientCG "Paper005" and "Paper001".
import fs from "node:fs";
import path from "node:path";
import {chromium} from "@playwright/test";
const from = path.resolve(process.argv[2]);
const out = path.resolve(import.meta.dirname, "../ui/public/tex");
fs.mkdirSync(out, {recursive: true});
const jobs = [
	{name: "table", file: "textures/wood_cabinet_worn_long_2k.jpg", w: 2048, h: 1280, turn: true, gain: [0.62, 0.52, 0.44], lift: 0, contrast: 1.12, q: 0.8},
	{name: "leather", file: "textures/brown_leather_1k.jpg", w: 512, h: 512, gain: [0.62, 0.5, 0.5], lift: 0, contrast: 1.15, q: 0.75},
	{name: "paper", file: "papers/Paper005/Paper005_1K-JPG_Color.jpg", w: 1024, h: 1024, tone: [236, 221, 190], strength: 1.1, q: 0.72},
];
const browser = await chromium.launch({channel: "msedge"});
const page = await browser.newPage();
await page.setContent("<canvas id=c></canvas>");
for (const j of jobs) {
	const data = fs.readFileSync(path.join(from, j.file)).toString("base64");
	const webp = await page.evaluate(async ({data, j}) => {
		const img = await createImageBitmap(await (await fetch(`data:image/jpeg;base64,${data}`)).blob());
		const c = document.getElementById("c");
		c.width = j.w; c.height = j.h;
		const g = c.getContext("2d", {willReadFrequently: true});
		if (j.turn) { g.translate(j.w / 2, j.h / 2); g.rotate(Math.PI / 2); g.drawImage(img, -j.w / 2, -j.w / 2, j.w, j.w); g.setTransform(1, 0, 0, 1, 0, 0); } else g.drawImage(img, 0, 0, j.w, j.h);
		const d = g.getImageData(0, 0, j.w, j.h), p = d.data;
		let mean = 0;
		for (let i = 0; i < p.length; i += 4) mean += (p[i] + p[i + 1] + p[i + 2]) / 3;
		mean /= p.length / 4;
		for (let i = 0; i < p.length; i += 4) {
			const l = (p[i] + p[i + 1] + p[i + 2]) / 3;
			for (let k = 0; k < 3; k++) p[i + k] = j.tone ? j.tone[k] + (l - mean) * j.strength : ((p[i + k] - 128) * j.contrast + 128) * j.gain[k] + j.lift;
		}
		g.putImageData(d, 0, 0);
		return c.toDataURL("image/webp", j.q).split(",")[1];
	}, {data, j});
	fs.writeFileSync(path.join(out, `${j.name}.webp`), Buffer.from(webp, "base64"));
	console.log(j.name, fs.statSync(path.join(out, `${j.name}.webp`)).size);
}
await browser.close();
