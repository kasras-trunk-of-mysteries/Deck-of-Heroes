// Dice for computers without a graphics card that can follow light: the same tray, seen from the same place, simply painted.
import {engrave, FIRST, ACROSS, TILE} from "./engrave.ts";
import {dot, SOLID, turn, type Quat, type V3} from "./solids.ts";
import type {Theme} from "./themes.ts";
import type {Tray} from "./throw.ts";
import {viewOf, type Scene, type Spot} from "./tracer.ts";

const screen = (c: V3, k: number): string => `rgb(${c.map(v => Math.round(255 * Math.min(1, Math.max(0, v * k)) ** (1 / 2.2))).join(" ")})`;
const LAMP: V3 = [-.42, .82, -.38];

export class Plain {
	private g: CanvasRenderingContext2D; private theme?: Theme; private ink?: HTMLCanvasElement;
	gathered = 0; lost = false;
	canvas: HTMLCanvasElement;
	private wood: V3 = [.2, .075, .03]; private table: string;
	constructor (canvas: HTMLCanvasElement, table = "tex/table.webp") { this.canvas = canvas; this.table = table; this.g = canvas.getContext("2d")!; }
	/** The rim takes the colour the table has on the whole. */
	async ready (): Promise<void> {
		const load = new Image(), c = document.createElement("canvas"); load.src = this.table; c.width = c.height = 1;
		try { await load.decode(); const g = c.getContext("2d")!; g.imageSmoothingQuality = "high"; g.drawImage(load, 0, 0, 1, 1); this.wood = [...g.getImageData(0, 0, 1, 1).data].slice(0, 3).map(v => (v / 255) ** 2.2 * 1.15) as V3; } catch { /* plain brown wood, then */ }
	}
	async wear (t: Theme): Promise<void> {
		const cut = await engrave(t), c = document.createElement("canvas"), g = c.getContext("2d")!;
		c.width = cut.width; c.height = cut.height;
		g.drawImage(cut, 0, 0);
		const d = g.getImageData(0, 0, c.width, c.height), col = t.glow[0] ? [255, 150, 50] : t.ink.map(v => 255 * v ** (1 / 2.2));
		for (let i = 0; i < d.data.length; i += 4) { d.data[i + 3] = d.data[i]; d.data[i] = col[0]; d.data[i + 1] = col[1]; d.data[i + 2] = col[2]; }
		g.putImageData(d, 0, 0);
		this.ink = c; this.theme = t; this.gathered = 0;
	}
	slow (): void { /* always quick enough */ }
	end (): void { /* nothing to give back */ }
	draw (s: Scene, tray: Tray, spot: Spot): void {
		const {g, theme: t, canvas: {width: W, height: H}} = this;
		if (!t || !W || !H) return;
		const v = viewOf(tray, W / H, spot), w = Math.hypot(...v.right), h = Math.hypot(...v.up);
		const see = (p: V3): [number, number] => {
			const r: V3 = [p[0] - v.eye[0], p[1] - v.eye[1], p[2] - v.eye[2]], z = dot(r, v.front);
			return [(dot(r, v.right) / w / w / z + 1) / 2 * W, (1 - dot(r, v.up) / h / h / z) / 2 * H];
		};
		const shape = (points: V3[], fill: string) => { g.beginPath(); points.forEach((p, i) => { const [x, y] = see(p); if (i) g.lineTo(x, y); else g.moveTo(x, y); }); g.closePath(); g.fillStyle = fill; g.fill(); };
		const X = tray.wide / 2, Z = tray.deep / 2, R = .75, T = 1.05, wood = this.wood;
		g.setTransform(1, 0, 0, 1, 0, 0);
		g.fillStyle = "#120a06"; g.fillRect(0, 0, W, H);
		shape([[-X - R, 0, Z + R], [X + R, 0, Z + R], [X + R, T, Z + R], [-X - R, T, Z + R]], screen(wood, .25));
		shape([[-X - R, T, -Z - R], [X + R, T, -Z - R], [X + R, T, Z + R], [-X - R, T, Z + R]], screen(wood, .8));
		shape([[-X, T, -Z], [X, T, -Z], [X, T, Z], [-X, T, Z]], screen(wood, .2));
		shape([[-X, 0, -Z], [X, 0, -Z], [X, 0, Z], [-X, 0, Z]], screen(t.felt, 1.7));
		// The front beam hides the edge of the lining behind it
		shape([[-X - R, T, Z], [X + R, T, Z], [X + R, T, Z + R], [-X - R, T, Z + R]], screen(wood, .8));
		const dice = s.dice.map((d, i) => ({d, i, at: [s.at[i * 7], s.at[i * 7 + 1], s.at[i * 7 + 2]] as V3, q: [3, 4, 5, 6].map(k => s.at[i * 7 + k]) as Quat})).sort((a, b) => dot(b.at, v.front) - dot(a.at, v.front));
		for (const {d, at} of dice) {
			const [x, y] = see([at[0] + at[1] * .5, 0, at[2] + at[1] * .45]), [x2] = see([at[0] + at[1] * .5 + SOLID[d].r, 0, at[2]]), r = Math.abs(x2 - x) * 1.05, a = g.createRadialGradient(x, y, r * .3, x, y, r);
			a.addColorStop(0, "rgb(0 0 0 / .55)"); a.addColorStop(1, "rgb(0 0 0 / 0)");
			g.fillStyle = a; g.beginPath(); g.ellipse(x, y, r, r * .85, 0, 0, 7); g.fill();
		}
		for (const {d, i, at, q} of dice) SOLID[d].faces.forEach((f, k) => {
			const n = turn(q, f.n), put = (p: V3): V3 => { const a = turn(q, p); return [a[0] + at[0], a[1] + at[1], a[2] + at[2]]; }, c = put(f.c);
			if (dot(n, [c[0] - v.eye[0], c[1] - v.eye[1], c[2] - v.eye[2]]) >= 0) return;
			const light = (.22 + .95 * Math.max(0, dot(n, LAMP)) + (t.metal ? .5 * Math.max(0, dot(n, LAMP)) ** 6 : 0)) * (s.dim?.[i] ? .3 : 1);
			const on = (x: number, y: number): V3 => put([0, 1, 2].map(j => f.c[j] + f.right[j] * x + f.up[j] * y) as V3), corners = f.corners.map(([x, y]) => on(x, y));
			shape(corners, screen(t.a.map((a, j) => (a * .75 + t.b[j] * .25) + .015) as V3, light));
			g.strokeStyle = `rgb(255 240 210 / ${.12 + .2 * light})`; g.lineWidth = Math.max(1, W / 900); g.lineJoin = "round"; g.stroke();
			const o = see(on(0, 0)), r = see(on(.01, 0)), u = see(on(0, .01)), z = 200 * f.half / TILE, tile = FIRST[d] + k;
			g.save();
			g.setTransform((r[0] - o[0]) * z, (r[1] - o[1]) * z, -(u[0] - o[0]) * z, -(u[1] - o[1]) * z, o[0], o[1]);
			g.globalAlpha = s.dim?.[i] ? .4 : 1;
			g.drawImage(this.ink!, tile % ACROSS * TILE, Math.floor(tile / ACROSS) * TILE, TILE, TILE, -TILE / 2, -TILE / 2, TILE, TILE);
			g.restore();
		});
		this.gathered = 1e6;
	}
}
