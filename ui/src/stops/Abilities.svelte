<script lang="ts">
	// Six scores: the book's standard array, point buy, or real dice. Then the points a background or feat adds.
	import {untrack} from "svelte";
	import {ABILITIES, ABILITY_NAME, signed, type Ability, type Choice, type Scores} from "../../../engine/index.ts";
	import {rollDie} from "../lib/dice.ts";
	import {game} from "../lib/game.svelte.ts";
	import {countNum} from "../lib/dm.ts";
	import Tap from "../text/Tap.svelte";
	import Die from "./Die.svelte";
	import Foot from "./Foot.svelte";
	import Heading from "./Heading.svelte";

	let {raise}: {raise?: Choice} = $props();
	const hero = $derived(game.hero!), sheet = $derived(game.sheet!);
	const cls = $derived(sheet.classes[0]);
	const spread = $derived(cls ? game.book!.spread.get(cls.name.toLowerCase()) : undefined);
	/** Abilities in the order this class wants them, so any six numbers can be laid out sensibly. */
	const order = $derived([...ABILITIES].sort((a, b) => (spread ? spread[b]! - spread[a]! : 0)));
	const lay = (values: number[]): Scores => { const v = [...values].sort((x, y) => y - x); return Object.fromEntries(order.map((a, i) => [a, v[i]])); };
	const COST: Record<number, number> = {8: 0, 9: 1, 10: 2, 11: 3, 12: 4, 13: 5, 14: 7, 15: 9};
	const method = $derived(hero.abilities.method);
	const budget = $derived(27 + (hero.dm?.num?.["points:buy"] ?? 0));
	const spent = $derived(ABILITIES.reduce((n, a) => n + (COST[hero.abilities.scores[a] ?? 8] ?? 0), 0));
	const set = $derived(ABILITIES.every(a => hero.abilities.scores[a] != null));
	const dice = $derived(hero.abilities.dice);
	let rolling = $state(0);
	let held = $state<Ability | null>(null);

	const use = (m: "array" | "points" | "dice") => {
		held = null;
		if (m === method && set) return;
		game.change(c => {
			c.abilities = m === "dice" ? {method: m, scores: {}} : {method: m, scores: spread ? {...spread} : lay([15, 14, 13, 12, 10, 8]), auto: true};
		});
	};
	// The suggested spread is dealt out the first time, so a newcomer can simply go on
	$effect(() => { if (!raise && !set && method !== "dice") untrack(() => use(method)); });

	function roll (): void {
		rolling++;
		held = null;
		const sets = Array.from({length: 6}, () => Array.from({length: 4}, () => rollDie(6)));
		game.change(c => { c.abilities = {method: "dice", dice: sets, scores: lay(sets.map(best))}; });
	}
	const best = (d: number[]) => d.reduce((a, b) => a + b, 0) - Math.min(...d);
	function tap (a: Ability): void {
		if (raise || method === "points" || !set) return;
		if (!held) { held = a; return; }
		if (held !== a) { const b = held; game.change(c => { const s = c.abilities.scores; [s[a], s[b]] = [s[b], s[a]]; delete c.abilities.auto; }); }
		held = null;
	}
	const step = (a: Ability, by: number) => game.change(c => { c.abilities.scores[a] = (c.abilities.scores[a] ?? 8) + by; delete c.abilities.auto; });
	const canStep = (a: Ability, by: number) => { const v = hero.abilities.scores[a] ?? 8, to = v + by; return to in COST && spent - COST[v] + COST[to] <= budget; };

	// Raising scores
	const count = (a: string) => raise?.picked.filter(p => p === a).length ?? 0;
	const left = $derived(raise ? raise.count - raise.picked.length : 0);
	const opt = (a: Ability) => raise?.options.find(o => o.id === a);
	const canAdd = (a: Ability) => !!opt(a) && !opt(a)!.blocked && (raise!.count === 1 ? !count(a) : left > 0 && count(a) < (raise!.each ?? 1)) && sheet.abilities[a].score.value < 20 + (raise!.ask.includes("30") ? 10 : 0);
	const add = (a: Ability) => game.points(raise!, raise!.count === 1 ? [a] : [...raise!.picked, a]);
	const drop = (a: Ability) => { const p = [...raise!.picked]; p.splice(p.lastIndexOf(a), 1); game.points(raise!, p); };
	const primary = $derived(cls ? game.book!.likes.get(cls.name.toLowerCase())?.primary : undefined);
</script>

{#if raise}
	<Heading title={raise.title} ask={raise.ask} />
{:else}
	<Heading title="Ability scores" ask={method === "points" ? `You have ${budget} points. Higher scores cost more.` : method === "dice" ? "Roll four dice six times. The lowest die of each roll is set aside." : cls ? `The book suggests this spread for a ${cls.name}. Tap two abilities to swap their numbers.` : "Tap two abilities to swap their numbers."} />
	<div class="ways">
		{#each [["array", "Standard array"], ["points", "Point buy"], ["dice", "Roll dice"]] as const as [m, name]}<button class:on={method === m} onclick={() => use(m)}>{name}</button>{/each}
	</div>
{/if}

<div class="mid">
	<div class="six">
		{#each ABILITIES as a}
			{@const v = sheet.abilities[a]}
			{@const open = !raise || (!!opt(a) && !opt(a)!.blocked) || count(a) > 0}
			<div class="stone" class:held={held === a} class:dim={!open} class:up={count(a) > 0}>
				<button class="face" disabled={!!raise || method === "points" || !set} onclick={() => tap(a)} aria-label="{ABILITY_NAME[a]} {v.set ? v.score.value : 'not set'}">
					<span class="name">{ABILITY_NAME[a]}</span>
					<span class="score">{v.set ? v.score.value : "–"}</span>
					<span class="mod">{v.set ? signed(v.mod) : ""}</span>
				</button>
				{#if raise}
					<div class="steps">{#if open}<button aria-label="Take a point from {ABILITY_NAME[a]}" disabled={!count(a)} onclick={() => drop(a)}>−</button><i>{count(a) ? `+${count(a)}` : ""}</i><button aria-label="Add a point to {ABILITY_NAME[a]}" disabled={!canAdd(a)} onclick={() => add(a)}>+</button>{/if}</div>
				{:else if method === "points"}
					<div class="steps"><button aria-label="Lower {ABILITY_NAME[a]}" disabled={!canStep(a, -1)} onclick={() => step(a, -1)}>−</button><i></i><button aria-label="Raise {ABILITY_NAME[a]}" disabled={!canStep(a, 1)} onclick={() => step(a, 1)}>+</button></div>
				{:else}<div class="steps"></div>{/if}
				<p>{game.book!.measures[a]}</p>
			</div>
		{/each}
	</div>
	{#if !raise && method === "dice"}
		<div class="tray">
			{#if dice}{#each dice as d, i}<div class="set">{#each d as n, j}<Die {n} turn={rolling} wait={i * 18 + j * 12} out={j === d.indexOf(Math.min(...d))} />{/each}<b>{best(d)}</b></div>{/each}{/if}
		</div>
	{/if}
</div>

{#if raise}
	<Foot ready={left <= 0} onact={() => game.next()}>{#snippet right()}<span class="say"><Tap num={countNum(raise)} title={raise.title} text={left > 0 ? `${left} ${left === 1 ? "point" : "points"} left` : "All points spent"} /></span>{/snippet}</Foot>
{:else}
	<Foot ready={set || method === "dice"} open={!set} label={method === "dice" && !set ? "Roll the dice" : "Next"} onact={() => (method === "dice" && !set ? roll() : game.next())}>
		{#snippet right()}
			{#if method === "points"}<span class="say"><Tap title="Points to spend" text="{budget - spent} points left" num={{id: "points:buy", value: budget, parts: [{label: "The rules give you", value: 27}, ...(budget === 27 ? [] : [{label: "DM override", value: budget - 27, dm: true}])]}} /></span>
			{:else if method === "dice" && set}<button class="words" onclick={roll}>Roll all again</button>
			{:else if primary}<span class="say">A {cls.name} relies on {primary}.</span>{/if}
		{/snippet}
	</Foot>
{/if}

<style>
	.ways { display: flex; justify-content: center; gap: 30px; }
	.ways button { font: 500 18px/1.2 var(--caps); color: var(--chalk-soft); padding: 3px 2px 5px; border-bottom: 2px solid transparent; transition: color var(--quick); }
	.ways button:hover { color: var(--brass-light); }
	.ways .on { color: var(--brass-light); border-color: var(--brass); }
	.mid { flex: 1; min-height: 0; display: flex; flex-direction: column; justify-content: center; gap: 22px; }
	.six { display: grid; grid-template-columns: repeat(6, minmax(0, 150px)); justify-content: center; gap: 14px; }
	.stone { text-align: center; transition: opacity var(--quick); }
	.face { position: relative; width: 100%; padding: 13px 6px 11px; display: grid; justify-items: center; color: var(--ink); border-radius: 10px 10px 46% 46% / 10px 10px 22% 22%; background: url("/tex/paper.webp") center / 500px, var(--paper); box-shadow: 0 10px 18px rgb(0 0 0 / .5), inset 0 0 26px rgb(120 84 34 / .42), inset 0 0 0 1.5px rgb(122 90 34 / .55); transition: transform var(--quick) var(--ease), box-shadow var(--quick); }
	button.face:not(:disabled):hover { transform: translateY(-3px); }
	.held .face { transform: translateY(-9px); box-shadow: 0 20px 26px rgb(0 0 0 / .55), inset 0 0 26px rgb(120 84 34 / .4), 0 0 0 3px var(--brass); }
	.up .face { box-shadow: 0 10px 18px rgb(0 0 0 / .5), inset 0 0 26px rgb(120 84 34 / .42), 0 0 0 3px var(--brass); }
	.name { font: 500 17px/1.1 var(--caps); color: var(--ink-soft); }
	.score { font: 700 68px/1 var(--title); color: var(--deep); margin-top: 5px; }
	.mod { min-height: 25px; font: 700 21px/1.2 var(--title); }
	.dim { opacity: .42; }
	.steps { height: 44px; display: flex; align-items: center; justify-content: center; gap: 10px; margin-top: 8px; }
	.steps button { width: 36px; height: 36px; border-radius: 50%; border: 1.5px solid var(--brass-dark); background: rgb(20 10 5 / .6); color: var(--brass-light); font: 700 23px/1 var(--title); text-align: center; }
	.steps button:hover:not(:disabled) { background: rgb(96 64 22 / .75); }
	.steps button:disabled { opacity: .28; }
	.steps i { min-width: 24px; font: 700 20px/1 var(--title); color: var(--brass-light); }
	p { font-size: 14.5px; line-height: 1.25; color: var(--chalk-soft); font-style: italic; text-wrap: balance; }
	.tray { min-height: 64px; display: flex; flex-wrap: wrap; justify-content: center; gap: 12px 24px; }
	.set { display: flex; align-items: center; gap: 5px; }
	.set b { font: 700 25px/1 var(--title); color: var(--brass-light); margin-left: 6px; min-width: 28px; }
	.say { font-style: italic; color: var(--chalk-soft); }
</style>
