import {beforeAll, describe, expect, it} from "vitest";
import {falls, KINDS, read, type Count} from "../ui/src/dice/count.ts";
import {DICE, dot, lies, SOLID, type Die, type V3} from "../ui/src/dice/solids.ts";
import {ready, throwDice, trayFor} from "../ui/src/dice/throw.ts";

// The physics looks for a clock in the window that tests/setup.ts only pretends to have
(globalThis as any).window.performance ??= performance;

const none: Count = {d4: 0, d6: 0, d8: 0, d10: 0, d12: 0, d20: 0, d100: 0};
/** The face that says this number. */
const face = (d: Die, v: number) => SOLID[d].faces.findIndex(f => f.value === v);

describe("the seven dice", () => {
	it("have the right faces, each number once", () => {
		const want: Record<Die, number[]> = {d4: [1, 2, 3, 4], d6: [1, 2, 3, 4, 5, 6], d8: [1, 2, 3, 4, 5, 6, 7, 8], d10: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9], d100: [0, 10, 20, 30, 40, 50, 60, 70, 80, 90], d12: Array.from({length: 12}, (_, i) => i + 1), d20: Array.from({length: 20}, (_, i) => i + 1)};
		for (const d of DICE) expect(SOLID[d].faces.map(f => f.value).sort((a, b) => a - b), d).toEqual(want[d]);
	});
	it("have faces that add up to the same on opposite sides", () => {
		for (const [d, sum] of [["d6", 7], ["d8", 9], ["d10", 9], ["d100", 90], ["d12", 13], ["d20", 21]] as [Die, number][]) for (const f of SOLID[d].faces) {
			const back = SOLID[d].faces.find(o => dot(o.n, f.n) < -.999)!;
			expect(f.value + back.value, `${d} ${f.value}`).toBe(sum);
		}
	});
	it("have 2, 8 and 14 around the 20, as real ones do", () => {
		const top = SOLID.d20.faces[face("d20", 20)], near = [...SOLID.d20.faces].filter(f => f !== top).sort((a, b) => dot(b.n, top.n) - dot(a.n, top.n)).slice(0, 3);
		expect(near.map(f => f.value).sort((a, b) => a - b)).toEqual([2, 8, 14]);
	});
	it("show on a d4 the number of the corner that points up, on all three sides that can be seen", () => {
		for (const down of SOLID.d4.faces) for (const f of SOLID.d4.faces) if (f !== down) {
			// The corner farthest from the face it lies on is the tip
			const at = (p: [number, number]): V3 => [0, 1, 2].map(i => f.c[i] + f.right[i] * p[0] + f.up[i] * p[1]) as V3;
			const tip = f.corners.reduce((a, _, i) => (dot(at(f.corners[i]), down.n) < dot(at(f.corners[a]), down.n) ? i : a), 0);
			expect(f.marks![tip]).toBe(String(down.value));
		}
	});
});

describe("reading the dice", () => {
	it("adds everything up", () => {
		const f = falls({...none, d6: 2, d8: 1}, "plain"), r = read(f, [face("d6", 3), face("d6", 5), face("d8", 8)], "plain", 4);
		expect(r.told.sum).toBe(20);
		expect(r.dim).toEqual([false, false, false]);
	});
	it("keeps the higher d20 with Advantage and the lower one with Disadvantage, and leaves other dice alone", () => {
		const f = falls({...none, d4: 1, d20: 1}, "higher"), up = [face("d4", 4), face("d20", 7), face("d20", 18)];
		expect(f.map(x => x.die)).toEqual(["d4", "d20", "d20"]);
		expect(read(f, up, "higher", 0)).toMatchObject({told: {sum: 22, parts: [{got: [4], not: []}, {got: [18], not: [7]}]}, dim: [false, true, false]});
		expect(read(f, up, "lower", 0)).toMatchObject({told: {sum: 11}, dim: [false, false, true]});
		expect(read(f, [0, face("d20", 9), face("d20", 9)], "higher", 0).dim.filter(Boolean)).toHaveLength(1);
	});
	it("reads a d100 from two dice, and a 0 on a d10 as 10", () => {
		const f = falls({...none, d10: 1, d100: 1}, "plain");
		expect(f.map(x => x.die)).toEqual(["d10", "d100", "d10"]);
		expect(read(f, [face("d10", 0), face("d100", 0), face("d10", 0)], "plain", 0).told.parts.map(p => p.got)).toEqual([[10], [100]]);
		expect(read(f, [face("d10", 3), face("d100", 70), face("d10", 0)], "plain", 0).told.sum).toBe(73);
		expect(read(f, [face("d10", 3), face("d100", 0), face("d10", 6)], "plain", 0).told.parts[1].got).toEqual([6]);
	});
});

describe("throwing", () => {
	beforeAll(ready);
	it("ends with every die flat on the lining, inside the tray, and says which face is up", () => {
		for (const dice of [["d20"], KINDS.map(k => k as Die), Array(8).fill("d6")] as Die[][]) {
			const tray = trayFor(dice.length, 2), t = throwDice(dice, tray), last = t.track.slice((t.frames - 1) * dice.length * 7);
			dice.forEach((d, i) => {
				const [x, y, z, ...q] = last.slice(i * 7, i * 7 + 7), l = lies(d, q as [number, number, number, number]);
				expect(l.face).toBe(t.up[i]);
				expect(l.sure, `${d} lies flat`).toBeGreaterThan(.999);
				expect(Math.abs(y - SOLID[d].faces[0].d), `${d} touches the lining`).toBeLessThan(.12);
				expect(Math.abs(x)).toBeLessThan(tray.wide / 2); expect(Math.abs(z)).toBeLessThan(tray.deep / 2);
			});
			expect(t.knocks.some(k => k.on === "floor")).toBe(true);
			expect(t.knocks.every(k => k.t <= t.frames / 120 + .01 && k.force > 0 && k.force <= 1)).toBe(true);
			expect(t.frames / 120).toBeLessThan(6);
		}
	});
	it("is fair", () => {
		// Chi square: with fair dice a value beyond the limit turns up once in a hundred thousand runs
		for (const [die, limit] of [["d20", 57], ["d6", 31], ["d10", 40], ["d4", 27]] as [Die, number][]) {
			const seen = new Map<number, number>(), n = 20, times = 40, tray = trayFor(n, 2);
			for (let i = 0; i < times; i++) for (const f of throwDice(Array(n).fill(die), tray).up) seen.set(f, (seen.get(f) ?? 0) + 1);
			const want = n * times / SOLID[die].faces.length;
			expect(SOLID[die].faces.reduce((a, _, i) => a + ((seen.get(i) ?? 0) - want) ** 2 / want, 0), die).toBeLessThan(limit);
		}
	}, 60000);
});
