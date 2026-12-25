// The seven dice as solid bodies: their corners, their faces, and which number stands where. Lengths are centimetres, as real dice have them.

export type Die = "d4" | "d6" | "d8" | "d10" | "d100" | "d12" | "d20";
export const DICE: Die[] = ["d4", "d6", "d8", "d10", "d100", "d12", "d20"];
export type V3 = [number, number, number];
export type Quat = [number, number, number, number];
export interface Face {
	/** Outward normal, and how far the face lies from the middle. */
	n: V3; d: number;
	/** Where its number stands, and which way that number is written. */
	c: V3; up: V3; right: V3;
	/** Half the side of the square that holds the whole face, and the radius of the biggest circle inside it. */
	half: number; room: number;
	corners: [number, number][];
	/** What is written on it. A d4 has a number at each corner, in the order of `corners`. */
	label: string; marks?: string[];
	/** What the roll counts when this face is up. For a d4: when it is down. */
	value: number;
}
export interface Solid { die: Die; points: V3[]; faces: Face[]; r: number }

const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]], mul = (a: V3, k: number): V3 => [a[0] * k, a[1] * k, a[2] * k], sub = (a: V3, b: V3): V3 => add(a, mul(b, -1));
export const dot = (a: V3, b: V3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a: V3): V3 => mul(a, 1 / Math.hypot(...a));
export const turn = (q: Quat, v: V3): V3 => { const u: V3 = [q[0], q[1], q[2]], t = mul(cross(u, v), 2); return add(add(v, mul(t, q[3])), cross(u, t)); };

const PHI = (1 + Math.sqrt(5)) / 2;
const signs = (f: (a: number, b: number) => V3[]): V3[] => [-1, 1].flatMap(a => [-1, 1].flatMap(b => f(a, b)));
/** A ten-sided die is five kites above and five below. They are only flat if the zigzag around the middle has just this height. */
const FLAT = (1 - Math.cos(Math.PI / 5)) / (1 + Math.cos(Math.PI / 5));
const CORNERS: Record<Die, V3[]> = {
	d4: [[1, 1, 1], [1, -1, -1], [-1, 1, -1], [-1, -1, 1]],
	d6: signs((a, b) => [[a, b, -1], [a, b, 1]]),
	d8: [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]],
	d10: [[0, 1.02, 0], [0, -1.02, 0], ...Array.from({length: 10}, (_, i): V3 => [Math.cos(i * Math.PI / 5), (i % 2 ? 1 : -1) * 1.02 * FLAT, Math.sin(i * Math.PI / 5)])],
	d100: [],
	d12: [...signs((a, b) => [[a, b, -1], [a, b, 1]]), ...signs((a, b) => [[0, a / PHI, b * PHI], [a / PHI, b * PHI, 0], [b * PHI, 0, a / PHI]])],
	d20: signs((a, b) => [[0, a, b * PHI], [a, b * PHI, 0], [b * PHI, 0, a]]),
};
CORNERS.d100 = CORNERS.d10;
/** From the middle to a face. A set is made to look alike in the hand, with the d6 at 16 millimetres. */
const INSIDE: Record<Die, number> = {d4: .43, d6: .8, d8: .8, d10: .82, d100: .82, d12: .93, d20: 1.03};
/** Which numbers touch which on a d20. Opposite faces add up to 21, and 20 lies between 2, 8 and 14. */
const TOUCH: Record<number, number[]> = {1: [7, 13, 19], 2: [12, 18, 20], 3: [16, 17, 19], 4: [11, 14, 18], 5: [13, 15, 18], 6: [9, 14, 16], 7: [1, 15, 17], 8: [10, 16, 20], 9: [6, 11, 19], 10: [8, 12, 17],
	11: [4, 9, 13], 12: [2, 10, 15], 13: [1, 5, 11], 14: [4, 6, 20], 15: [5, 7, 12], 16: [3, 6, 8], 17: [3, 7, 10], 18: [2, 4, 5], 19: [1, 3, 9], 20: [2, 8, 14]};

/** The numbers of a die, face by face. Opposite faces always add up to the same. */
function numbers (die: Die, n: V3[]): number[] {
	const other = (i: number) => n.findIndex(m => dot(m, n[i]) < -.999), out: number[] = Array(n.length).fill(-1);
	const pair = (i: number, v: number, sum: number) => { out[i] = v; out[other(i)] = sum - v; };
	const near = (i: number) => { const best = Math.max(...n.map((m, j) => (j === i ? -2 : dot(m, n[i])))); return n.flatMap((m, j) => (j !== i && dot(m, n[i]) > best - .001 ? [j] : [])); };
	if (die === "d6") for (const [axis, v] of [[1, 6], [0, 3], [2, 2]]) pair(n.findIndex(m => m[axis] > .9), v, 7);
	else if (die === "d8") for (const [s, v] of [[[1, 1, 1], 8], [[-1, 1, -1], 6], [[1, 1, -1], 2], [[-1, 1, 1], 4]] as [V3, number][]) pair(n.findIndex(m => m.every((x, k) => x * s[k] > 0)), v, 9);
	else if (die === "d10" || die === "d100") {
		const top = n.flatMap((m, i) => (m[1] > 0 ? [i] : [])).sort((a, b) => Math.atan2(n[a][2], n[a][0]) - Math.atan2(n[b][2], n[b][0]));
		top.forEach((f, i) => pair(f, [0, 6, 2, 8, 4][i], 9));
	} else if (die === "d12") {
		const ring = near(0), order = [ring[0]];
		while (order.length < 5) order.push(ring.find(i => !order.includes(i) && dot(n[i], n[order.at(-1)!]) > .4)!);
		pair(0, 12, 13);
		order.forEach((f, i) => pair(f, [2, 10, 4, 8, 6][i], 13));
	} else {
		// The table above fits the solid in one way only, apart from turning it. The rest follows step by step
		out[0] = 20;
		const place = (todo: number[]): boolean => {
			const i = todo.find(k => near(k).some(j => out[j] > 0));
			if (i === undefined) return true;
			const by = near(i).filter(j => out[j] > 0);
			for (const v of TOUCH[out[by[0]]]) if (!out.includes(v) && by.every(j => TOUCH[v].includes(out[j]))) { out[i] = v; if (place(todo.filter(k => k !== i))) return true; out[i] = -1; }
			return false;
		};
		if (!place(n.map((_, i) => i).slice(1))) throw new Error("The d20 can't be numbered");
	}
	return out;
}

function build (die: Die): Solid {
	let points = CORNERS[die];
	const planes: {n: V3; d: number}[] = [];
	for (let a = 0; a < points.length; a++) for (let b = a + 1; b < points.length; b++) for (let c = b + 1; c < points.length; c++) {
		let n = cross(sub(points[b], points[a]), sub(points[c], points[a]));
		if (Math.hypot(...n) < 1e-6) continue;
		n = unit(n);
		if (dot(n, points[a]) < 0) n = mul(n, -1);
		const d = dot(n, points[a]);
		if (points.every(p => dot(n, p) < d + 1e-6) && !planes.some(q => dot(q.n, n) > .9999)) planes.push({n, d});
	}
	const k = INSIDE[die] / planes[0].d, axis = points[0];
	points = points.map(p => mul(p, k));
	const value = die === "d4" ? [] : numbers(die, planes.map(p => p.n));
	const faces = planes.map(({n, d}, i): Face => {
		const on = points.filter(p => Math.abs(dot(n, p) - d * k) < 1e-5);
		let c = mul(on.reduce(add), 1 / on.length);
		// The tip of a kite is no place for a number: it stands where the face is widest
		const toTip = on.find(p => Math.abs(p[1]) > 1.5 * k * .6);
		if (die === "d10" || die === "d100") c = add(c, mul(sub(toTip!, c), -.06));
		const first = die === "d6" ? mul(add(on[0], on.find(p => p !== on[0] && Math.abs(Math.hypot(...sub(p, on[0])) - 1.6) < .01)!), .5) : die === "d10" || die === "d100" ? toTip! : on[0];
		const up = unit(sub(first, c)), right = cross(up, n);
		const flat = on.map((p): [number, number] => [dot(sub(p, c), right), dot(sub(p, c), up)]).sort((a, b) => Math.atan2(a[1], a[0]) - Math.atan2(b[1], b[0]));
		const room = Math.min(...flat.map((p, j) => { const q = flat[(j + 1) % flat.length]; return Math.abs(p[0] * q[1] - p[1] * q[0]) / Math.hypot(q[0] - p[0], q[1] - p[1]); }));
		const v = value[i];
		if (die === "d4") {
			const corner = (p: [number, number]) => { const w = add(add(c, mul(right, p[0])), mul(up, p[1])); return 1 + points.findIndex(q => Math.hypot(...sub(q, w)) < .01); };
			return {n, d: d * k, c, up, right, half: Math.max(...flat.map(p => Math.hypot(...p))), room, corners: flat, label: "", marks: flat.map(p => String(corner(p))), value: 1 + points.findIndex(q => dot(n, q) < d * k - .01)};
		}
		return {n, d: d * k, c, up, right, half: Math.max(...flat.map(p => Math.hypot(...p))), room, corners: flat, label: die === "d100" ? `${v}0` : String(v), value: die === "d100" ? v * 10 : v};
	});
	void axis;
	return {die, points, faces, r: Math.max(...points.map(p => Math.hypot(...p)))};
}
export const SOLID = Object.fromEntries(DICE.map(d => [d, build(d)])) as Record<Die, Solid>;

/** One turn after the other: first `b`, then `a`. */
export const both = (a: Quat, b: Quat): Quat => [a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1], a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0], a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3], a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]];
/** Every way of picking up a die and putting it back so that only its numbers have changed places: 24 for a d6, 60 for a d20. */
function holds (die: Die): Quat[] {
	const {faces, points} = SOLID[die], [a, b] = [faces[0].n, faces.find(f => Math.abs(dot(f.n, faces[0].n)) < .999)!.n], out: Quat[] = [];
	const frame = (x: V3, y: V3): V3[] => { const z = unit(cross(x, y)); return [x, cross(z, x), z]; }, from = frame(a, b);
	for (const f of faces) for (const g of faces) {
		if (Math.abs(dot(f.n, g.n) - dot(a, b)) > 1e-6) continue;
		// The turn that lays the first two faces onto these two, taken from its matrix
		const to = frame(f.n, g.n), m = [0, 1, 2].map(i => [0, 1, 2].map(j => from.reduce((s, u, k) => s + to[k][i] * u[j], 0))), t = m[0][0] + m[1][1] + m[2][2];
		const four = [1 + 2 * m[0][0] - t, 1 + 2 * m[1][1] - t, 1 + 2 * m[2][2] - t, 1 + t], big = four.indexOf(Math.max(...four)), s = 2 * Math.sqrt(four[big]);
		const off = (i: number, j: number) => m[i][j] + m[j][i], twist = [m[2][1] - m[1][2], m[0][2] - m[2][0], m[1][0] - m[0][1]];
		const q = [0, 1, 2, 3].map(i => (i === big ? s / 4 : (i === 3 ? twist[big] : big === 3 ? twist[i] : off(i, big)) / s)) as Quat;
		if (points.every(p => { const w = turn(q, p); return points.some(o => Math.hypot(...sub(o, w)) < 1e-6); })) out.push(q);
	}
	return out;
}
export const HOLDS = Object.fromEntries(DICE.map(d => [d, holds(d)])) as Record<Die, Quat[]>;

/** The face that decides: the one on top, or for a d4 the one it lies on. `sure`: how level it lies, 1 is perfectly flat. */
export function lies (die: Die, q: Quat): {face: number; sure: number} {
	let face = 0, sure = -2;
	SOLID[die].faces.forEach((f, i) => { const y = turn(q, f.n)[1] * (die === "d4" ? -1 : 1); if (y > sure) { sure = y; face = i; } });
	return {face, sure};
}
