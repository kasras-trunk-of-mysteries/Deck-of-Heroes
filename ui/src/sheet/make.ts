// The finished PDF: the official sheet of the hero's edition, filled in, and behind it every text in full.
import {PDFDocument} from "pdf-lib";
import type {Feature} from "../../../engine/index.ts";
import {bridge} from "../lib/bridge.ts";
import {game} from "../lib/game.svelte.ts";
import {portrait} from "../lib/portrait.ts";
import {official} from "./official.ts";
import {boxesOf, paper} from "./paper.ts";
import bold from "./pens/pen-bold.ttf?url";
import pen from "./pens/pen.ttf?url";

const read = async (url: string): Promise<Uint8Array> => { const r = await fetch(url); if (!r.ok) throw new Error("A file of the character sheet is missing."); return new Uint8Array(await r.arrayBuffer()); };
const png = async (c: HTMLCanvasElement): Promise<Uint8Array> => new Uint8Array(await (await new Promise<Blob>((ok, no) => c.toBlob(b => (b ? ok(b) : no(new Error("no picture"))), "image/png"))).arrayBuffer());

async function picture (url: string): Promise<Uint8Array | null> {
	try {
		const img = new Image(); img.src = url; await img.decode();
		const k = Math.min(1, 900 / Math.max(img.naturalWidth, img.naturalHeight)), c = document.createElement("canvas");
		c.width = Math.round(img.naturalWidth * k); c.height = Math.round(img.naturalHeight * k);
		c.getContext("2d")!.drawImage(img, 0, 0, c.width, c.height);
		return await png(c);
	} catch { return null; /* A sheet without a portrait is better than none */ }
}
/** Letters the pen doesn't know. The browser has fonts for them all, and knows which way they run. */
async function painted (text: string, width: number, height: number, size: number): Promise<Uint8Array> {
	const k = 5, c = document.createElement("canvas"), g = c.getContext("2d")!;
	c.width = Math.ceil(width * k); c.height = Math.ceil(height * k);
	const right = /^[^\p{L}]*[\p{Script=Arabic}\p{Script=Hebrew}]/u.test(text), many = height > 24, lines: string[] = [];
	for (; ; size -= .5) {
		g.font = `500 ${size * k}px "Alegreya Sans", "Segoe UI", sans-serif`; lines.length = 0;
		for (const line of text.split("\n")) { let now = ""; for (const w of line.split(" ")) { const more = now ? `${now} ${w}` : w; if (many && now && g.measureText(more).width > (width - 4) * k) { lines.push(now); now = w; } else now = more; } lines.push(now); }
		if (size <= 5 || lines.length * size * 1.3 <= height && lines.every(l => g.measureText(l).width <= (width - 4) * k)) break;
	}
	g.fillStyle = "#171a38"; g.direction = right ? "rtl" : "ltr"; g.textAlign = "start"; g.textBaseline = many ? "top" : "middle";
	for (const [i, l] of lines.entries()) g.fillText(l, right ? c.width - 2 * k : 2 * k, many ? (1 + i * size * 1.3) * k : c.height / 2);
	return png(c);
}

export async function makeSheet (features: Feature[]): Promise<Uint8Array> {
	const hero = game.hero!, sheet = game.sheet!, db = game.db!;
	const [blank, text, heavy, image, rest] = await Promise.all([game.blank(hero.edition), read(pen), read(bold), hero.edition === "2014" ? picture(portrait(hero)) : null, bridge.pages()]);
	const copies = official({hero, sheet, db, features, boxes: await boxesOf(await PDFDocument.load(blank))});
	return paper({blank, copies, fonts: {text, bold: heavy}, rest, paint: painted, picture: image, title: hero.name || "Unnamed hero"});
}
