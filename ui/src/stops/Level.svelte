<script lang="ts">
	// How experienced the hero starts out, and how Hit Points above level 1 are found.
	import {game} from "../lib/game.svelte.ts";
	import {rollDie} from "../lib/dice.ts";
	import Entries from "../text/Entries.svelte";
	import Foot from "./Foot.svelte";
	import Heading from "./Heading.svelte";
	const hero = $derived(game.hero!);
	const cls = $derived(game.db!.need("class", hero.levels[0].cls));
	const faces = $derived(cls.hd.faces as number);
	const n = $derived(hero.levels.length);
	const rolled = $derived(hero.levels.some(l => l.hp));
	const set = (to: number) => game.change(c => {
		const last = c.levels.at(-1)!.cls;
		while (c.levels.length < to) c.levels.push(rolled ? {cls: last, hp: rollDie(faces)} : {cls: last});
		c.levels.length = to;
	});
	const roll = () => game.change(c => { c.levels.forEach((l, i) => { if (i) l.hp = rollDie(faces); }); });
	const fixed = () => game.change(c => { for (const l of c.levels) delete l.hp; });
</script>

<Heading title="How seasoned is your hero?" ask="New adventurers start at level 1. Ask your Dungeon Master if your group starts higher." />
<div class="mid">
	<div class="dial">
		<button class="step" aria-label="One level lower" disabled={n <= 1} onclick={() => set(n - 1)}>−</button>
		<div class="num"><small>Level</small><b>{n}</b></div>
		<button class="step" aria-label="One level higher" disabled={n >= 20} onclick={() => set(n + 1)}>+</button>
	</div>
	{#if n > 1}
		<div class="hp paper">
			<Entries entries={[`After level 1, each level adds Hit Points: a roll of the D${faces}, or the fixed ${faces / 2 + 1}. Your Constitution modifier is added on top.`]} />
			<div class="pick">
				<button class:on={!rolled} onclick={fixed}>Take {faces / 2 + 1} each level</button>
				<button class:on={rolled} onclick={roll}>{rolled ? "Roll again" : `Roll ${n - 1} ${n === 2 ? "die" : "dice"}`}</button>
			</div>
			{#if rolled}<p class="rolls">{#each hero.levels.slice(1) as l, i}<span title="Level {i + 2}">{l.hp}</span>{/each}</p>{/if}
		</div>
	{/if}
</div>
<Foot onact={() => { game.seal("level"); game.next(); }} />

<style>
	.mid { flex: 1; min-height: 0; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 30px; }
	.dial { display: flex; align-items: center; gap: 26px; }
	.num { width: 190px; height: 210px; display: grid; place-content: center; text-align: center; clip-path: polygon(50% 0, 100% 25%, 100% 75%, 50% 100%, 0 75%, 0 25%); background: linear-gradient(160deg, color-mix(in srgb, var(--deep), #fff 12%), var(--deep) 45%, var(--deep-dark)); color: var(--brass-light); }
	small { font: 500 18px/1 var(--caps); opacity: .85; }
	b { font: 700 92px/.95 var(--title); }
	.step { width: 54px; height: 54px; border-radius: 50%; font: 700 34px/1 var(--title); text-align: center; color: var(--brass-light); border: 1.5px solid var(--brass-dark); background: rgb(20 10 5 / .55); transition: background var(--quick); }
	.step:hover:not(:disabled) { background: rgb(90 60 20 / .6); }
	.step:disabled { opacity: .3; }
	.hp { width: min(560px, 100%); padding: 20px 28px; border-radius: 5px; box-shadow: var(--shadow), inset 0 0 50px rgb(120 84 34 / .3); }
	.pick { display: flex; gap: 26px; margin-top: 12px; }
	.pick button { font-style: italic; color: var(--ink-soft); border-bottom: 2px solid transparent; }
	.pick .on { color: var(--deep); font-weight: 700; border-color: var(--deep); }
	.rolls { display: flex; flex-wrap: wrap; gap: 7px; margin-top: 14px; }
	.rolls span { width: 32px; height: 32px; display: grid; place-content: center; font: 700 19px/1 var(--title); background: #f8efdb; border-radius: 6px; box-shadow: 0 2px 3px rgb(60 36 10 / .45), inset 0 -2px 2px rgb(150 118 70 / .4); }
</style>
