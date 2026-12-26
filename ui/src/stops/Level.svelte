<script lang="ts">
	// How experienced the hero starts out, and how Hit Points above level 1 are found.
	import {game} from "../lib/game.svelte.ts";
	import {rollDie} from "../lib/dice.ts";
	import Entries from "../text/Entries.svelte";
	import Classes from "./Classes.svelte";
	import Foot from "./Foot.svelte";
	import Heading from "./Heading.svelte";
	const hero = $derived(game.hero!);
	const cls = $derived(game.db!.need("class", hero.levels[0].cls));
	/** A sidekick rolls the Hit Dice of the creature it is. */
	const faces = $derived((cls.hd?.faces ?? game.sheet!.hitDice[0]?.faces ?? 8) as number);
	const n = $derived(hero.levels.length);
	const rolled = $derived(hero.levels.some(l => l.hp));
	const set = (to: number) => game.change(c => {
		const last = c.levels.at(-1)!.cls;
		while (c.levels.length < to) c.levels.push(rolled ? {cls: last, hp: rollDie(die(last))} : {cls: last});
		c.levels.length = to;
	});
	const die = (uid: string) => (game.db!.need("class", uid).hd?.faces ?? faces) as number;
	const roll = () => game.change(c => { c.levels.forEach((l, i) => { if (i) l.hp = rollDie(die(l.cls)); }); });
	/** The classes in the order they were first taken, with how many levels each has. */
	const parts = $derived([...Map.groupBy(hero.levels, l => l.cls)].map(([uid, l]) => ({uid, name: game.db!.need("class", uid).name, n: l.length})));
	let adding = $state(false);
	/** Moves one level from the largest other class to this one, or adds a new class with one level. */
	const give = (uid: string) => game.change(c => {
		const count = new Map<string, number>(); for (const l of c.levels) count.set(l.cls, (count.get(l.cls) ?? 0) + 1);
		const from = [...count].filter(([u, k]) => u !== uid && (k > 1 || u !== c.levels[0].cls)).sort((a, b) => b[1] - a[1])[0]?.[0];
		if (!from) return;
		const at = c.levels.findLastIndex((l, i) => l.cls === from && i > 0);
		c.levels[at] = c.levels[at].hp ? {cls: uid, hp: rollDie(die(uid))} : {cls: uid};
	});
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
			{#if parts.length > 1}<p class="split">{#each parts as p, i}{i ? ", " : ""}<strong>{p.name} {p.n}</strong>{#if i}<button class="link" onclick={() => give(p.uid)} aria-label="One more level of {p.name}">one more</button>{/if}{/each}. <button class="link" onclick={() => give(parts[0].uid)}>One level back to {parts[0].name}</button></p>{/if}
			<Entries entries={[parts.length > 1 ? "After level 1, each level adds Hit Points: a roll of that class's die, or its fixed number. Your Constitution modifier is added on top." : `After level 1, each level adds Hit Points: a roll of the D${faces}, or the fixed ${faces / 2 + 1}. Your Constitution modifier is added on top.`]} />
			<div class="pick">
				<button class:on={!rolled} onclick={fixed}>{parts.length > 1 ? "Take the fixed number" : `Take ${faces / 2 + 1} each level`}</button>
				<button class:on={rolled} onclick={roll}>{rolled ? "Roll again" : `Roll ${n - 1} ${n === 2 ? "die" : "dice"}`}</button>
			</div>
			{#if rolled}<p class="rolls">{#each hero.levels.slice(1) as l, i}<span title="Level {i + 2}">{l.hp}</span>{/each}</p>{/if}
		</div>
	{/if}
	{#if n > 1 && !cls.isSidekick}<button class="words" onclick={() => (adding = true)}>{parts.length > 1 ? "Add another class" : "Split the levels between two classes"}</button>{/if}
</div>
{#if adding}<Classes onpick={uid => { adding = false; if (hero.levels.some(l => l.cls === uid) && uid === hero.levels[0].cls) return; give(uid); }} onclose={() => (adding = false)} />{/if}
<Foot onact={() => { game.seal("level"); game.next(); }} />

<style>
	.mid { flex: 1; min-height: 0; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 30px; }
	.dial { display: flex; align-items: center; gap: 26px; }
	.num { width: 190px; height: 210px; display: grid; place-content: center; text-align: center; clip-path: polygon(50% 0, 100% 25%, 100% 75%, 50% 100%, 0 75%, 0 25%); background: linear-gradient(160deg, color-mix(in srgb, var(--cls), #fff 12%), var(--cls) 45%, var(--cls-dark)); color: var(--gilt); }
	small { font: 500 18px/1 var(--caps); opacity: .85; }
	b { font: 700 92px/.95 var(--title); }
	.step { width: 54px; height: 54px; border-radius: 50%; font: 700 34px/1 var(--title); text-align: center; color: var(--brass-light); border: 1.5px solid var(--brass-dark); background: rgb(var(--well) / .55); transition: background var(--quick); }
	.step:hover:not(:disabled) { background: rgb(var(--lit) / .6); }
	.step:disabled { opacity: .3; }
	.hp { width: min(560px, 100%); padding: 20px 28px; border-radius: 5px; box-shadow: var(--shadow), inset 0 0 50px rgb(var(--edge) / .3); }
	.split { margin-bottom: 8px; font-size: 18px; }
	.split .link { margin-left: 7px; }
	.pick { display: flex; gap: 26px; margin-top: 12px; }
	.pick button { font-style: italic; color: var(--ink-soft); border-bottom: 2px solid transparent; }
	.pick .on { color: var(--deep); font-weight: 700; border-color: var(--deep); }
	.rolls { display: flex; flex-wrap: wrap; gap: 7px; margin-top: 14px; }
	.rolls span { width: 32px; height: 32px; display: grid; place-content: center; font: 700 19px/1 var(--title); color: #2b1d11; background: #f8efdb; border-radius: 6px; box-shadow: 0 2px 3px rgb(var(--fold) / .45), inset 0 -2px 2px rgb(150 118 70 / .4); }
</style>
