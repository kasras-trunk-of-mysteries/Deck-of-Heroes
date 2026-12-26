// Shows dice in a tray by following rays of light, on the graphics card. A few rays for each point leave grain, so no picture starts from nothing:
// each one takes over the light the last one found in the same places, wherever dice and camera have moved since. Once everything lies still, rays add up.
import {engrave, FIRST} from "./engrave.ts";
import {EDGE, FULL, JOIN, MERGE, PART, SEE, SHOW, SMOOTH, SOFT, TRACE} from "./light.ts";
import {DICE, SOLID, type Die, type V3} from "./solids.ts";
import type {Theme} from "./themes.ts";
import type {Tray} from "./throw.ts";

/** One picture: seven numbers per die (place, turn), as in `Thrown.track`. */
export interface Scene { dice: Die[]; at: ArrayLike<number>; dim?: boolean[] }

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
/** One picture before it is shown. `seen`: the colour of the surfaces, and the guide. `rays`: added-up light. Both share `depth`. `light`: joined with the last picture. */
interface Work { seen: Target; rays: Target; depth: WebGLRenderbuffer; light: Target }
/** What a picture showed, so that the next one can take over its light. */
interface Shown { work: Work; view: View; dice: Die[]; at: Float32Array; dim: string; tray: Tray; W: number; H: number }

/** What a card can do in time while dice move: the share of points, and how many extra rays dice get. */
const STEPS: [number, number][] = [[.3, 1], [.4, 1], [.5, 1], [.6, 2], [.7, 2], [.8, 2], [.9, 2], [1, 2], [1, 3], [1, 5], [1, 8]];
/** One more ray for the dice alone costs about a fifteenth of the whole picture. */
const cost = ([share, more]: [number, number]): number => share * share * (1 + .07 * more);
/** From point to point, the first sixteen numbers of a ray go on by these steps. Found by search: any two that follow each other spread over a patch of 5 by 5 points three times as evenly as chance would, and no two of the others move together. */
const EVEN = [[0.7549, 0.5698], [0.3480, 0.2044], [0.7611, 0.1984], [0.9576, 0.5998], [0.3988, 0.0376], [0.4017, 0.4393], [0.6015, 0.3238], [0.4021, 0.8799], [0.1115, 0.5788], [0.8035, 0.0442], [0.9454, 0.8075], [0.1167, 0.8042], [0.4807, 0.1992], [0.1963, 0.3137], [0.7924, 0.8659], [0.6014, 0.4528]];

/** Milliseconds the card may take for one picture, so that every second one of a fast screen is in time. */
const GOAL = 9.5;

export class Tracer {
	private gl: WebGL2RenderingContext;
	private programs: Record<"see" | "trace" | "part" | "merge" | "smooth" | "join" | "soft" | "show" | "edge", WebGLProgram>;
	private spots = new Map<WebGLProgram, Map<string, WebGLUniformLocation | null>>();
	private planes: WebGLTexture; private dice: WebGLTexture; private ink: WebGLTexture; private wood: WebGLTexture; private cloud: WebGLTexture;
	/** Two pictures in turn: the one being made, and the last one. */
	private works: (Work | undefined)[] = []; private turn = 0;
	private last?: Shown; private past?: Shown;
	private bare?: Target; private pair: Target[] = []; private whole?: Target; private glow: Target[] = [];
	private theme?: Theme;
	private frame = 0; private pictures = 0;
	private timer: any; private asked: {q: WebGLQuery; size: number; calm: boolean}[] = [];
	private step = 2; private paced = false; private since = 0; private late = 0;
	/** Milliseconds per point, as measured: while dice move, and while they lie still. Until that is known, pictures stay small: a weak card must not choke on the first one. */
	private each = [0, 0]; private tried = 0;
	/** New colours: nothing of the last picture is of use, so it stays on screen until the new one is good. */
	private hold = 0;
	/** Milliseconds the card took for the last picture. */
	took = 0;
	/** How many rays each point has gathered since the picture stands still. */
	gathered = 0;
	lost = false;

	canvas: HTMLCanvasElement;
	private table: string;
	/** `table`: the picture of what the rim is made of. */
	constructor (canvas: HTMLCanvasElement, table = "tex/table.webp") {
		this.canvas = canvas; this.table = table;
		const gl = canvas.getContext("webgl2", {alpha: false, antialias: false, depth: true, powerPreference: "high-performance", desynchronized: false});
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
		this.programs = {see: make(SEE), trace: make(TRACE), part: make(PART), merge: make(MERGE), smooth: make(SMOOTH), join: make(JOIN), soft: make(SOFT), show: make(SHOW), edge: make(EDGE)};
		gl.bindVertexArray(gl.createVertexArray());
		const tex = (filter: number, wrap: number = gl.CLAMP_TO_EDGE) => { const t = gl.createTexture()!; gl.bindTexture(gl.TEXTURE_2D, t); for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, filter], [gl.TEXTURE_MAG_FILTER, filter === gl.NEAREST ? filter : gl.LINEAR], [gl.TEXTURE_WRAP_S, wrap], [gl.TEXTURE_WRAP_T, wrap]]) gl.texParameteri(gl.TEXTURE_2D, k, v); return t; };
		this.planes = tex(gl.NEAREST);
		const p = new Float32Array(60 * 7 * 4);
		DICE.forEach((d, k) => SOLID[d].faces.forEach((f, i) => p.set([...f.n, f.d, ...f.c, f.half, ...f.up, FIRST[d] + i], (k * 60 + i * 3) * 4)));
		gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, 60, 7, 0, gl.RGBA, gl.FLOAT, p);
		this.dice = tex(gl.NEAREST);
		gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, MOST, 5, 0, gl.RGBA, gl.FLOAT, null);
		this.ink = tex(gl.LINEAR_MIPMAP_LINEAR);
		const slant = gl.getExtension("EXT_texture_filter_anisotropic");
		if (slant) gl.texParameteri(gl.TEXTURE_2D, slant.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(8, gl.getParameter(slant.MAX_TEXTURE_MAX_ANISOTROPY_EXT)));
		this.wood = tex(gl.LINEAR_MIPMAP_LINEAR, gl.MIRRORED_REPEAT);
		gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([96, 60, 34, 255]));
		this.cloud = gl.createTexture()!;
		gl.activeTexture(gl.TEXTURE4); gl.bindTexture(gl.TEXTURE_3D, this.cloud);
		for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.REPEAT], [gl.TEXTURE_WRAP_T, gl.REPEAT], [gl.TEXTURE_WRAP_R, gl.REPEAT]]) gl.texParameteri(gl.TEXTURE_3D, k, v);
		gl.texImage3D(gl.TEXTURE_3D, 0, gl.RGBA16F, 64, 64, 64, 0, gl.RGBA, gl.FLOAT, clouds()); gl.generateMipmap(gl.TEXTURE_3D);
	}

	/** Waits until the card has understood the programs, without holding up the page. */
	async ready (): Promise<void> {
		const gl = this.gl, soon = gl.getExtension("KHR_parallel_shader_compile");
		const load = new Image(); load.src = this.table;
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
		this.theme = t; this.last = undefined; this.gathered = 0; this.hold = performance.now();
	}

	/** Asking for a place makes the page wait for the card, so each is asked for once. */
	private spot (p: WebGLProgram, name: string): WebGLUniformLocation | null {
		let m = this.spots.get(p); if (!m) this.spots.set(p, m = new Map());
		if (!m.has(name)) m.set(name, this.gl.getUniformLocation(p, name));
		return m.get(name)!;
	}
	private set (p: WebGLProgram, name: string, ...v: number[]): void {
		const gl = this.gl, at = this.spot(p, name);
		if (v.length === 1) gl.uniform1f(at, v[0]); else if (v.length === 2) gl.uniform2f(at, v[0], v[1]); else if (v.length === 3) gl.uniform3f(at, v[0], v[1], v[2]); else gl.uniform4f(at, v[0], v[1], v[2], v[3]);
	}
	private int (p: WebGLProgram, name: string, ...v: number[]): void {
		const gl = this.gl, at = this.spot(p, name);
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
	/** The dice as they lie now and, if the last picture had them too, how they lay there. */
	private place (s: Scene, past?: Shown): void {
		const gl = this.gl, d = new Float32Array(MOST * 5 * 4), n = Math.min(MOST, s.dice.length), used = new Set<number>();
		for (let i = 0; i < n; i++) {
			const k = DICE.indexOf(s.dice[i]), put = (row: number, v: number[]) => d.set(v, (row * MOST + i) * 4), at = (a: ArrayLike<number>, j: number, from: number, to: number) => Array.from({length: to - from}, (_, x) => a[j * 7 + from + x]);
			// The third d6 of this picture is the third d6 of the last one
			const j = past ? past.dice.findIndex((x, y) => x === s.dice[i] && y < MOST && !used.has(y)) : -1;
			used.add(j);
			put(0, [...at(s.at, i, 0, 3), SOLID[s.dice[i]].r]); put(2, at(s.at, i, 3, 7));
			put(1, j < 0 ? [0, 0, 0, -1] : [...at(past!.at, j, 0, 3), j]); put(3, j < 0 ? [0, 0, 0, 1] : at(past!.at, j, 3, 7));
			put(4, [k, SOLID[s.dice[i]].faces.length, s.dim?.[i] ? 1 : 0, i + 1]);
		}
		gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.dice);
		gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, MOST, 5, gl.RGBA, gl.FLOAT, d);
	}
	private work (old: Work | undefined, w: number, h: number): Work {
		if (old && old.rays.w === w && old.rays.h === h) return old;
		const gl = this.gl, half: [number, number, number] = [gl.RGBA16F, gl.RGBA, gl.HALF_FLOAT], depth = gl.createRenderbuffer()!;
		if (old) gl.deleteRenderbuffer(old.depth);
		const seen = this.target(old?.seen, w, h, [half, half], gl.NEAREST), rays = this.target(old?.rays, w, h, [[gl.RGBA32F, gl.RGBA, gl.FLOAT]], gl.NEAREST);
		gl.bindRenderbuffer(gl.RENDERBUFFER, depth); gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, w, h);
		for (const {frame} of [seen, rays]) { gl.bindFramebuffer(gl.FRAMEBUFFER, frame); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, depth); }
		return {seen, rays, depth, light: this.target(old?.light, w, h, [half, half], gl.NEAREST)};
	}
	private look (p: WebGLProgram, v: View, last = ""): void { this.set(p, "uEye" + last, ...v.eye); this.set(p, "uRight" + last, ...v.right); this.set(p, "uUp" + last, ...v.up); this.set(p, "uFront" + last, ...v.front); }

	/** Paints one picture. `calm`: nothing moves, so it may add to the last one if that showed the same. */
	draw (s: Scene, tray: Tray, spot: Spot, calm: boolean): void {
		const gl = this.gl, t = this.theme, {width: W, height: H} = this.canvas;
		if (!t || this.lost || !W || !H) return;
		// The first pictures only tell how strong the card is
		if (calm && this.timer && !this.each[0] && this.tried++ < 40) calm = false;
		const view = viewOf(tray, W / H, spot), dim = (s.dim ?? []).join(), l = this.last;
		const same = calm && this.gathered > 0 && l && l.W === W && l.H === H && l.dim === dim && l.tray.wide === tray.wide && l.tray.deep === tray.deep && l.dice.length === s.dice.length && l.dice.every((d, i) => d === s.dice[i]) && l.at.every((x, i) => x === Math.fround(s.at[i])) && l.view.eye.every((x, i) => x === view.eye[i]);
		let now: Shown;
		if (same) now = l; else {
			this.gathered = 0;
			if (!calm) this.pace(W * H);
			const still = this.each[1] || this.each[0], share = calm ? (still ? [1, .85, .7, .6, .5, .4].find(x => x * x * W * H * still < 32) ?? .3 : .5) : STEPS[this.step][0];
			this.past = l;
			this.turn ^= 1; this.pictures++;
			now = this.last = {work: this.works[this.turn] = this.work(this.works[this.turn], Math.max(16, Math.round(W * share)), Math.max(16, Math.round(H * share))), view, dice: [...s.dice], at: Float32Array.from(s.at), dim, tray: {...tray}, W, H};
			this.place(s, this.past);
		}
		const {seen, rays, light} = now.work, {w, h} = rays, past = this.past, fresh = !this.gathered;
		const q = this.timer && this.asked.length < 4 ? gl.createQuery() : null;
		if (q) gl.beginQuery(this.timer.TIME_ELAPSED_EXT, q);

		const box = [0, 1, 2].map(k => { const v = s.dice.map((d, i) => [s.at[i * 7 + k] - SOLID[d].r, s.at[i * 7 + k] + SOLID[d].r]); return v.length ? [Math.min(...v.map(x => x[0])) - .01, Math.max(...v.map(x => x[1])) + .01] : [-99, -98]; });
		const stand = (p: WebGLProgram) => {
			this.look(p, view); this.bind(p, "uPlanes", 0, this.planes); this.bind(p, "uDice", 1, this.dice); this.int(p, "uCount", Math.min(MOST, s.dice.length));
			this.set(p, "uLow", box[0][0], box[1][0], box[2][0]); this.set(p, "uHigh", box[0][1], box[1][1], box[2][1]); this.set(p, "uTray", tray.wide / 2, tray.deep / 2);
		};
		const ready = (p: WebGLProgram) => {
			gl.useProgram(p); stand(p);
			this.bind(p, "uInk", 2, this.ink); this.bind(p, "uWood", 3, this.wood); gl.activeTexture(gl.TEXTURE4); gl.bindTexture(gl.TEXTURE_3D, this.cloud); this.int(p, "uCloud", 4);
			this.int(p, "uSize", w, h); this.int(p, "uDeep", calm ? 11 : 7); this.set(p, "uFar", 0);
			// The brightest a single ray may be
			this.set(p, "uMost", 9);
			// How many points of the engraving fall on one point of the screen
			this.set(p, "uTexel", 256 * view.eye[1] / Math.sin(STEEP) * Math.tan(FOV / 2) / h);
			this.set(p, "uLamp", -tray.wide * .3, 24 + tray.deep * .9, -tray.deep * .42, 2.9);
			this.set(p, "uA", ...t.a); this.set(p, "uB", ...t.b); this.set(p, "uInkCol", ...t.ink); this.set(p, "uGlow", ...t.glow); this.set(p, "uFelt", ...t.felt);
			this.set(p, "uMat", t.metal, t.rough, t.pattern, t.glitter); this.set(p, "uIn", t.clear, Math.max(.01, t.depth), t.milk, t.inkMetal); this.set(p, "uInkRough", t.inkRough);
		};
		gl.viewport(0, 0, w, h); gl.enable(gl.DEPTH_TEST);
		if (fresh) {
			const e = this.programs.see;
			ready(e); this.int(e, "uSkip", calm || !past ? 0 : 1 + (this.pictures & 3));
			gl.bindFramebuffer(gl.FRAMEBUFFER, seen.frame); gl.depthMask(true); gl.depthFunc(gl.ALWAYS); gl.drawArrays(gl.TRIANGLES, 0, 3);
			gl.bindFramebuffer(gl.FRAMEBUFFER, rays.frame); gl.clearBufferfv(gl.COLOR, 0, [0, 0, 0, 0]);
		} else gl.bindFramebuffer(gl.FRAMEBUFFER, rays.frame);
		const p = this.programs.trace, extra = calm ? 3 : STEPS[this.step][1];
		ready(p); gl.depthMask(false); gl.depthFunc(gl.GEQUAL); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE);
		// First everything but what rests (up to a depth of .5), then dice alone (up to .3)
		const chance = EVEN.map(() => Math.random());
		for (let i = 0; i <= extra; i++) {
			// The rays of one point keep apart as well
			gl.uniform3fv(this.spot(p, "uEven"), EVEN.flatMap(([x, y], k) => [x, y, (chance[k] + i * (k % 2 ? .5698 : .7549)) % 1]));
			this.set(p, "uFar", i ? -.4 : 0); this.int(p, "uFrame", ++this.frame & 0xffffff); gl.drawArrays(gl.TRIANGLES, 0, 3);
		}
		gl.disable(gl.BLEND); gl.disable(gl.DEPTH_TEST);
		this.gathered = calm ? this.gathered + 1 : 0;

		const b = this.programs.part, bare = this.bare = this.target(this.bare, w, h, [[gl.RGBA16F, gl.RGBA, gl.HALF_FLOAT]], gl.NEAREST);
		gl.useProgram(b); gl.bindFramebuffer(gl.FRAMEBUFFER, bare.frame);
		this.bind(b, "uLight", 0, rays.tex[0]); this.bind(b, "uPaint", 1, seen.tex[0]); this.bind(b, "uGuide", 2, seen.tex[1]);
		gl.drawArrays(gl.TRIANGLES, 0, 3);
		const m = this.programs.merge;
		gl.useProgram(m); gl.bindFramebuffer(gl.FRAMEBUFFER, light.frame);
		this.bind(m, "uLight", 0, rays.tex[0]); this.bind(m, "uDice", 1, this.dice); this.bind(m, "uPart", 2, bare.tex[0]); this.bind(m, "uGuide", 3, seen.tex[1]);
		this.bind(m, "uOld", 5, past?.work.light.tex[0] ?? this.planes); this.bind(m, "uOldGuide", 6, past?.work.seen.tex[1] ?? this.planes);
		this.int(m, "uPast", past ? 1 : 0); this.set(m, "uTray", tray.wide / 2, tray.deep / 2); this.set(m, "uTray0", (past?.tray ?? tray).wide / 2, (past?.tray ?? tray).deep / 2); this.look(m, view); this.look(m, past?.view ?? view, "0");
		// What a die mirrors changes with every turn of it, so only the last moment counts
		this.set(m, "uKeep", 40, extra > 1 ? 2 : 4); this.set(m, "uFade", calm ? 48 : 0);
		gl.drawArrays(gl.TRIANGLES, 0, 3);

		let from = light.tex[1];
		const rounds = this.gathered > 120 ? 2 : 3, x = this.programs.smooth;
		gl.useProgram(x);
		this.bind(x, "uGuide", 1, seen.tex[1]);
		for (let i = 0; i < rounds; i++) {
			const one = this.pair[i % 2] = this.target(this.pair[i % 2], w, h, [[gl.RGBA16F, gl.RGBA, gl.HALF_FLOAT]], gl.NEAREST);
			gl.bindFramebuffer(gl.FRAMEBUFFER, one.frame);
			this.bind(x, "uLight", 0, from); this.int(x, "uStep", 1 << rounds - 1 - i);
			gl.drawArrays(gl.TRIANGLES, 0, 3);
			from = one.tex[0];
		}
		const j = this.programs.join, all = this.whole = this.target(this.whole, w, h, [[gl.RGBA16F, gl.RGBA, gl.HALF_FLOAT]], gl.LINEAR);
		gl.useProgram(j); gl.bindFramebuffer(gl.FRAMEBUFFER, all.frame);
		this.bind(j, "uLight", 0, from); this.set(j, "uGlow", ...t.glow); this.bind(j, "uPaint", 1, seen.tex[0]);
		gl.drawArrays(gl.TRIANGLES, 0, 3);
		from = all.tex[0];

		if (this.hold && calm && this.gathered < 10 && performance.now() - this.hold < 200) { /* not yet: the last picture stays */ } else {
			this.hold = 0;
			const f = this.programs.soft, gw = Math.ceil(W / 4), gh = Math.ceil(H / 4), bright = 2.1;
			gl.useProgram(f);
			for (let i = 0; i < 3; i++) {
				const one = this.glow[i % 2] = this.target(this.glow[i % 2], gw, gh, [[gl.RGBA16F, gl.RGBA, gl.HALF_FLOAT]], gl.LINEAR);
				gl.bindFramebuffer(gl.FRAMEBUFFER, one.frame); gl.viewport(0, 0, gw, gh);
				this.bind(f, "uLight", 0, i ? this.glow[1 - i % 2].tex[0] : from); this.set(f, "uSize", gw, gh); this.set(f, "uWay", i === 1 ? 1 : 0, i === 2 ? 1 : 0); this.set(f, "uBright", i ? 0 : bright);
				gl.drawArrays(gl.TRIANGLES, 0, 3);
			}
			gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, W, H); gl.enable(gl.DEPTH_TEST);
			for (const e of [this.programs.show, this.programs.edge]) {
				const first = e === this.programs.show;
				gl.useProgram(e); if (!first) stand(e);
				this.bind(e, "uLight", 2, from); this.set(e, "uSize", W, H); this.bind(e, "uSoft", 3, this.glow[0].tex[0]); this.bind(e, "uGuide", 5, seen.tex[1]); this.set(e, "uBright", bright);
				gl.depthMask(first); gl.depthFunc(first ? gl.ALWAYS : gl.GEQUAL); gl.drawArrays(gl.TRIANGLES, 0, 3);
			}
			gl.disable(gl.DEPTH_TEST);
		}
		if (q) { gl.endQuery(this.timer.TIME_ELAPSED_EXT); this.asked.push({q, calm, size: w * h * cost([1, extra])}); }
		this.measure();
	}
	/** Looks how long the card needed. */
	private measure (): void {
		const gl = this.gl;
		while (this.asked.length) {
			const {q, size, calm} = this.asked[0];
			if (!gl.getQueryParameter(q, gl.QUERY_RESULT_AVAILABLE)) return;
			this.took = gl.getQueryParameter(q, gl.QUERY_RESULT) / 1e6; gl.deleteQuery(q); this.asked.shift();
			if (this.took > .05) { const k = calm ? 1 : 0, each = this.took / size; this.each[k] = this.each[k] ? this.each[k] * .85 + each * .15 : each; }
		}
	}
	/** Picks what the card can do in time. It gives way at once and grows slowly, so that the picture doesn't jump to and fro. */
	private pace (points: number): void {
		const each = this.each[0];
		if (!each) return;
		const fits = (goal: number) => Math.max(0, STEPS.findLastIndex(x => cost(x) * points * each <= goal)), most = fits(GOAL), sure = fits(GOAL * .85);
		if (!this.paced) { this.paced = true; this.step = sure; } else if (most < this.step) this.step = most; else if (sure > this.step && ++this.since > 6) { this.step++; this.since = 0; }
	}
	/** Without a clock on the card, the time between two pictures has to do. */
	slow (ms: number): void {
		if (this.timer) return;
		this.late = this.late * .8 + ms * .2;
		if (this.late > 24 && this.step) { this.step--; this.late = 16; } else if (this.late < 14 && this.step < 7 && ++this.since > 20) { this.step++; this.since = 0; }
	}
	end (): void { this.gl.getExtension("WEBGL_lose_context")?.loseContext(); }
}
