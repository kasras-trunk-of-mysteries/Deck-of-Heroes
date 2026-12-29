<script lang="ts">
	// The dice tray: take any dice in hand, choose what they are made of, and throw them.
	import {keyed} from "../lib/keyed.ts";
	import {onMount, tick} from "svelte";
	import {fade} from "svelte/transition";
	import {shareOut} from "../../../engine/index.ts";
	import {game} from "../lib/game.svelte.ts";
	import Die from "./Die.svelte";
	import {KINDS, MOST, read, type Fall, type Kind, type Way} from "./count.ts";
	import {hand} from "./hand.svelte.ts";
	import {tableOf} from "../lib/places.ts";
	import {Plain} from "./plain.ts";
	import {SOLID, type Die as Shape, type Quat, type V3} from "./solids.ts";
	import {clatter, hush} from "./sound.ts";
	import {themeOf, THEMES} from "./themes.ts";
	import {RATE, ready, throwDice, trayFor, type Thrown, type Tray} from "./throw.ts";
	import {canTrace, NEAR, near, Tracer, WHOLE, type Scene, type Spot} from "./tracer.ts";

	const close = () => { game.rolling = false; hand.rest(); };
	const theme = $derived(themeOf(game.dice.theme));
	const WAYS: [Way, string][] = [["plain", "Straight"], ["higher", "Advantage"], ["lower", "Disadvantage"]];

	let canvas = $state<HTMLCanvasElement>(), box = $state<HTMLElement>(), main = $state<HTMLButtonElement>();
	let painted = $state(false), here = $state(false), falling = $state(false);
	let eye: Tracer | Plain | undefined, thrown: {t: Thrown; falls: Fall[]; tray: Tray; since: number} | undefined, dim: boolean[] | undefined;
	let loop = 0, last = 0, alive = true;
	/** The camera: where it is, and on its way from where to where since when. */
	let spot: Spot = WHOLE, from: Spot = WHOLE, aim: Spot | undefined, set = 0;
	const GLIDE = 420;

	/** Moves the camera a little further towards this spot. Says whether it has arrived. */
	function glide (to: Spot, now: number): boolean { const there = move(to, now); canvas!.style.setProperty("--near", String((1 - spot.size) / (1 - NEAR))); return there; }
	function move (to: Spot, now: number): boolean {
		if (!aim || game.still) { spot = aim = to; return true; }
		if (to.x !== aim.x || to.z !== aim.z || to.size !== aim.size) { from = spot; aim = to; set = now; }
		const t = Math.min(1, (now - set) / GLIDE), k = t * t * (3 - 2 * t), mix = (a: number, b: number) => a + (b - a) * k;
		spot = t === 1 ? to : {x: mix(from.x, to.x), z: mix(from.z, to.z), size: mix(from.size, to.size)};
		return t === 1;
	}

	/** Before a throw the dice lie in the tray in rows, each with its highest number up. */
	function laid (): {scene: Scene; tray: Tray} {
		const dice = hand.falls.map(f => f.die), tray = trayFor(dice.length, shape()), wide = Math.max(1, Math.min(dice.length, Math.floor(tray.wide / 3.1))), rows = Math.ceil(dice.length / wide), at: number[] = [];
		dice.forEach((d, i) => {
			const row = Math.floor(i / wide), n = row < rows - 1 ? wide : dice.length - wide * (rows - 1), f = d === "d4" ? SOLID.d4.faces[3] : SOLID[d].faces.reduce((a, b) => (b.value > a.value ? b : a));
			at.push((i % wide - (n - 1) / 2) * Math.min(3.1, tray.wide / wide), f.d, (row - (rows - 1) / 2) * Math.min(3, (tray.deep - .6) / rows), ...level(f.n, f.up, d));
		});
		return {scene: {dice, at}, tray};
	}
	/** Turns a die so that this face looks up (a d4: down) and its number can be read. */
	function level (n: V3, up: V3, d: Shape): Quat {
		const y: V3 = d === "d4" ? [-n[0], -n[1], -n[2]] : n, z: V3 = [-up[0], -up[1], -up[2]], x: V3 = [y[1] * z[2] - y[2] * z[1], y[2] * z[0] - y[0] * z[2], y[0] * z[1] - y[1] * z[0]];
		// From three axes to a turn. x, y and z are the rows, so this turns them onto the axes of the table
		const m = [x, y, z], w = Math.sqrt(Math.max(0, 1 + m[0][0] + m[1][1] + m[2][2])) / 2, q: Quat = [Math.sqrt(Math.max(0, 1 + m[0][0] - m[1][1] - m[2][2])) / 2, Math.sqrt(Math.max(0, 1 - m[0][0] + m[1][1] - m[2][2])) / 2, Math.sqrt(Math.max(0, 1 - m[0][0] - m[1][1] + m[2][2])) / 2, w];
		if (m[2][1] - m[1][2] < 0) q[0] *= -1; if (m[0][2] - m[2][0] < 0) q[1] *= -1; if (m[1][0] - m[0][1] < 0) q[2] *= -1;
		return q;
	}
	const shape = () => (canvas && canvas.height ? canvas.width / canvas.height : 2);

	/** One moment of the throw, between two of the kept pictures if need be. */
	function moment (t: Thrown, f: number): Float32Array {
		const n = t.dice.length * 7, a = Math.max(0, Math.min(t.frames - 1, Math.floor(f))), b = Math.min(t.frames - 1, a + 1), k = Math.max(0, Math.min(1, f - a)), out = new Float32Array(n);
		for (let i = 0; i < n; i += 7) {
			let same = 0; for (let j = 3; j < 7; j++) same += t.track[a * n + i + j] * t.track[b * n + i + j];
			for (let j = 0; j < 7; j++) out[i + j] = t.track[a * n + i + j] * (1 - k) + t.track[b * n + i + j] * k * (j > 2 && same < 0 ? -1 : 1);
			const l = Math.hypot(out[i + 3], out[i + 4], out[i + 5], out[i + 6]) || 1; for (let j = 3; j < 7; j++) out[i + j] /= l;
		}
		return out;
	}
	function paint (now: number): void {
		loop = 0;
		if (!alive || !eye) return;
		if (eye.lost) { void change(); return; }
		if (falling && thrown) {
			const f = (now - thrown.since) / 1000 * RATE;
			if (now - last > 9.5) {
				if (last && f > 0) eye.slow(now - last);
				last = now;
				// The whole tray while they roll. As the last one settles, the camera comes closer
				glide(f > thrown.t.frames - .3 * RATE ? near(moment(thrown.t, 1e9), thrown.tray) : WHOLE, now);
				eye.draw({dice: thrown.t.dice, at: moment(thrown.t, f)}, thrown.tray, spot, false);
			}
			if (f >= thrown.t.frames - 1) landed();
		} else if (now - last > 9.5) {
			last = now;
			const s = thrown ? {scene: {dice: thrown.t.dice, at: moment(thrown.t, 1e9), dim}, tray: thrown.tray} : laid();
			const there = glide(thrown ? near(s.scene.at, s.tray) : WHOLE, now);
			eye.draw(s.scene, s.tray, spot, there);
		}
		if (falling || eye.gathered < 260) go();
	}
	const go = () => { if (!loop && alive) loop = requestAnimationFrame(paint); };
	const again = () => { last = 0; go(); };

	function landed (): void {
		falling = false; last = 0;
		const r = read(thrown!.falls, thrown!.t.up, hand.way, hand.plus);
		dim = r.dim; hand.told = r.told;
		if (struck) hand.strike = {...hand.strike!, crit: struck === "crit"};
		again();
	}
	function roll (): void {
		if (falling || !here || !hand.falls.length) return;
		const falls = hand.falls, tray = trayFor(falls.length, shape()), t = throwDice(falls.map(f => f.die), tray);
		hand.told = undefined; dim = undefined;
		thrown = {t, falls, tray, since: performance.now() + 20};
		if (!game.dice.quiet) clatter(game.still ? t.knocks.filter(k => k.on === "floor").slice(0, 1) : t.knocks, theme);
		if (game.still) { landed(); return; }
		falling = true; last = 0; go();
	}
	/** Anything else in the hand: the dice of the last throw are picked up again. */
	function pick (f: () => void): void { if (falling) return; f(); thrown = undefined; dim = undefined; hand.told = undefined; again(); }
	const more = (k: Kind) => pick(() => { if (hand.fits(k)) hand.count[k]++; });
	const less = (k: Kind) => pick(() => { if (hand.count[k]) hand.count[k]--; });
	const add = (n: number) => pick(() => { hand.plus = Math.max(-99, Math.min(99, hand.plus + n)); });
	const way = (w: Way) => pick(() => { hand.way = w; if (w !== "plain" && !hand.count.d20) hand.count.d20 = 1; while (hand.falls.length > MOST) hand.count.d20--; });

	// ---- an attack from the sheet
	const strike = $derived(hand.strike), spell = $derived(strike?.spell);
	/** What the d20 itself says about the attack, whatever is added to it. */
	const struck = $derived.by(() => { const n = strike?.step === "hit" ? hand.told?.parts.find(p => p.kind === "d20")?.got[0] : undefined; return n === undefined ? undefined : n >= strike!.critOn ? "crit" : n === 1 ? "miss" : "plain"; });
	const tooMany = $derived(hand.falls.length > MOST);
	/** Dice added by hand, for a blessing or a spell, count for the first kind of damage. */
	const shares = $derived.by(() => {
		if (!hand.told || !hand.hurts.length) return [];
		const [first, ...rest] = hand.hurts, dice = {...first.dice}, own = (k: Kind) => hand.hurts.reduce((n, h) => n + (h.dice[k] ?? 0), 0);
		for (const k of KINDS) if (hand.count[k] !== own(k)) dice[k] = Math.max(0, (dice[k] ?? 0) + hand.count[k] - own(k));
		return shareOut([{...first, dice, plus: first.plus + hand.plus - hand.hurts.reduce((n, h) => n + h.plus, 0)}, ...rest], Object.fromEntries(hand.told.parts.map(p => [p.kind, p.got])));
	});
	/** From the attack roll to the damage. With nothing to choose, the dice fall at once. */
	function wound (): void {
		const crit = !!hand.strike!.crit;
		pick(() => { hand.wound({crit, ...(spell && {on: hand.usual(hand.strike!.way)})}); const on = hand.riders.filter(r => r.on20 && crit).map(r => r.label); if (on.length) hand.wound({on}); });
		if (hand.ways.length < 2 && !hand.riders.length && hand.falls.length) roll();
		// Nothing to throw: "1 + Strength" is what it is
		else if (!hand.falls.length) hand.told = {sum: hand.plus, parts: [], plus: hand.plus, way: "plain"};
	}
	const turn = (change: Parameters<typeof hand.wound>[0]) => { pick(() => hand.wound(change)); flat(); };
	/** The same again: another attack, or the spell from its first ray. */
	const attack = () => { pick(() => (spell ? hand.conjure(spell, strike!.sheet, spell.dice.times > 1 ? strike!.nth : 1) : hand.aim(strike!.attack, strike!.sheet))); flat(); };
	const next = () => pick(() => hand.conjure(spell!, strike!.sheet, strike!.nth + 1));
	/** Nothing to throw: the number is what it is. */
	const flat = () => { if (strike?.step === "damage" && !hand.falls.length) hand.told = {sum: hand.plus, parts: [], plus: hand.plus, way: "plain"}; };
	const more_ = $derived(!!spell && strike!.nth < spell.dice.times);
	const noun = $derived(hand.part?.heal ? "Hit Points" : "damage"), what = $derived(hand.part?.heal ? hand.part.heal === "back" && !/of creatures|maximum/.test(hand.part.hurts[0].type) ? "healing" : hand.part.hurts[0].type : "damage");
	const main_ = $derived.by((): {say: string; run: () => void; off?: boolean} => {
		if (!strike) return {say: "Roll", run: roll};
		// A spell ends with its last ray. Everything else may be done again
		if (spell && hand.told && (strike.step === "damage" || struck === "miss")) return more_ ? {say: `Next ${spell.dice.each}`, run: next} : {say: "Done", run: close};
		if (strike.step === "hit") return hand.told && struck !== "miss" && hand.ways.length ? {say: "Roll the damage", run: wound} : hand.told ? {say: "Attack again", run: attack} : {say: "Roll to hit", run: roll};
		return hand.told ? {say: "Attack again", run: attack} : {say: spell && noun !== "damage" ? what === "healing" ? "Roll the healing" : "Roll the dice" : "Roll the damage", run: roll, off: tooMany};
	});

	/** The graphics card gave up, or never could: the dice are painted instead. */
	async function change (): Promise<void> { eye = undefined; painted = true; await tick(); await begin(); }
	async function begin (): Promise<void> {
		try {
			eye = painted ? new Plain(canvas!, tableOf(game.place)) : new Tracer(canvas!, tableOf(game.place));
			fit();
			await Promise.all([eye.ready(), ready()]);
			await eye.wear(theme);
		} catch (e) { if (painted) throw e; console.warn("Dice are painted:", (e as Error).message); await change(); return; }
		if (!alive) return;
		here = true; again(); flat();
		// Not before now: a button that can't be pressed yet can't be chosen either
		await tick(); main?.focus();
	}
	function fit (e?: ResizeObserverEntry): void {
		if (!canvas || !box) return;
		const exact = e?.devicePixelContentBoxSize?.[0], r = canvas.getBoundingClientRect();
		let w = exact?.inlineSize ?? r.width * devicePixelRatio, h = exact?.blockSize ?? r.height * devicePixelRatio;
		// More points than this nobody sees, but the graphics card feels them
		const k = Math.min(1, Math.sqrt(1.7e6 / Math.max(1, w * h))); w = Math.round(w * k); h = Math.round(h * k);
		if (w && h && (canvas.width !== w || canvas.height !== h)) { canvas.width = w; canvas.height = h; again(); }
	}
	onMount(() => {
		painted = !canTrace();
		void tick().then(begin);
		const see = new ResizeObserver(e => fit(e[0]));
		see.observe(box!);
		return () => { alive = false; cancelAnimationFrame(loop); hush(); see.disconnect(); eye?.end(); };
	});
	async function wear (id: string): Promise<void> { if (falling) return; game.dice = {...game.dice, theme: id}; game.settle(); await eye?.wear(themeOf(id)); again(); }

	const sign = (n: number) => (n < 0 ? `−${-n}` : `+${n}`);
	const told = $derived(hand.told);
	/** "20 and 7, plus 2": where the sum comes from. Nothing if there is nothing to add up. */
	const why = $derived.by(() => {
		if (!told) return "";
		const bits = told.parts.map(p => `${p.kind}: ${p.got.map((g, i) => (p.not.length ? `${g} (not ${p.not[i]})` : g)).join(", ")}`), many = told.parts.reduce((a, p) => a + p.got.length, 0) > 1;
		return [...(many || told.plus || told.way !== "plain" ? bits : []), ...(told.plus ? [sign(told.plus)] : [])].join("  ·  ");
	});
	const sum = $derived(shares.length ? shares.reduce((n, x) => n + x.n, 0) : told?.sum);
	/** "Half as much damage on a successful one", rounded down kind by kind. */
	const halved = $derived(spell?.dc && spell.dice.half && hand.part && !hand.part.onHit && !hand.part.heal && shares.length ? shares.map(x => `${Math.floor(x.n / 2)}${shares.length > 1 ? ` ${x.type}` : ""}`).join(" + ") : "");
	const pure = $derived.by(() => { if (struck) return struck === "crit" ? "A Critical Hit! Its damage dice are thrown twice." : struck === "miss" ? "A natural 1 always misses." : ""; const p = told?.parts.find(x => x.kind === "d20"); return p?.got.length !== 1 ? "" : p.got[0] === 20 ? "A natural 20!" : p.got[0] === 1 ? "A natural 1." : ""; });
	const held = $derived(KINDS.filter(k => hand.count[k]).map(k => `${hand.count[k]}${k}`).join(" + ") + (hand.plus ? ` ${sign(hand.plus)}` : ""));

	function key (e: KeyboardEvent): void {
		if (e.key === "Escape") close(); else if (e.key !== "Tab") { e.stopImmediatePropagation(); return; } else { round(e); return; }
		e.preventDefault(); e.stopImmediatePropagation();
	}
	/** Tab stays with the dice as long as they are on the table. */
	function round (e: KeyboardEvent): void {
		const all = [...document.querySelectorAll<HTMLElement>(".dicebox button:not(:disabled)")], i = all.indexOf(document.activeElement as HTMLElement);
		e.preventDefault(); e.stopImmediatePropagation();
		all[(i + (e.shiftKey ? -1 : 1) + all.length) % all.length]?.focus();
	}
</script>

<svelte:window onkeydowncapture={key} />

<div class="dicebox" role="dialog" aria-label="Dice" transition:fade={{duration: game.still ? 0 : 180}}>
	<header>
		<button class="words" onclick={close}>Put the dice away</button>
		<div class="sets" role="radiogroup" aria-label="What the dice are made of">
			{#each THEMES as t (t.id)}<button class="set" role="radio" aria-checked={t.id === theme.id} aria-label={t.name} title={t.name} class:on={t.id === theme.id} onclick={() => wear(t.id)}><Die die="d20" size={34} colors={t.swatch} /></button>{/each}
		</div>
		<button class="words" onclick={() => { game.dice = {...game.dice, quiet: !game.dice.quiet}; game.settle(); if (game.dice.quiet) hush(); }}>{game.dice.quiet ? "Sound is off" : "Sound is on"}</button>
	</header>
	<p class="name">{#if strike}<b>{strike.attack.name}</b> {#if spell && spell.dice.times > 1}{`${spell.dice.each} ${strike.nth} of ${spell.dice.times}, `}{/if}{strike.step === "hit" ? "to hit" : strike.crit ? "damage of a Critical Hit" : spell ? what : "damage"}{#if spell}{spell.slot > spell.spell.ent.level ? `, cast at level ${spell.slot}` : ""}{#if strike.step === "damage" && spell.dc && !hand.part?.onHit && !hand.part?.heal}. {spell.dice.save![0].toUpperCase()}{spell.dice.save!.slice(1)} save, DC {spell.dc}{/if}{/if}{:else}<b>{theme.name}</b> {theme.say}{/if}</p>
	<div class="tray" bind:this={box} class:here data-kind={painted ? "painted" : "traced"}>{#key painted}<canvas bind:this={canvas}></canvas>{/key}</div>
	<div class="told" aria-live="polite">
		{#if told}<strong class:pop={!game.still}>{sum}</strong>{#if shares.length}<span><b>{shares.map(x => `${shares.length > 1 ? `${x.n} ` : ""}${x.type}`).join(" + ")}{hand.part?.heal ? "" : " damage"}</b>{told.parts.length ? why : "Nothing to roll"}{#if halved}<br>On a successful save: {halved}{/if}</span>{:else if why || pure}<span>{#if pure}<b>{pure}</b>{/if}{pure && why ? " " : ""}{why}</span>{/if}
		{:else if tooMany}<span>That is more than {MOST} dice. Switch something off and throw it apart.</span>
		{:else}<span>{falling ? " " : !here ? "Taking out the dice…" : hand.falls.length ? `In your hand: ${held}` : "Tap the dice you need."}</span>{/if}
	</div>
	{#if hand.note && !told && !falling}<p class="says">{hand.note}</p>{/if}
	{#if strike?.step === "damage" && !falling && !told}
		<div class="along">
			{#if hand.ways.length > 1}<div role="radiogroup" aria-label={spell ? "Which of its dice" : "How you hit"}>{#each hand.ways as w, i}<button class="words" role="radio" aria-checked={strike.way === i} class:on={strike.way === i} onclick={() => turn({way: i, on: hand.usual(i), crit: strike.crit && (!spell || !!spell.dice.throws[i].onHit)})}>{w.label}{w.when ? `, ${w.when}` : ""}</button>{/each}</div>{/if}
			{#each keyed(hand.riders, r => r.label) as {one: r, nth} (nth)}<button class="words" role="checkbox" aria-checked={strike.on.includes(r.label)} class:on={strike.on.includes(r.label)} onclick={() => turn({on: strike.on.includes(r.label) ? strike.on.filter(x => x !== r.label) : [...strike.on, r.label]})}>{r.extra.instead ? "" : "+ "}{r.label}</button>{/each}
			{#if !spell || hand.part?.onHit}<button class="words" role="checkbox" aria-checked={strike.crit} class:on={strike.crit} onclick={() => turn({crit: !strike.crit})}>Critical Hit</button>{/if}
		</div>
		{#if spell && (hand.ways.length > 1 || spell.dice.check)}<p class="says">{hand.part?.says}{spell.dice.check ? " A higher spell slot changes more than these dice, so read the spell too." : ""}</p>{/if}
	{/if}
	<div class="hand">
		{#each KINDS as k (k)}
			<div class="kind" class:held={hand.count[k]}>
				<button class="take" onclick={() => more(k)} disabled={falling || !hand.fits(k)} aria-label="Take a {k}"><Die die={k} size={50} text={k === "d100" ? "00" : k.slice(1)} /></button>
				<div class="how"><button class="less" onclick={() => less(k)} disabled={falling || !hand.count[k]} aria-label="Put back a {k}">−</button><span>{hand.count[k] || ""}{k}</span></div>
			</div>
		{/each}
		<div class="plus"><div><button onclick={() => add(-1)} disabled={falling} aria-label="One less">−</button><b>{sign(hand.plus)}</b><button onclick={() => add(1)} disabled={falling} aria-label="One more">+</button></div><span>added to the sum</span></div>
	</div>
	<footer>
		<div class="ways" role="radiogroup" aria-label="How the d20 is rolled" class:gone={strike?.step === "damage"}>{#each WAYS as [w, name]}<button class="words" role="radio" aria-checked={hand.way === w} class:on={hand.way === w} disabled={falling} onclick={() => way(w)}>{name}</button>{/each}</div>
		<button class="plate" bind:this={main} onclick={main_.run} disabled={!here || main_.off || (!hand.falls.length && !told)}>{main_.say}</button>
		<div class="end">{#if strike}{#if strike.step === "hit" ? !told : told?.parts.length}<button class="words" disabled={falling || !here} onclick={strike.step === "hit" ? wound : roll}>{strike.step === "hit" ? "Only the damage" : "Roll it again"}</button>{:else if strike.step === "hit" && struck !== "miss"}<button class="words" onclick={attack}>Attack again</button>{:else if spell && struck === "miss"}<button class="words" onclick={attack}>Attack again</button>{/if}{:else}<button class="words" disabled={falling || (!hand.falls.length && !hand.plus)} onclick={() => pick(() => { for (const k of KINDS) hand.count[k] = 0; hand.plus = 0; hand.way = "plain"; })}>Empty my hand</button>{/if}</div>
	</footer>
</div>

<style>
	.dicebox { position: fixed; inset: 0; z-index: 130; display: flex; flex-direction: column; align-items: center; padding: 12px 36px 20px; color: var(--chalk); background: radial-gradient(ellipse 75% 65% at 50% 38%, rgb(255 176 82 / .1), transparent 75%), linear-gradient(rgb(var(--dusk, 8 4 2) / var(--dusk-from, .5)), rgb(var(--dusk, 8 4 2) / var(--dusk-to, .72))), var(--tex-table) center / cover; }
	header { width: 100%; display: grid; grid-template-columns: 1fr auto 1fr; align-items: center; }
	header > :last-child { justify-self: end; } header > :first-child { justify-self: start; }
	.sets { display: flex; gap: 12px; }
	.set { padding: 4px; border-radius: 50%; opacity: .72; transition: opacity var(--quick), transform var(--quick); }
	.set:hover { opacity: 1; } .set.on { opacity: 1; transform: scale(1.2); box-shadow: 0 0 0 1.5px var(--brass); }
	.name { font-style: italic; color: var(--chalk-soft); margin: 7px 0 6px; } .name b { font: 700 19px/1 var(--title); color: var(--brass-light); margin-right: 8px; }
	.tray { flex: 1; min-height: 0; width: 100%; max-width: 2200px; position: relative; }
	canvas { position: absolute; inset: 0; width: 100%; height: 100%; opacity: 0; transition: opacity .35s; mask: linear-gradient(90deg, transparent, #000 2.4%, #000 97.6%, transparent), linear-gradient(transparent, #000 1.5%, #000 96%, transparent), radial-gradient(ellipse 50% 50%, #000 calc(150% - 82% * var(--near, 0)), transparent calc(190% - 90% * var(--near, 0))); mask-composite: intersect; }
	.here canvas { opacity: 1; }
	:global(.still) canvas { transition: none; }
	.told { height: 62px; display: flex; align-items: center; justify-content: center; gap: 20px; font-size: 18px; color: var(--chalk-soft); }
	/* In the title face, 111 looks like III */
	.told strong { font: 700 58px/1 "Clear Numbers", var(--title); color: var(--brass-light); text-shadow: 0 2px 6px rgb(0 0 0 / .7); font-variant-numeric: lining-nums; }
	.told span { max-width: 900px; max-height: 56px; overflow-y: auto; scrollbar-width: thin; } .told b { margin-right: 10px; color: var(--brass-light); font-weight: 700; }
	.pop { animation: pop .32s var(--ease); }
	@keyframes pop { from { transform: scale(1.7); opacity: 0; } }
	.hand { display: flex; align-items: flex-end; gap: 22px; margin: 4px 0 14px; }
	.kind { display: grid; justify-items: center; gap: 3px; color: var(--chalk-soft); width: 74px; transition: color var(--quick); }
	.held { color: var(--brass-light); }
	.take { padding: 3px; transition: transform .12s; } .take:hover:not(:disabled) { color: var(--brass-light); transform: translateY(-3px); } .take:active:not(:disabled) { transform: translateY(0); } .take:disabled { opacity: .5; }
	.how { display: flex; align-items: center; justify-content: center; gap: 5px; font: 500 18px/1 var(--caps); height: 24px; }
	.how span { min-width: 34px; text-align: center; font-variant-numeric: lining-nums; }
	.less, .plus button { width: 24px; height: 24px; text-align: center; font: 700 21px/20px var(--text); color: var(--brass); border-radius: 50%; } .less:hover:not(:disabled), .plus button:hover:not(:disabled) { color: var(--brass-light); background: rgb(var(--gleam) / .12); }
	.less:disabled { visibility: hidden; } .plus button:disabled { opacity: .5; }
	.kind:not(.held) .less { display: none; }
	.plus { text-align: center; margin-left: 10px; font: italic 400 15px/24px var(--text); color: var(--chalk-soft); } .plus div { display: flex; align-items: center; gap: 6px; height: 50px; justify-content: center; } .plus b { font: 700 27px/1 "Clear Numbers", var(--title); color: var(--brass-light); min-width: 44px; font-variant-numeric: lining-nums; }
	footer { width: 100%; display: grid; grid-template-columns: 1fr auto 1fr; align-items: center; gap: 26px; }
	.ways { justify-self: end; display: flex; gap: 12px; } .ways .on { color: var(--brass-light); text-decoration: underline; text-decoration-color: var(--brass); text-underline-offset: 5px; }
	.end { justify-self: start; } .gone { visibility: hidden; }
	.along { display: flex; flex-wrap: wrap; justify-content: center; gap: 4px 26px; margin: 0 0 8px; } .along > div { display: flex; flex-wrap: wrap; justify-content: center; gap: 4px 14px; }
	.says { max-width: 900px; margin: -2px 0 8px; font-size: 15.5px; font-style: italic; line-height: 1.3; text-align: center; color: var(--chalk-soft); max-height: 42px; overflow-y: auto; scrollbar-width: thin; }
	.along .on { color: var(--brass-light); text-decoration: underline; text-decoration-color: var(--brass); text-underline-offset: 5px; }
</style>
