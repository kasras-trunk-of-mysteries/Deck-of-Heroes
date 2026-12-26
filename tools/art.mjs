// Turns the public-domain pictures listed in art/art.json into card pictures.
// node tools/art.mjs            fetch missing originals, crop and grade everything
// node tools/art.mjs --sheet    also lay all cards out in build/art-sheet.html
// "crop" in art.json is [left, top, width] as fractions of the picture. The height follows from the card's 4:5 shape.
import fs from "node:fs";
import path from "node:path";
import {chromium} from "@playwright/test";

const root = path.resolve(import.meta.dirname, "..");
const list = JSON.parse(fs.readFileSync(path.join(root, "art/art.json"), "utf8"));
const src = path.join(root, "build/art-src");
const out = path.join(root, "ui/public/art");
fs.mkdirSync(src, {recursive: true});
const W = 640, H = 800;
const file = k => k.replace("/", "-").replaceAll(" ", "-");
const wait = ms => new Promise(r => setTimeout(r, ms));

if (!process.argv.includes("--no-fetch")) for (const [k, a] of Object.entries(list)) {
	const f = path.join(src, `${file(k)}.img`);
	if (fs.existsSync(f) && fs.readFileSync(f + ".url", "utf8") === a.url) continue;
	for (let t = 0; ; t++) {
		const r = await fetch(a.url, {headers: {"user-agent": "art-fetch/1.0 (personal offline use)"}, signal: AbortSignal.timeout(45000)}).catch(e => ({ok: false, status: e.message}));
		const body = r.ok ? await r.arrayBuffer().catch(() => null) : null;
		if (body) {
			fs.writeFileSync(f, Buffer.from(body));
			fs.writeFileSync(f + ".url", a.url);
			console.log(`fetched ${k}`);
			break;
		}
		if (t === 8) throw new Error(`${k}: ${r.status}`);
		console.log(`${k}: ${r.status}, asked to wait ${r.headers?.get("retry-after") ?? "a while"}`);
		await wait(1000 * (Number(r.headers?.get("retry-after")) || 20 * (t + 1)));
	}
	await wait(1500);
}

const browser = await chromium.launch({channel: "msedge"});
const page = await browser.newPage();
await page.setContent("<canvas id=c></canvas>");
const got = Object.entries(list).filter(([k]) => fs.existsSync(path.join(src, `${file(k)}.img.url`)));
for (const [k, a] of got) {
	const data = fs.readFileSync(path.join(src, `${file(k)}.img`)).toString("base64");
	const webp = await page.evaluate(async ({data, crop, W, H}) => {
		const img = await createImageBitmap(await (await fetch(`data:image/png;base64,${data}`)).blob());
		const w0 = img.width, h0 = img.height;
		let w = crop ? crop[2] * w0 : Math.min(w0, h0 * W / H);
		let h = w * H / W;
		if (h > h0) { h = h0; w = h * W / H; }
		const x = crop ? Math.min(crop[0] * w0, w0 - w) : (w0 - w) / 2, y = crop ? Math.min(crop[1] * h0, h0 - h) : (h0 - h) / 2;
		const c = document.getElementById("c");
		c.width = W; c.height = H;
		const g = c.getContext("2d", {willReadFrequently: true});
		g.imageSmoothingQuality = "high";
		// Some drawings come without a background
		g.fillStyle = "#e9dcc0";
		g.fillRect(0, 0, W, H);
		g.drawImage(img, x, y, w, h, 0, 0, W, H);
		// One warm, candle-lit look for the whole deck: grey pictures turn sepia, colours lose a little coldness
		const d = g.getImageData(0, 0, W, H), p = d.data;
		for (let i = 0; i < p.length; i += 4) {
			const l = (0.3 * p[i] + 0.59 * p[i + 1] + 0.11 * p[i + 2]) / 255;
			const sat = (Math.max(p[i], p[i + 1], p[i + 2]) - Math.min(p[i], p[i + 1], p[i + 2])) / 255;
			const s = 0.16 + 0.7 * Math.max(0, 1 - sat * 7);
			const tone = [Math.min(1, l * 1.02 + 0.055), l * 0.9 + 0.03, l * 0.7 + 0.012];
			for (let j = 0; j < 3; j++) p[i + j] = 255 * (p[i + j] / 255 * (1 - s) + tone[j] * s);
		}
		g.putImageData(d, 0, 0);
		return c.toDataURL("image/webp", 0.82).split(",")[1];
	}, {data, crop: a.crop, W, H});
	const f = path.join(out, `${file(k)}.webp`);
	fs.mkdirSync(path.dirname(f), {recursive: true});
	fs.writeFileSync(f, Buffer.from(webp, "base64"));
}
await browser.close();

const keys = Object.keys(list);
fs.writeFileSync(path.join(root, "art/CREDITS.md"), `# Pictures\n\nThe pictures are in the public domain, or free to use under the licence named beside them. They were cropped to card shape and toned to match.\n\n| Card | Picture | Artist | Year | Licence | Source |\n|---|---|---|---|---|---|\n${keys.map(k => { const a = list[k]; return `| ${k} | ${a.title.replaceAll("|", " ")} | ${a.artist} | ${a.year} | ${a.licence} | [Wikimedia Commons](${a.page}) |`; }).join("\n")}

# Textures

| Used for | Texture | Licence | Source |
|---|---|---|---|
| The table | Wood Cabinet Worn Long | CC0 | [Poly Haven](https://polyhaven.com/a/wood_cabinet_worn_long) |
| Card edges and backs | Brown Leather | CC0 | [Poly Haven](https://polyhaven.com/a/brown_leather) |
| Sheets and books | Paper005 | CC0 | [ambientCG](https://ambientcg.com/view?id=Paper005) |
| The table in Three Moons | Black Painted Planks | CC0 | [Poly Haven](https://polyhaven.com/a/black_painted_planks) |
| The table in the Elven Glade | Moss Wood | CC0 | [Poly Haven](https://polyhaven.com/a/moss_wood) |
| The table in the Dragon's Lair | Dark Rock | CC0 | [Poly Haven](https://polyhaven.com/a/dark_rock) |
| The table in the Captain's Cabin | Blue Painted Planks | CC0 | [Poly Haven](https://polyhaven.com/a/blue_painted_planks) |
| The table in the Haunted Castle | Dark Paneled Wood | CC0 | [Poly Haven](https://polyhaven.com/a/dark_paneled_wood) |
| The table in the Frozen North | Marble012 | CC0 | [ambientCG](https://ambientcg.com/view?id=Marble012) |
| The table in the Sunlit Temple | Marble021 | CC0 | [ambientCG](https://ambientcg.com/view?id=Marble021) |
| Paper in the glade, the north and the temple | Paper001 | CC0 | [ambientCG](https://ambientcg.com/view?id=Paper001) |
| Paper in the castle | Paper003 | CC0 | [ambientCG](https://ambientcg.com/view?id=Paper003) |
| Paper in the lair and the cabin | Paper006 | CC0 | [ambientCG](https://ambientcg.com/view?id=Paper006) |\n| Pages of the Grimoire | Old paper6 | Public domain | [Wikimedia Commons](https://commons.wikimedia.org/wiki/File:Old_paper6.jpg) |\n| Cover of the Grimoire | Dendrologiae naturalis scilicet arborum historiae libri duo, upper cover (British Library, Davis877), 17th century | CC0 | [Wikimedia Commons](https://commons.wikimedia.org/wiki/File:Dendrologiae_naturalis_scilicet_arborum_historiae_libri_duo_-_Upper_cover_(Davis877).jpg) |

# Fonts

Almendra by Ana Sanfelippo, Alegreya and Alegreya SC by Juan Pablo del Peral (Huerta Tipográfica), IM Fell English by Igino Marini. Titles in the other places: Caudex by Hjort Nidudsson, Macondo by John Vargas Beltrán, Grenze Gotisch by Omnibus-Type, Cinzel by Natanael Gama, and New Rocker, Metamorphous and IM Fell English SC by the people named here. On the dice: Cinzel Decorative by Natanael Gama, Metamorphous by Sorkin Type, New Rocker by Pablo Impallari, Brenda Gallo and Rodrigo Fuenzalida, Pirata One by Rodrigo Fuenzalida and Nicolas Massi, Uncial Antiqua by Astigmatic. All under the SIL Open Font License 1.1.\n\n# Drawings on the dice\n\nIcons made by Lorc, Delapouite and other contributors of [game-icons.net](https://game-icons.net), under [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/). They were engraved into the faces, otherwise unchanged. \`tools/drawings.mjs\` lists them.\n\n# Programs inside\n\nThe dice fall by the physics of [Rapier](https://rapier.rs) by Dimforge, under the Apache License 2.0.
`);
if (process.argv.includes("--sheet")) fs.writeFileSync(path.join(root, "build/art-sheet.html"), `<meta charset=utf8><body style="margin:0;background:#1b120b;color:#e9dcc0;font:14px sans-serif;display:grid;grid-template-columns:repeat(9,1fr);gap:8px;padding:8px">${got.map(([k]) => `<div><img src="../ui/public/art/${file(k)}.webp" style="width:100%"><br>${k}</div>`).join("")}`);
console.log(`${got.length} of ${Object.keys(list).length} pictures, ${Math.round(got.reduce((n, [k]) => n + fs.statSync(path.join(out, `${file(k)}.webp`)).size, 0) / 1024)} KB`);
