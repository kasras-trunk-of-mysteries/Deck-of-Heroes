// The clatter of dice, made of a few ringing tones and a breath of noise. No recordings: every material sounds its own way.
import type {Knock} from "./throw.ts";
import type {Theme} from "./themes.ts";

let ctx: AudioContext | undefined, out: GainNode | undefined;
const made = new Map<string, AudioBuffer[]>();

/** Tones of the thing that rings: how high, how loud, how long in seconds. */
function strike (c: AudioContext, tones: [number, number, number][], noise: number, dull: number, long: number): AudioBuffer {
	const n = Math.floor(c.sampleRate * long), b = c.createBuffer(1, n, c.sampleRate), d = b.getChannelData(0);
	let low = 0;
	for (let i = 0; i < n; i++) {
		const t = i / c.sampleRate;
		low += (Math.random() * 2 - 1 - low) * dull;
		let v = low * noise * Math.exp(-t / .006);
		for (const [f, a, l] of tones) v += a * Math.sin(2 * Math.PI * f * t) * Math.exp(-t / l);
		d[i] = v * Math.min(1, t / .0004);
	}
	return b;
}
function sounds (c: AudioContext, t: Theme, on: Knock["on"]): AudioBuffer[] {
	const key = `${t.id} ${on}`, old = made.get(key);
	if (old) return old;
	const p = t.pitch, r = t.ring;
	const list = [0, 1, 2, 3].map(i => {
		const w = 1 + (i - 1.5) * .07 + (Math.random() - .5) * .03;
		const die = (k: number): [number, number, number][] => [[2150, .5, .008], [3270, .42, .007], [4890, .3, .006], [6900, .2, .0045], [9400, .1, .003]].map(([f, a, l]) => [f * p * w, a * k, l * r]);
		// Velvet over wood: a soft thud with only a little of the die in it. The rim: a wooden knock. Another die: the clack
		if (on === "floor") return strike(c, [[165 * w, .75, .03], [310 * w, .4, .018], ...die(.22)], .9, .16, .16 + .05 * r);
		if (on === "wall") return strike(c, [[540 * w, .6, .022], [980 * w, .42, .016], [1730 * w, .22, .01], ...die(.4)], .8, .4, .16 + .05 * r);
		return strike(c, die(1), 1, .75, .1 + .05 * r);
	});
	made.set(key, list);
	return list;
}

/** Plays the knocks of a throw. They are handed over all at once, so each comes on the thousandth of a second. */
export function clatter (knocks: Knock[], t: Theme): void {
	try {
		ctx ??= new AudioContext();
		void ctx.resume();
		hush();
		out = ctx.createGain(); out.gain.value = .55;
		const press = ctx.createDynamicsCompressor(); press.threshold.value = -14; press.ratio.value = 5; press.attack.value = .001; press.release.value = .08;
		out.connect(press).connect(ctx.destination);
		const start = ctx.currentTime + .02;
		// Forty dice knock three hundred times. The loudest hundred and fifty are all anyone can tell apart
		for (const k of [...knocks].sort((a, b) => b.force - a.force).slice(0, 150)) {
			const s = ctx.createBufferSource(), g = ctx.createGain(), side = ctx.createStereoPanner(), list = sounds(ctx, t, k.on);
			s.buffer = list[Math.floor(Math.random() * list.length)]; s.playbackRate.value = .93 + Math.random() * .14;
			g.gain.value = Math.min(1, .06 + k.force ** 1.25 * 1.1); side.pan.value = Math.max(-1, Math.min(1, k.x)) * .55;
			s.connect(g).connect(side).connect(out); s.start(start + k.t);
		}
	} catch { /* no loudspeaker: the dice fall in silence */ }
}
export function hush (): void { out?.disconnect(); out = undefined; }
