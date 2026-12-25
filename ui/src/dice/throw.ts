// Throws dice into a tray. The whole throw is worked out before the first picture is shown, so the sounds fall exactly on the knocks
// and no die ever comes to rest leaning on another. Nothing here decides what is rolled: it is read off the faces that lie on top.
import type * as Rapier from "@dimforge/rapier3d-compat";
import {rollDie} from "../lib/dice.ts";
import {both, HOLDS, lies, SOLID, type Die, type Quat} from "./solids.ts";

let R: typeof Rapier | undefined;
/** The physics is a file of its own, read the first time dice are thrown. */
export async function ready (): Promise<void> { if (!R) { const m = await import("@dimforge/rapier3d-compat"); await m.init(); R = m; } }

/** Pictures per second that are kept. In between, the screen blends. */
export const RATE = 120;
/** `on`: what was hit. `force` is 0 to 1. `x`: where, -1 left to 1 right. */
export interface Knock { t: number; on: "floor" | "wall" | "die"; force: number; x: number; die: number }
export interface Thrown {
	dice: Die[];
	/** Seven numbers per die and picture: place and turn. */
	track: Float32Array; frames: number;
	knocks: Knock[];
	/** The face that decides, for each die. */
	up: number[];
}
export interface Tray { wide: number; deep: number }
/** Room to roll. A tray gets bigger with the number of dice, and keeps the shape of the picture it is shown in. */
export function trayFor (n: number, shape: number): Tray {
	const area = Math.max(300, 26 * n + 170), deep = Math.sqrt(area / Math.max(1, Math.min(shape, 3)));
	return {wide: area / deep, deep};
}

/** Between 0 and 1, as fine as a number can be, from the computer's own source of chance: Windows gathers it from the noise of the hardware. */
const pool = new Uint32Array(512);
let at = pool.length;
const chance = (): number => { if (at === pool.length) { crypto.getRandomValues(pool); at = 0; } return ((pool[at++] >>> 5) * 2 ** 26 + (pool[at++] >>> 6)) / 2 ** 53; };
const between = (a: number, b: number): number => a + (b - a) * chance();
/** Every way of holding a die is equally likely. */
function anyTurn (): Quat {
	const a = chance(), b = 2 * Math.PI * chance(), c = 2 * Math.PI * chance(), p = Math.sqrt(1 - a), q = Math.sqrt(a);
	return [p * Math.sin(b), p * Math.cos(b), q * Math.sin(c), q * Math.cos(c)];
}

/** Gravity is gentler than on Earth: at this size real dice are over before anyone has watched them. */
const STEP = 1 / 240, G = 240;
/** Turns a die gets besides rolling forward, in radians a second, around any axis. */
const SPIN = 35;
/** The knocked-off edges of real dice. The picture rounds them by the same amount. */
export const ROUND = .05;

/**
 * Every throw counts, whatever it shows. A die that ends up leaning on something hops loose and goes on rolling.
 *
 * Why no number can be likelier than another: which of its equal ways each die is held in (`HOLDS`) is drawn by itself, and the way it
 * falls doesn't depend on it. Over these ways every number comes to lie on every face equally often. So whatever the physics does with
 * the body, each number is exactly as likely as any other, for each die by itself and whatever was thrown before.
 */
export function throwDice (dice: Die[], tray: Tray): Thrown {
	at = pool.length; // fresh chance for every throw, none left over from the last
	for (;;) { const t = once(dice, tray); if (t) return t; }
}

/** One throw, or nothing if the dice still hadn't come to rest after twelve seconds. */
function once (dice: Die[], {wide, deep}: Tray): Thrown | undefined {
	const r = R!, world = new r.World({x: 0, y: -G, z: 0});
	world.timestep = STEP;
	world.lengthUnit = 2;
	const floor = world.createCollider(r.ColliderDesc.cuboid(wide, 2, deep).setTranslation(0, -2, 0).setFriction(.3).setRestitution(.95)).handle;
	const walls = new Set<number>();
	for (const [x, z, hx, hz] of [[wide / 2 + 2, 0, 2, deep], [-wide / 2 - 2, 0, 2, deep], [0, deep / 2 + 2, wide, 2], [0, -deep / 2 - 2, wide, 2]]) walls.add(world.createCollider(r.ColliderDesc.cuboid(hx, 90, hz).setTranslation(x, 88, z).setFriction(.12).setRestitution(1)).handle);

	// A hand reaches over the tray from any side and throws towards the other. The dice lie in it side by side and in layers
	const way = 2 * Math.PI * chance(), to = [Math.cos(way), Math.sin(way)], n = dice.length, row = Math.min(4, Math.ceil(Math.sqrt(n)), Math.max(1, Math.floor(deep / 3.4))), layer = row * Math.min(3, Math.ceil(n / row));
	const spots = dice.map((_, i) => { const j = i % layer, inRow = Math.min(row, n - Math.floor(i / row) * row); return [(j % row - (inRow - 1) / 2) * 2.9, (Math.floor(j / row) - (Math.ceil(Math.min(layer, n) / row) - 1) / 2) * 2.9, Math.floor(i / layer) * 2.9]; });
	const half = [0, 1].map(k => Math.max(...spots.map(([a, b]) => Math.abs(k ? to[0] * a + to[1] * b : to[0] * b - to[1] * a)))), room = [Math.max(0, wide / 2 - 1.6 - half[0]), Math.max(0, deep / 2 - 1.6 - half[1])];
	const back = Math.min(room[0] / Math.max(1e-6, Math.abs(to[0])), room[1] / Math.max(1e-6, Math.abs(to[1]))), from = [-to[0] * back, -to[1] * back];
	// Slid along the rim, so they don't always come through the middle
	if (Math.abs(from[0]) >= room[0] - 1e-6) from[1] = between(-1, 1) * room[1]; else from[0] = between(-1, 1) * room[0];
	const owner = new Map<number, number>(), skins: Rapier.Collider[] = [], held = dice.map(d => HOLDS[d][rollDie(HOLDS[d].length) - 1]), power = between(120, 190) * Math.sqrt(wide / 30);
	const bodies = dice.map((d, i) => {
		const q = anyTurn(), [a, b, up] = spots[i], x = from[0] + to[0] * b - to[1] * a, z = from[1] + to[1] * b + to[0] * a, speed = power * between(.8, 1.2), aside = between(-.22, .22) * power;
		// High enough to come into the picture from above
		const y = 6 + 1.9 * (z + deep / 2) + up + between(0, .6);
		const vx = to[0] * speed - to[1] * aside, vz = to[1] * speed + to[0] * aside, over = .8 / SOLID[d].r;
		const body = world.createRigidBody(r.RigidBodyDesc.dynamic().setTranslation(x, y, z).setRotation({x: q[0], y: q[1], z: q[2], w: q[3]}).setLinvel(vx, between(-40, 0), vz).setAngvel({x: vz * over + between(-1, 1) * SPIN, y: between(-1, 1) * SPIN, z: -vx * over + between(-1, 1) * SPIN}).setCcdEnabled(true));
		const s = SOLID[d], k = 1 - ROUND / s.faces[0].d;
		const c = world.createCollider(r.ColliderDesc.roundConvexHull(new Float32Array(s.points.flatMap(p => p.map(v => v * k))), ROUND)!.setDensity(1.2).setFriction(.3).setRestitution(1).setActiveEvents(r.ActiveEvents.CONTACT_FORCE_EVENTS).setContactForceEventThreshold(0), body);
		owner.set(c.handle, i); skins.push(c);
		return body;
	});

	const events = new r.EventQueue(true), out: number[] = [], knocks: Knock[] = [], last = new Map<string, number>();
	const calm = dice.map(() => 0);
	let frames = 0;
	const face = (i: number) => { const q = bodies[i].rotation(); return lies(dice[i], both([q.x, q.y, q.z, q.w], held[i])); };
	const leans = (i: number) => { const q = bodies[i].rotation(); return lies(dice[i], [q.x, q.y, q.z, q.w]).sure < .9995 || bodies[i].translation().y > SOLID[dice[i]].faces[0].d + .1; };
	const keep = () => { for (const [i, b] of bodies.entries()) { const p = b.translation(), q = b.rotation(); out.push(p.x, p.y, p.z, ...both([q.x, q.y, q.z, q.w], held[i])); } frames++; };
	keep();
	let done = false;
	for (let i = 1; i <= 12 / STEP && !done; i++) {
		// The harder a die comes down, the more of its bounce is lost, as with real ones: a thud after the drop, and then a long rattle
		bodies.forEach((b, j) => skins[j].setRestitution(1 - .8 * Math.min(1, Math.abs(b.linvel().y) / 90)));
		world.step(events);
		events.drainContactForceEvents(e => {
			const a = e.collider1(), b = e.collider2(), d = owner.get(a) ?? owner.get(b)!, mass = bodies[d].mass(), hit = e.totalForceMagnitude() * STEP / mass;
			const key = a < b ? `${a} ${b}` : `${b} ${a}`, before = last.get(key) ?? -1;
			last.set(key, i * STEP);
			// Lying on something presses all the time. A knock is the first touch after a while without one, or a much harder push
			if (hit < 14 || (i * STEP - before < .03 && hit < 60)) return;
			knocks.push({t: i * STEP, on: a === floor || b === floor ? "floor" : walls.has(a) || walls.has(b) ? "wall" : "die", force: Math.min(1, hit / 260), x: bodies[d].translation().x / wide * 2, die: d});
		});
		if (i % Math.round(1 / STEP / RATE) === 0) keep();
		// Whoever leans on something hops loose, the others come to rest in peace
		let resting = true;
		for (const [j, b] of bodies.entries()) {
			const v = b.linvel(), w = b.angvel();
			calm[j] = Math.hypot(v.x, v.y, v.z) < 1.2 && Math.hypot(w.x, w.y, w.z) < .6 ? calm[j] + 1 : 0;
			if (calm[j] <= .12 / STEP) { resting = false; continue; }
			if (!leans(j)) continue;
			resting = false; calm[j] = 0;
			b.setLinvel({x: between(-1, 1) * 26, y: between(40, 62), z: between(-1, 1) * 26}, true);
			b.setAngvel({x: between(-1, 1) * SPIN, y: between(-1, 1) * SPIN, z: between(-1, 1) * SPIN}, true);
		}
		done = resting;
	}
	const up = dice.map((_, i) => face(i).face);
	world.free(); events.free();
	return !done ? undefined : {dice, track: new Float32Array(out), frames, knocks, up};
}
