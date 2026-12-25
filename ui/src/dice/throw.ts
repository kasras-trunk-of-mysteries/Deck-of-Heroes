// Throws dice into a tray. The whole throw is worked out before the first picture is shown, so the sounds fall exactly on the knocks
// and no die ever comes to rest leaning on another. Nothing here decides what is rolled: it is read off the faces that lie on top.
import type * as Rapier from "@dimforge/rapier3d-compat";
import {lies, SOLID, type Die, type Quat} from "./solids.ts";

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
/** A tray gets bigger with the number of dice, and keeps the shape of the picture it is shown in. */
export function trayFor (n: number, shape: number): Tray {
	const area = Math.max(105, 21 * n + 55), deep = Math.sqrt(area / Math.max(1, Math.min(shape, 2.4)));
	return {wide: area / deep, deep};
}

/** Between 0 and 1, from the computer's own source of chance. */
const pool = new Uint32Array(256);
let at = pool.length;
const chance = (): number => { if (at === pool.length) { crypto.getRandomValues(pool); at = 0; } return pool[at++] / 2 ** 32; };
const between = (a: number, b: number): number => a + (b - a) * chance();
/** Every way of holding a die is equally likely. All its faces are alike, so every number is equally likely, too. */
function anyTurn (): Quat {
	const a = chance(), b = 2 * Math.PI * chance(), c = 2 * Math.PI * chance(), p = Math.sqrt(1 - a), q = Math.sqrt(a);
	return [p * Math.sin(b), p * Math.cos(b), q * Math.sin(c), q * Math.cos(c)];
}

/** Gravity is gentler than on Earth: at this size real dice are over before anyone has watched them. */
const STEP = 1 / 240, G = 300;
/** The knocked-off edges of real dice. The picture rounds them by the same amount. */
export const ROUND = .05;

export function throwDice (dice: Die[], tray: Tray): Thrown {
	// Several throws, and the one that looks best is shown: nobody leaning, near the middle, not over too soon. What was rolled plays no part in it
	let best: Thrown | undefined, bad = Infinity;
	const tries = dice.length < 9 ? 5 : dice.length < 21 ? 2 : 1;
	for (let i = 0; i < 10 && (i < tries || bad >= 100); i++) { const t = once(dice, tray), b = t.leaning * 100 + t.off + 2 * Math.max(0, 1.2 - t.frames / RATE); if (b < bad) { best = t; bad = b; } }
	return best!;
}

function once (dice: Die[], {wide, deep}: Tray): Thrown & {leaning: number; off: number} {
	const r = R!, world = new r.World({x: 0, y: -G, z: 0});
	world.timestep = STEP;
	world.lengthUnit = 2;
	const floor = world.createCollider(r.ColliderDesc.cuboid(wide, 2, deep).setTranslation(0, -2, 0).setFriction(.42).setRestitution(.62)).handle;
	const walls = new Set<number>();
	for (const [x, z, hx, hz] of [[wide / 2 + 2, 0, 2, deep], [-wide / 2 - 2, 0, 2, deep], [0, deep / 2 + 2, wide, 2], [0, -deep / 2 - 2, wide, 2]]) walls.add(world.createCollider(r.ColliderDesc.cuboid(hx, 40, hz).setTranslation(x, 38, z).setFriction(.12).setRestitution(.85)).handle);

	// They leave the hand on the near right side, one behind the other, and fly across the tray
	const across = Math.max(1, Math.min(6, Math.floor(deep / 3.4)));
	const owner = new Map<number, number>();
	const bodies = dice.map((d, i) => {
		const q = anyTurn(), row = Math.floor(i / across), col = i % across, side = Math.min(across, dice.length);
		const x = wide / 2 - 1.8 - (row % 3) * 2.9, y = 10 + Math.floor(row / 3) * 3 + row * .8 + between(0, .4), z = (col - (side - 1) / 2) * 3 + between(-.15, .15);
		const b = world.createRigidBody(r.RigidBodyDesc.dynamic().setTranslation(x, y, z).setRotation({x: q[0], y: q[1], z: q[2], w: q[3]}).setLinvel(-between(.8, 2.7) * wide * (dice.length > 8 ? .72 : 1), between(-40, 25), between(-1.4, 1.4) * deep).setAngvel({x: between(-20, 20), y: between(-20, 20), z: between(6, 30)}).setCcdEnabled(true).setAngularDamping(.15));
		const s = SOLID[d], k = 1 - ROUND / s.faces[0].d;
		const c = world.createCollider(r.ColliderDesc.roundConvexHull(new Float32Array(s.points.flatMap(p => p.map(v => v * k))), ROUND)!.setDensity(1.2).setFriction(.3).setRestitution(.55).setActiveEvents(r.ActiveEvents.CONTACT_FORCE_EVENTS).setContactForceEventThreshold(0), b);
		owner.set(c.handle, i);
		return b;
	});

	const events = new r.EventQueue(true), out: number[] = [], knocks: Knock[] = [], last = new Map<string, number>();
	let frames = 0, calm = 0;
	const keep = () => { for (const b of bodies) { const p = b.translation(), q = b.rotation(); out.push(p.x, p.y, p.z, q.x, q.y, q.z, q.w); } frames++; };
	keep();
	for (let i = 1; i <= 6 / STEP; i++) {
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
		const still = bodies.every(b => { const v = b.linvel(), w = b.angvel(); return Math.hypot(v.x, v.y, v.z) < 1.2 && Math.hypot(w.x, w.y, w.z) < .6; });
		calm = still ? calm + 1 : 0;
		if (calm > .12 / STEP) break;
	}
	const up: number[] = [];
	let leaning = 0;
	bodies.forEach((b, i) => {
		const q = b.rotation(), l = lies(dice[i], [q.x, q.y, q.z, q.w]);
		up.push(l.face);
		if (l.sure < .9995 || b.translation().y > SOLID[dice[i]].faces[0].d + .1 || Math.hypot(b.linvel().x, b.linvel().z) > 2) leaning++;
	});
	const middle = (f: (p: {x: number; z: number}) => number) => Math.abs(bodies.reduce((a, b) => a + f(b.translation()), 0) / bodies.length), off = 2 * middle(p => p.x / wide) + middle(p => p.z / deep);
	world.free(); events.free();
	return {dice, track: new Float32Array(out), frames, knocks, up, leaning, off};
}
