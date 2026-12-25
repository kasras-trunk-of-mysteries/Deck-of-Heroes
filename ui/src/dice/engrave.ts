// Cuts the numbers and drawings into the faces. The result is one picture of all seventy faces: red is where ink lies, green how deep the cut is.
import cinzel from "@fontsource/cinzel-decorative/files/cinzel-decorative-latin-900-normal.woff2?url";
import metamorphous from "@fontsource/metamorphous/files/metamorphous-latin-400-normal.woff2?url";
import rocker from "@fontsource/new-rocker/files/new-rocker-latin-400-normal.woff2?url";
import pirata from "@fontsource/pirata-one/files/pirata-one-latin-400-normal.woff2?url";
import uncial from "@fontsource/uncial-antiqua/files/uncial-antiqua-latin-400-normal.woff2?url";
import {DICE, SOLID, type Die, type Face} from "./solids.ts";
import {outline, type Theme} from "./themes.ts";

const FILES: Record<string, string> = {"Cinzel Decorative": cinzel, "Metamorphous": metamorphous, "New Rocker": rocker, "Pirata One": pirata, "Uncial Antiqua": uncial};
const fonts = new Map<string, Promise<unknown>>();
const font = (t: Theme) => { if (!fonts.has(t.font)) fonts.set(t.font, new FontFace(t.font, `url(${FILES[t.font]})`, {weight: String(t.weight)}).load().then(f => document.fonts.add(f))); return fonts.get(t.font)!; };

export const TILE = 256, ACROSS = 10, DOWN = 7;
/** The first tile of each die. */
export const FIRST = Object.fromEntries(DICE.map((d, i) => [d, DICE.slice(0, i).reduce((n, x) => n + SOLID[x].faces.length, 0)])) as Record<Die, number>;

/** Number height, where it stands, drawing size, where that stands. All in centimetres, up is towards the tip of the face. */
const PLAN: Record<Die, [number, number, number, number]> = {d4: [.38, .64, .62, 0], d6: [.68, -.3, .66, .36], d8: [.54, -.13, .43, .43], d10: [.5, -.12, .38, .44], d100: [.43, -.12, .36, .41], d12: [.44, -.16, .38, .3], d20: [.36, -.1, .28, .31]};

const inked = "rgb(255 255 0)", drawn = "rgb(225 255 0)", lined = "rgb(105 190 0)";
function face (g: CanvasRenderingContext2D, die: Die, f: Face, i: number, t: Theme): void {
	const s = TILE / 2 / f.half, [size, at, art, over] = PLAN[die];
	const write = (text: string, x: number, y: number, h: number, room: number, angle = 0) => {
		g.save(); g.translate(x * s, -y * s); g.rotate(angle);
		g.font = `${t.weight} 100px "${t.font}"`;
		const m = g.measureText(text), high = g.measureText("8"), tall = high.actualBoundingBoxAscent + high.actualBoundingBoxDescent, k = Math.min(h * s / tall, room * s / (m.actualBoundingBoxLeft + m.actualBoundingBoxRight));
		g.scale(k, k);
		g.fillStyle = inked;
		const mid = (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2;
		g.fillText(text, (m.actualBoundingBoxLeft - m.actualBoundingBoxRight) / 2, mid);
		// Without the line nobody could tell a 6 from a 9
		if (/^[69]$/.test(text) && die !== "d6" && die !== "d8") { const w = (m.actualBoundingBoxLeft + m.actualBoundingBoxRight) * .92; g.fillRect(-w / 2, (m.actualBoundingBoxAscent + m.actualBoundingBoxDescent) / 2 + 9, w, 11); }
		g.restore();
	};
	const draw = (name: Theme["art"][number], y: number, h: number) => { g.save(); g.translate(0, -y * s); g.scale(h * s / 512, h * s / 512); g.translate(-256, -256); g.fillStyle = drawn; g.fill(new Path2D(outline(name))); g.restore(); };
	const top = f.value === Math.max(...SOLID[die].faces.map(x => x.value));
	const pic = t.art[top ? 0 : 1 + i % 2];
	// A thin line runs along the edges
	const inset = 1 - .115 / f.room;
	g.beginPath(); f.corners.forEach(([x, y], k) => (k ? g.lineTo(x * s * inset, -y * s * inset) : g.moveTo(x * s * inset, -y * s * inset))); g.closePath();
	g.lineWidth = .02 * s; g.strokeStyle = lined; g.lineJoin = "round"; g.stroke();
	draw(pic, over, art);
	if (f.marks) f.corners.forEach(([x, y], k) => { const l = Math.hypot(x, y); write(f.marks![k], x / l * at, y / l * at, size, .4, Math.atan2(x, y)); });
	else write(f.label, 0, at, size, die === "d6" ? 1 : die === "d8" ? .72 : die === "d12" ? .7 : die === "d20" ? .52 : .74);
}

export async function engrave (t: Theme): Promise<HTMLCanvasElement> {
	await font(t);
	const c = document.createElement("canvas");
	c.width = TILE * ACROSS; c.height = TILE * DOWN;
	const g = c.getContext("2d", {willReadFrequently: false})!;
	g.fillStyle = "#000"; g.fillRect(0, 0, c.width, c.height);
	for (const d of DICE) SOLID[d].faces.forEach((f, i) => {
		const n = FIRST[d] + i;
		g.save(); g.beginPath(); g.rect(n % ACROSS * TILE, Math.floor(n / ACROSS) * TILE, TILE, TILE); g.clip();
		g.translate((n % ACROSS + .5) * TILE, (Math.floor(n / ACROSS) + .5) * TILE);
		face(g, d, f, i, t);
		g.restore();
	});
	return c;
}
