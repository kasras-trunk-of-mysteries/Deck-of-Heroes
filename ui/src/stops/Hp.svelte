<script lang="ts">
	// A new level: Hit Points first.
	import {rollDie} from "../lib/dice.ts";
	import {game} from "../lib/game.svelte.ts";
	import Classes from "./Classes.svelte";
	import Foot from "./Foot.svelte";
	import Heading from "./Heading.svelte";
	const sheet = $derived(game.sheet!), hero = $derived(game.hero!);
	const last = $derived(hero.levels.at(-1)!);
	const faces = $derived((game.db!.need("class", last.cls).hd?.faces ?? sheet.hitDice[0]?.faces ?? 8) as number);
	const con = $derived(sheet.abilities.con.mod);
	let turn = $state(0);
	let other = $state(false);
	const name = $derived(game.db!.need("class", last.cls).name);
	const into = (uid: string) => { other = false; game.change(c => { c.levels[c.levels.length - 1] = {cls: uid}; }); };
	const roll = () => { turn++; game.change(c => { c.levels.at(-1)!.hp = rollDie(faces); }); };
	const fixed = () => game.change(c => { delete c.levels.at(-1)!.hp; });
	const base = $derived(last.hp ?? faces / 2 + 1);
	const gain = $derived(Math.max(1, base + con));
</script>

<Heading title="Level {sheet.level}: {name}" ask="You grow tougher. Take the fixed {faces / 2 + 1}, or roll a D{faces} and live with it." />
<div class="mid">
	{#key turn}<div class="gem" class:thrown={turn > 0}><small>{last.hp ? "Rolled" : "Fixed"}</small><b>{base}</b></div>{/key}
	<p>{base} {con < 0 ? "−" : "+"} {Math.abs(con)} from Constitution{base + con < 1 ? ", and never less than 1" : ""}: <strong>{gain} Hit {gain === 1 ? "Point" : "Points"}</strong></p>
	<div class="ways"><button class:on={!last.hp} onclick={fixed}>Take the fixed {faces / 2 + 1}</button><button class:on={!!last.hp} onclick={roll}>{last.hp ? "Roll again" : `Roll the D${faces}`}</button></div>
	{#if !sheet.sidekick}<button class="words" onclick={() => (other = true)}>Take this level in another class</button>{/if}
</div>
{#if other}<Classes onpick={into} onclose={() => (other = false)} />{/if}
<Foot onact={() => { game.seal(`hp${sheet.level}`); game.next(); }} />

<style>
	.mid { flex: 1; min-height: 0; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 24px; }
	.gem { width: 190px; height: 210px; display: grid; place-content: center; text-align: center; clip-path: polygon(50% 0, 100% 25%, 100% 75%, 50% 100%, 0 75%, 0 25%); background: linear-gradient(160deg, color-mix(in srgb, var(--deep), #fff 12%), var(--deep) 45%, var(--deep-dark)); color: var(--brass-light); }
	.thrown { animation: land .42s cubic-bezier(.2, .7, .3, 1); }
	@keyframes land { from { transform: translateY(-90px) rotate(-200deg) scale(.7); opacity: 0; } }
	small { font: 500 18px/1 var(--caps); }
	b { font: 700 92px/.95 var(--title); }
	p { font-size: 20px; }
	strong { color: var(--brass-light); }
	.ways { display: flex; gap: 34px; }
	.ways button { font: 500 18px/1.2 var(--caps); color: var(--chalk-soft); padding: 3px 2px 5px; border-bottom: 2px solid transparent; }
	.ways button:hover { color: var(--brass-light); }
	.ways .on { color: var(--brass-light); border-color: var(--brass); }
</style>
