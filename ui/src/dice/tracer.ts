// Shows dice in a tray by following rays of light, on the graphics card. While dice move the picture is coarse and smoothed;
// as soon as they lie still, every new frame adds light to the last ones until it is as clean as a photograph.
import {engrave, FIRST} from "./engrave.ts";
import {FULL, SHOW, SMOOTH, SOFT, TRACE} from "./light.ts";
import {DICE, SOLID, type Die, type V3} from "./solids.ts";
import type {Theme} from "./themes.ts";
import type {Tray} from "./throw.ts";

/** One picture: seven numbers per die (place, turn), as in `Thrown.track`. `before`: the picture shown last, for motion blur. */
export interface Scene { dice: Die[]; at: ArrayLike<number>; before?: ArrayLike<number>; dim?: boolean[] }

export const MOST = 48;
const RIM = .75, TALL = 1.05, STEEP = 63 * Math.PI / 180, FOV = 26 * Math.PI / 180;

export interface View { eye: V3; right: V3; up: V3; front: V3 }
/** Where the camera is: how far it has come closer (1 is far enough to see the whole tray), and over which spot. */
export interface Spot { x: number; z: number; size: number }
export const WHOLE: Spot = {x: 0, z: 0, size: 1};
/** Nearer than this the camera never comes. */
export const NEAR = .62;
/** Right above these dice, as close as they all lie well inside an oval. If they are scattered, the whole tray stays in sight. */
export function near (at: ArrayLike<number>, tray: Tray): Spot {
	const n = at.length / 7, all = (k: number) => Array.from({length: n}, (_, i) => at[i * 7 + k]), mid = (v: number[]) => (Math.min(...v) + Math.max(...v)) / 2;
	if (!n) return WHOLE;
	const x = mid(all(0)), z = mid(all(2)), far = Math.max(...Array.from({length: n}, (_, i) => Math.hypot((Math.abs(at[i * 7] - x) + 1.5) / (tray.wide / 2 + .75), (Math.abs(at[i * 7 + 2] - z) + 1.5) / (tray.deep / 2 + .75))));
	const size = Math.max(NEAR, far / .74);
	// The top of a die looks as if it lay a little further back
	return size > .9 ? WHOLE : {x, z: z - .5, size};
}
/** From where the whole tray just fits into the picture, or from closer. */
export function viewOf (tray: Tray, shape: number, spot: Spot): View {
	const front: V3 = [0, -Math.sin(STEEP), -Math.cos(STEEP)], up: V3 = [0, Math.cos(STEEP), -Math.sin(STEEP)], h = Math.tan(FOV / 2), w = h * shape;
	const corners = [-1, 1].flatMap(x => [-1, 1].flatMap(z => [0, TALL].map((y): V3 => [x * (tray.wide / 2 + RIM), y, z * (tray.deep / 2 + RIM)])));
	const see = (far: number, lift: number) => corners.map(c => { const y = c[1] * up[1] + c[2] * up[2] - lift, z = c[1] * front[1] + c[2] * front[2] + far; return [Math.abs(c[0]) / z / w, y / z / h]; });
	let lo = 1, hi = 1000, lift = 0;
	for (let i = 0; i < 40; i++) {
		const far = (lo + hi) / 2, s = see(far, lift), top = Math.max(...s.map(p => p[1])), low = Math.min(...s.map(p => p[1]));
		lift += (top + low) / 2 * far * h * .8;
		if (Math.max(...s.map(p => p[0]), (top - low) / 2) > .985) lo = far; else hi = far;
	}
	const eye: V3 = [0, up[1] * lift - front[1] * hi, up[2] * lift - front[2] * hi];
	return {eye: [spot.x, eye[1] * spot.size, eye[2] * spot.size + spot.z], right: [w, 0, 0], up: [0, up[1] * h, up[2] * h], front};
}

/** Graphics cards that are none: the computer would paint every ray itself, and that takes far too long. */
export function canTrace (): boolean {
	const gl = document.createElement("canvas").getContext("webgl2", {powerPreference: "high-performance"});
	if (!gl) return false;
	const info = gl.getExtension("WEBGL_debug_renderer_info"), name = String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER));
	const good = !!gl.getExtension("EXT_color_buffer_float") && !/swiftshader|basic render|llvmpipe|software/i.test(name);
	gl.getExtension("WEBGL_lose_context")?.loseContext();
	return good;
}

/** Soft clouds that repeat without a seam, eight across: three made of four sizes each, and one plain. Marble, swirls, bone and velvet are cut from them. */
function clouds (): Float32Array {
	const N = 64, out = new Float32Array(N ** 3 * 4);
	let x = 987654321;
	const chance = () => { x ^= x << 13; x ^= x >>> 17; x ^= x << 5; return (x >>> 0) / 2 ** 32; };
	const add = (channel: number, cells: number, weight: number) => {
		const v = Float32Array.from({length: cells ** 3}, chance), step = N / cells;
		const soft = Array.from({length: N}, (_, i) => { const f = i / step, a = Math.floor(f), t = f - a; return [a, (a + 1) % cells, t * t * (3 - 2 * t)]; });
		for (let k = 0; k < N; k++) for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
			const [x0, x1, u] = soft[i], [y0, y1, w] = soft[j], [z0, z1, q] = soft[k], at = (a: number, b: number, c: number) => v[a + cells * (b + cells * c)];
			const plane = (c: number) => (at(x0, y0, c) * (1 - u) + at(x1, y0, c) * u) * (1 - w) + (at(x0, y1, c) * (1 - u) + at(x1, y1, c) * u) * w;
			out[(i + N * (j + N * k)) * 4 + channel] += weight * (plane(z0) * (1 - q) + plane(z1) * q);
		}
	};
	for (const c of [0, 1, 2]) for (const [cells, w] of [[8, .5], [16, .26], [32, .14], [64, .1]]) add(c, cells, w);
	add(3, 16, 1);
	return out;
}

interface Target { tex: WebGLTexture[]; frame: WebGLFramebuffer; w: number; h: number }

export class Tracer {
	private gl: WebGL2RenderingContext;
	private programs: Record<"trace" | "smooth" | "soft" | "show", WebGLProgram>;
	private spots = new Map<WebGLProgram, Map<string, WebGLUniformLocation | null>>();
	private planes: WebGLTexture; private dice: WebGLTexture; private ink: WebGLTexture; private wood: WebGLTexture; private cloud: WebGLTexture;
	private still?: Target; private moving?: Target; private pair: Target[] = []; private glow: Target[] = [];
	private theme?: Theme;
	private frame = 0;
	private timer: any; private asked: {q: WebGLQuery; size: number}[] = [];
	/** Which share of the points is worked out while dice move. It finds its own level on every graphics card. */
	share = .4;
	/** The same while they lie still. A strong card does every point. */
	private whole = .5;
	/** Milliseconds for one ray, as measured. Until that is known, pictures stay small: a weak card must not choke on the first one. */
	private each = 0; private tried = 0;
	/** Milliseconds the card took for the last picture. */
	took = 0;
	/** How many rays each point has gathered since the picture stands still. */
	gathered = 0;
	lost = false;

	canvas: HTMLCanvasElement;
	constructor (canvas: HTMLCanvasElement) {
		this.canvas = canvas;
		const gl = canvas.getContext("webgl2", {alpha: false, antialias: false, depth: false, powerPreference: "high-performance", desynchronized: false});
		if (!gl || !gl.getExtension("EXT_color_buffer_float")) throw new Error("This graphics card can't follow light");
		this.gl = gl;
		gl.getExtension("KHR_parallel_shader_compile"); gl.getExtension("OES_texture_float_linear");
		this.timer = gl.getExtension("EXT_disjoint_timer_query_webgl2");
		canvas.addEventListener("webglcontextlost", e => { e.preventDefault(); this.lost = true; });
		const make = (frag: string) => {
			const p = gl.createProgram()!;
			for (const [kind, text] of [[gl.VERTEX_SHADER, FULL], [gl.FRAGMENT_SHADER, frag]] as const) { const s = gl.createShader(kind)!; gl.shaderSource(s, text); gl.compileShader(s); gl.attachShader(p, s); }
			gl.linkProgram(p);
			return p;
		};
		this.programs = {trace: make(TRACE), smooth: make(SMOOTH), soft: make(SOFT), show: make(SHOW)};
		gl.bindVertexArray(gl.createVertexArray());
		const tex = (filter: number, wrap: number = gl.CLAMP_TO_EDGE) => { const t = gl.createTexture()!; gl.bindTexture(gl.TEXTURE_2D, t); for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, filter], [gl.TEXTURE_MAG_FILTER, filter === gl.NEAREST ? filter : gl.LINEAR], [gl.TEXTURE_WRAP_S, wrap], [gl.TEXTURE_WRAP_T, wrap]]) gl.texParameteri(gl.TEXTURE_2D, k, v); return t; };
		this.planes = tex(gl.NEAREST);
		const p = new Float32Array(60 * 7 * 4);
		DICE.forEach((d, k) => SOLID[d].faces.forEach((f, i) => p.set([...f.n, f.d, ...f.c, f.half, ...f.up, FIRST[d] + i], (k * 60 + i * 3) * 4)));
		gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, 60, 7, 0, gl.RGBA, gl.FLOAT, p);
		this.dice = tex(gl.NEAREST);
		gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, MOST, 5, 0, gl.RGBA, gl.FLOAT, null);
		this.ink = tex(gl.LINEAR_MIPMAP_LINEAR);
		this.wood = tex(gl.LINEAR_MIPMAP_LINEAR, gl.MIRRORED_REPEAT);
		gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([96, 60, 34, 255]));
		this.cloud = gl.createTexture()!;
		gl.activeTexture(gl.TEXTURE4); gl.bindTexture(gl.TEXTURE_3D, this.cloud);
		for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.REPEAT], [gl.TEXTURE_WRAP_T, gl.REPEAT], [gl.TEXTURE_WRAP_R, gl.REPEAT]]) gl.texParameteri(gl.TEXTURE_3D, k, v);
		gl.texImage3D(gl.TEXTURE_3D, 0, gl.RGBA16F, 64, 64, 64, 0, gl.RGBA, gl.FLOAT, clouds());
	}

	/** Waits until the card has understood the programs, without holding up the page. */
	async ready (): Promise<void> {
		const gl = this.gl, soon = gl.getExtension("KHR_parallel_shader_compile");
		const load = new Image(); load.src = "tex/table.webp";
		for (const p of Object.values(this.programs)) {
			while (soon && !this.lost && !gl.getProgramParameter(p, soon.COMPLETION_STATUS_KHR)) await new Promise(r => setTimeout(r, 30));
			if (!this.lost && !gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p) || gl.getAttachedShaders(p)!.map(s => gl.getShaderInfoLog(s)).join("\n"));
		}
		try { await load.decode(); gl.bindTexture(gl.TEXTURE_2D, this.wood); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, load); gl.generateMipmap(gl.TEXTURE_2D); } catch { /* plain brown wood, then */ }
	}
	async wear (t: Theme): Promise<void> {
		const cut = await engrave(t), gl = this.gl;
		gl.bindTexture(gl.TEXTURE_2D, this.ink);
		gl.texImage2D(gl.TEXTURE_2D, 0, gl.RG8, gl.RG, gl.UNSIGNED_BYTE, cut);
		gl.generateMipmap(gl.TEXTURE_2D);
		this.theme = t; this.gathered = 0;
	}
	/** The picture has changed: start gathering light anew. */
	fresh (): void { this.gathered = 0; }

	private set (p: WebGLProgram, name: string, ...v: number[]): void {
		const gl = this.gl;
		let m = this.spots.get(p); if (!m) this.spots.set(p, m = new Map());
		if (!m.has(name)) m.set(name, gl.getUniformLocation(p, name));
		const at = m.get(name)!;
		if (v.length === 1) gl.uniform1f(at, v[0]); else if (v.length === 2) gl.uniform2f(at, v[0], v[1]); else if (v.length === 3) gl.uniform3f(at, v[0], v[1], v[2]); else gl.uniform4f(at, v[0], v[1], v[2], v[3]);
	}
	private int (p: WebGLProgram, name: string, ...v: number[]): void {
		const gl = this.gl, at = gl.getUniformLocation(p, name);
		if (v.length === 1) gl.uniform1i(at, v[0]); else gl.uniform2i(at, v[0], v[1]);
	}
	private bind (p: WebGLProgram, name: string, unit: number, t: WebGLTexture): void { const gl = this.gl; gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, t); this.int(p, name, unit); }
	private target (old: Target | undefined, w: number, h: number, formats: [number, number, number][], filter: number): Target {
		if (old && old.w === w && old.h === h) return old;
		const gl = this.gl;
		if (old) { old.tex.forEach(t => gl.deleteTexture(t)); gl.deleteFramebuffer(old.frame); }
		const frame = gl.createFramebuffer()!;
		gl.activeTexture(gl.TEXTURE7); // a place no program looks at
		gl.bindFramebuffer(gl.FRAMEBUFFER, frame);
		const tex = formats.map(([i, f, t], k) => {
			const x = gl.createTexture()!;
			gl.bindTexture(gl.TEXTURE_2D, x);
			for (const [a, b] of [[gl.TEXTURE_MIN_FILTER, filter], [gl.TEXTURE_MAG_FILTER, filter], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, a, b);
			gl.texImage2D(gl.TEXTURE_2D, 0, i, w, h, 0, f, t, null);
			gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0 + k, gl.TEXTURE_2D, x, 0);
			return x;
		});
		gl.drawBuffers(tex.map((_, k) => gl.COLOR_ATTACHMENT0 + k));
		return {tex, frame, w, h};
	}
	private place (s: Scene): void {
		const gl = this.gl, d = new Float32Array(MOST * 5 * 4), n = Math.min(MOST, s.dice.length), b = s.before ?? s.at;
		for (let i = 0; i < n; i++) {
			const o = i * 7, k = DICE.indexOf(s.dice[i]), same = [3, 4, 5, 6].reduce((x, j) => x + s.at[o + j] * b[o + j], 0) < 0 ? -1 : 1, put = (row: number, v: number[]) => d.set(v, (row * MOST + i) * 4);
			put(0, [s.at[o], s.at[o + 1], s.at[o + 2], SOLID[s.dice[i]].r]); put(1, [b[o], b[o + 1], b[o + 2], 0]);
			put(2, [s.at[o + 3], s.at[o + 4], s.at[o + 5], s.at[o + 6]]); put(3, [b[o + 3] * same, b[o + 4] * same, b[o + 5] * same, b[o + 6] * same]);
			put(4, [k, SOLID[s.dice[i]].faces.length, s.dim?.[i] ? 1 : 0, i + 1]);
		}
		gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.dice);
		gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, MOST, 5, gl.RGBA, gl.FLOAT, d);
	}

	/** Paints one picture. `calm`: nothing moves, so it may add to the last one. */
	draw (s: Scene, tray: Tray, spot: Spot, calm: boolean): void {
		const gl = this.gl, t = this.theme, {width: W, height: H} = this.canvas;
		if (!t || this.lost || !W || !H) return;
		if (calm && this.timer && !this.each && this.tried++ < 40) calm = false;
		if (calm && !this.gathered) this.whole = this.each ? Math.max(.3, Math.min(1, Math.sqrt(32 / this.each / W / H))) : .5;
		const share = calm ? this.whole : this.share, w = Math.max(16, Math.round(W * share)), h = Math.max(16, Math.round(H * share));
		const formats: [number, number, number][] = [[gl.RGBA32F, gl.RGBA, gl.FLOAT], [gl.RGBA16F, gl.RGBA, gl.HALF_FLOAT]];
		let to: Target;
		if (calm) to = this.still = this.target(this.still, w, h, formats, gl.NEAREST); else { to = this.moving = this.target(this.moving, w, h, formats, gl.NEAREST); this.gathered = 0; }
		this.place(s);
		const p = this.programs.trace, view = viewOf(tray, W / H, spot), lampHigh = 24 + tray.deep * .9;
		gl.useProgram(p);
		this.bind(p, "uPlanes", 0, this.planes); this.bind(p, "uDice", 1, this.dice); this.bind(p, "uInk", 2, this.ink); this.bind(p, "uWood", 3, this.wood); gl.activeTexture(gl.TEXTURE4); gl.bindTexture(gl.TEXTURE_3D, this.cloud); this.int(p, "uCloud", 4);
		this.int(p, "uSize", w, h); this.int(p, "uCount", Math.min(MOST, s.dice.length)); this.int(p, "uFrame", ++this.frame & 0xffffff);
		// Two rays for each point, and more if the card has time for them
		const spp = calm ? 1 : this.each ? Math.max(2, Math.min(6, Math.floor(11 / this.each / w / h))) : 2;
		this.int(p, "uDeep", calm ? 11 : 7);
		this.set(p, "uEye", ...view.eye); this.set(p, "uRight", ...view.right); this.set(p, "uUp", ...view.up); this.set(p, "uFront", ...view.front);
		this.set(p, "uTray", tray.wide / 2, tray.deep / 2);
		// The brightest a single ray may be. A moving picture has too few of them to hide a spark
		this.set(p, "uMost", calm ? 9 : 2.6);
		// How many points of the engraving fall on one point of the screen
		this.set(p, "uTexel", 256 * view.eye[1] / Math.sin(STEEP) * Math.tan(FOV / 2) / h);
		this.set(p, "uLamp", -tray.wide * .3, lampHigh, -tray.deep * .42, 2.9);
		this.set(p, "uA", ...t.a); this.set(p, "uB", ...t.b); this.set(p, "uInkCol", ...t.ink); this.set(p, "uGlow", ...t.glow); this.set(p, "uFelt", ...t.felt);
		this.set(p, "uMat", t.metal, t.rough, t.pattern, t.glitter); this.set(p, "uIn", t.clear, Math.max(.01, t.depth), t.milk, t.inkMetal); this.set(p, "uInkRough", t.inkRough);
		gl.bindFramebuffer(gl.FRAMEBUFFER, to.frame); gl.viewport(0, 0, w, h);
		const add = calm && this.gathered > 0;
		gl.blendFunc(gl.ONE, gl.ONE);
		if (add) gl.enable(gl.BLEND);
		const q = this.timer && this.asked.length < 4 ? gl.createQuery() : null;
		if (q) gl.beginQuery(this.timer.TIME_ELAPSED_EXT, q);
		// Only light adds up. What the surfaces are stays as the first picture saw it
		if (add) gl.drawBuffers([gl.COLOR_ATTACHMENT0, gl.NONE]);
		for (let i = 0; i < spp; i++) {
			if (i) { gl.enable(gl.BLEND); gl.drawBuffers([gl.COLOR_ATTACHMENT0, gl.NONE]); this.int(p, "uFrame", ++this.frame & 0xffffff); }
			gl.drawArrays(gl.TRIANGLES, 0, 3);
		}
		gl.disable(gl.BLEND); gl.drawBuffers([gl.COLOR_ATTACHMENT0, gl.COLOR_ATTACHMENT1]);
		this.gathered = calm ? this.gathered + spp : 0;

		let from = to.tex[0];
		const n = calm ? this.gathered : spp, rounds = n > 90 ? 0 : n > 40 ? 1 : n > 12 ? 2 : 3;
		if (rounds) {
			const m = this.programs.smooth;
			gl.useProgram(m);
			this.bind(m, "uGuide", 1, to.tex[1]);
			for (let i = 0; i < rounds; i++) {
				const one = this.pair[i % 2] = this.target(this.pair[i % 2], w, h, [[gl.RGBA16F, gl.RGBA, gl.HALF_FLOAT]], gl.LINEAR);
				gl.bindFramebuffer(gl.FRAMEBUFFER, one.frame);
				this.bind(m, "uLight", 0, from); this.int(m, "uStep", 1 << i); this.set(m, "uSharp", (calm ? 1.2 + n * 1.1 : 1.3) * (1 + i));
				gl.drawArrays(gl.TRIANGLES, 0, 3);
				from = one.tex[0];
			}
		}
		const f = this.programs.soft, gw = Math.ceil(W / 4), gh = Math.ceil(H / 4), bright = 2.1;
		gl.useProgram(f);
		for (let i = 0; i < 3; i++) {
			const one = this.glow[i % 2] = this.target(this.glow[i % 2], gw, gh, [[gl.RGBA16F, gl.RGBA, gl.HALF_FLOAT]], gl.LINEAR);
			gl.bindFramebuffer(gl.FRAMEBUFFER, one.frame); gl.viewport(0, 0, gw, gh);
			this.bind(f, "uLight", 0, i ? this.glow[1 - i % 2].tex[0] : from); this.set(f, "uSize", gw, gh); this.set(f, "uWay", i === 1 ? 1 : 0, i === 2 ? 1 : 0); this.set(f, "uBright", i ? 0 : bright);
			gl.drawArrays(gl.TRIANGLES, 0, 3);
		}
		const e = this.programs.show;
		gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, W, H);
		gl.useProgram(e); this.bind(e, "uLight", 0, from); this.set(e, "uSize", W, H); this.bind(e, "uSoft", 1, this.glow[0].tex[0]); this.set(e, "uBright", bright);
		gl.drawArrays(gl.TRIANGLES, 0, 3);
		if (q) { gl.endQuery(this.timer.TIME_ELAPSED_EXT); this.asked.push({q, size: w * h * spp}); }
		this.measure();
	}
	/** Looks how long the card needed, and picks the share of points it can do in time: about 11 milliseconds a picture. */
	private measure (): void {
		const gl = this.gl;
		while (this.asked.length) {
			const {q, size} = this.asked[0];
			if (!gl.getQueryParameter(q, gl.QUERY_RESULT_AVAILABLE)) return;
			this.took = gl.getQueryParameter(q, gl.QUERY_RESULT) / 1e6; gl.deleteQuery(q); this.asked.shift();
			if (this.took > .05) this.aim(this.took / size);
		}
	}
	/** `each`: milliseconds per point and ray. */
	private aim (each: number): void {
		this.each = this.each ? this.each * .8 + each * .2 : each;
		const goal = Math.sqrt(11 / each / 2 / (this.canvas.width * this.canvas.height));
		this.share = Math.max(.18, Math.min(.8, this.share + (goal - this.share) * .2));
	}
	/** Without a clock on the card, the time between two pictures has to do. */
	slow (ms: number): void { if (!this.timer) this.share = Math.max(.18, Math.min(.7, this.share * (ms > 24 ? .92 : ms < 14 ? 1.03 : 1))); }
	end (): void { this.gl.getExtension("WEBGL_lose_context")?.loseContext(); }
}
