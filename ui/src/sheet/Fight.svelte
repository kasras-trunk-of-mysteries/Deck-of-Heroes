<script lang="ts">
	// What matters when swords are drawn: the big numbers, attacks, and things with a limited number of uses.
	import {keyed} from "../lib/keyed.ts";
	import {game} from "../lib/game.svelte.ts";
	import Rich from "../text/Rich.svelte";
	import Tap from "../text/Tap.svelte";
	import Attacks from "./Attacks.svelte";
	import Term from "../text/Term.svelte";
	const s = $derived(game.sheet!);
	const uses = $derived([...s.resources].sort((a, b) => Number(!/lass/.test(a.from.kind ?? "")) - Number(!/lass/.test(b.from.kind ?? ""))));
</script>

<div class="big">
	<div><b><Tap num={s.ac} title="Armor Class" /></b><span><Term word="Armor Class">Armor Class</Term></span></div>
	<div><b><Tap num={s.hp} title="Hit Point maximum" /></b><span><Term word="Hit Points">Hit Points</Term></span></div>
	<div><b><Tap num={s.initiative} title="Initiative" plus /></b><span><Term word="Initiative">Initiative</Term></span></div>
	<div><b><Tap num={s.speed} title="Speed" /></b><span><Term word="Speed">Speed</Term></span></div>
</div>
<p class="also">
	<span><Term word="Proficiency Bonus">Proficiency Bonus</Term> <Tap num={s.pb} title="Proficiency Bonus" plus />.</span>
	{#if s.hitDice.length}<span><Term word="Hit Dice">Hit Dice</Term> {s.hitDice.map(h => `${h.count}d${h.faces}`).join(", ")}.</span>{/if}
	<span><Term word="Passive Perception">Passive Perception</Term> <Tap num={s.passivePerception} title="Passive Perception" />.</span>
	{#each s.acOther as o}<span>Armor Class <Tap num={o.num} title="Armor Class, {o.label}" /> {o.label}.</span>{/each}
	{#each s.speeds as v}<span><Term word={v.name}>{v.name}</Term> <Tap num={v.num} title={v.name} /> feet.</span>{/each}
	{#each s.senses as v}<span><Term word={v.name}>{v.name}</Term> <Tap num={v.num} title={v.name} /> feet.</span>{/each}
	{#if s.resist.length}<span><Term word="Resistance">Resistance</Term> to {s.resist.map(r => `${r.type}${r.when ? ` ${r.when}` : ""}`).join(", ")}.</span>{/if}
	{#each [["immune", "Immune to"], ["condition", "Can't be affected by"], ["vulnerable", "Vulnerable to"]] as const as [k, words]}{@const l = s.defenses.filter(d => d.kind === k)}{#if l.length}<span>{words} <Rich text={l.map(d => `${d.type}${d.when ? ` ${d.when}` : ""}`).join(", ")} />.</span>{/if}{/each}
	{#each s.classNumbers.filter(c => !s.resources.some(r => r.name === c.label || `${r.name}s` === c.label)) as c}<span>{c.label} {c.value}.</span>{/each}
</p>
<Attacks full />
{#if s.resources.length}
	<h3>Limited uses</h3>
	<table><tbody>{#each keyed(uses, r => r.id) as {one: r, nth} (nth)}<tr><td>{#if r.from.kind && r.from.uid}<button class="link" onclick={() => game.read_(r.from.kind!, r.from.uid!)}>{r.name}</button>{:else}{r.name}{/if}</td><td class="pips">{#if r.max.value >= 99}unlimited{:else}<Tap num={r.max} title={r.name} text={r.roll && !r.max.value ? `roll ${r.roll}` : undefined} />{/if}{r.die ? ` × ${r.die}` : ""}<span class="boxes" aria-hidden="true">{r.max.value > 12 ? "" : "□".repeat(Math.max(0, r.max.value))}</span></td><td class="back"><Rich text={r.back} /></td></tr>{/each}</tbody></table>
{/if}

<style>
	.big { display: grid; grid-template-columns: repeat(4, 1fr); text-align: center; border-bottom: 1.5px solid var(--ink-soft); padding-bottom: 9px; }
	.big div { display: grid; }
	.big div + div { border-left: 1px solid rgb(var(--line) / .4); }
	.big b { font: 700 46px/1 var(--title); color: var(--deep); }
	.big span { font: 500 15px/1.1 var(--caps); color: var(--ink-soft); }
	.also { font-size: 15.5px; line-height: 1.4; margin: 9px 0; }
	.also > span { margin-right: .4em; }
	table { width: 100%; border-collapse: collapse; font-size: 16.5px; line-height: 1.25; }
	td { padding: 6px 8px 6px 0; vertical-align: baseline; border-bottom: 1px solid rgb(var(--line) / .28); }
	h3 { font: 700 21px/1.2 var(--title); color: var(--deep); margin-top: 16px; }
	.pips { white-space: nowrap; font-weight: 700; }
	.boxes { display: none; letter-spacing: 3px; margin-left: 10px; font-weight: 400; }
	.back { font-size: 14.5px; font-style: italic; color: var(--ink-soft); }
	@media print { .boxes { display: inline; } }
</style>
