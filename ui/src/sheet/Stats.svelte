<script lang="ts">
	// The six abilities, each with its saving throw and skills beneath, and every condition that bends those rolls.
	import {ABILITY_NAME, cap, type Ability, type Src} from "../../../engine/index.ts";
	import {keyed} from "../lib/keyed.ts";
	import {game} from "../lib/game.svelte.ts";
	import Rich from "../text/Rich.svelte";
	import Tap from "../text/Tap.svelte";
	import Term from "../text/Term.svelte";
	/** `only`: just the conditions, for the pages behind the official sheet, which has the numbers itself. */
	let {only = false}: {only?: boolean} = $props();
	const s = $derived(game.sheet!);
	/** These two columns come out equally tall: twelve rows each. */
	const COLUMNS: Ability[][] = [["str", "dex", "int"], ["con", "wis", "cha"]];
	const mark = (t: Src | null, x?: Src | null) => (x ? "expert" : t ? "trained" : "");
	const about = (on: string): string => (on.startsWith("skill:") ? cap(on.slice(6)) : on.startsWith("save:") ? `${ABILITY_NAME[on.slice(5) as Ability]} saves` : ({saves: "Saving throws", checks: "Ability checks", spells: "Spells", speed: "Speed", attack: "Attacks", mastery: "At will while prepared", death: "Death Saving Throws", initiative: "Initiative", ac: "Armor Class"} as Record<string, string>)[on] ?? cap(on));
	/** The same words for several rolls are written once. */
	const notes = $derived([...Map.groupBy(s.notes, n => `${n.text}|${n.from.label}`).values()].map(l => ({on: l.map(n => about(n.on)).join(", "), text: l[0].text, from: l[0].from.label})));
</script>

{#if !only}<div class="stats">
	{#each COLUMNS as list}<div>
		{#each list as a}
			{@const v = s.abilities[a]}
			{@const save = s.saves.find(x => x.ability === a)!}
			<section>
				<div class="head"><b>{#if v.set}<Tap num={{value: v.mod, parts: [{label: `${ABILITY_NAME[a]} ${v.score.value}`, value: v.mod}]}} title="{ABILITY_NAME[a]} modifier" plus />{:else}–{/if}</b><div><h3>{ABILITY_NAME[a]}</h3>{#if v.set}<Tap num={v.score} title={ABILITY_NAME[a]} />{/if}</div></div>
				<p class={mark(save.trained)}><i></i><span><Term word="Saving throw">Saving throw</Term>{#if save.notes.length}<em>*</em>{/if}</span><Tap num={save.num} title="{ABILITY_NAME[a]} saving throw" plus /></p>
				{#each s.skills.filter(k => k.ability === a) as k}
					<p class={mark(k.trained, k.expert)}><i></i><span><Term word={k.name}>{k.name}</Term>{#if k.notes.length}<em>*</em>{/if}</span><Tap num={k.num} title={k.name} plus /></p>
				{/each}
			</section>
		{/each}
	</div>{/each}
	{#each keyed(s.extra, x => x.id) as {one: x, nth} (nth)}<section><div class="head"><b>{#if x.set}<Tap num={{value: x.mod, parts: [{label: `${x.name} ${x.score.value}`, value: x.mod}]}} title="{x.name} modifier" plus />{:else}–{/if}</b><div><h3>{x.name}</h3>{#if x.set}<Tap num={x.score} title={x.name} />{:else}<button class="link" onclick={() => game.edit("abilities")}>not set yet</button>{/if}</div></div></section>{/each}
</div>{/if}
{#if notes.length}<ul>{#each notes as n}<li><strong>{n.on}.</strong> <Rich text={n.text} />{n.text.includes(n.from) ? "" : ` (${n.from})`}.</li>{/each}</ul>{/if}

<style>
	.stats { display: grid; grid-template-columns: 1fr 1fr; gap: 0 26px; }
	section { padding-bottom: 9px; }
	.head { display: flex; align-items: center; gap: 10px; border-bottom: 1px solid rgb(var(--line) / .5); margin-bottom: 3px; }
	.head div { line-height: 1.05; font-size: 15px; color: var(--ink-soft); }
	b { font: 700 34px/1.1 var(--title); color: var(--deep); min-width: 45px; }
	h3 { font: 700 18px/1.1 var(--title); color: var(--ink); }
	p { display: grid; grid-template-columns: 11px 1fr auto; align-items: center; gap: 7px; font-size: 15.5px; line-height: 1.33; }
	p i { width: 9px; height: 9px; border-radius: 50%; border: 1.2px solid var(--ink-faint); }
	.trained i, .expert i { background: var(--deep); border-color: var(--deep); }
	.expert i { box-shadow: 0 0 0 1.5px var(--paper), 0 0 0 2.7px var(--deep); }
	.trained, .expert { font-weight: 700; }
	em { color: var(--deep); font-style: normal; }
	ul { list-style: none; margin: 4px 0 0; padding: 7px 0 0; border-top: 1px solid rgb(var(--line) / .5); font-size: 14.5px; line-height: 1.32; }
</style>
