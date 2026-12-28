<script lang="ts">
	// The hero's attacks with everything added in. `full` also explains masteries and conditions.
	import {damageText, signed, type Attack} from "../../../engine/index.ts";
	import {keyed} from "../lib/keyed.ts";
	import {game} from "../lib/game.svelte.ts";
	import Die from "../dice/Die.svelte";
	import {hand} from "../dice/hand.svelte.ts";
	import Rich from "../text/Rich.svelte";
	import Tap from "../text/Tap.svelte";
	import Term from "../text/Term.svelte";
	let {full = false}: {full?: boolean} = $props();
	const s = $derived(game.sheet!);
	const reach = (a: Attack) => [a.kind !== "ranged" && a.reach && a.reach !== 5 ? `reach ${a.reach} ft.` : "", a.range ? `range ${a.range}` : ""].filter(Boolean).join(", ");
	const extra = (a: Attack) => [reach(a), ...a.properties, a.mastery?.known ? a.mastery.name : ""].filter(Boolean).join(", ");
	/** One line for ways to hit that deal the same damage. */
	const lines = (a: Attack) => {
		const all = [...Map.groupBy(a.damage, d => `${damageText(d)}|${d.type}|${d.when ?? ""}`).values()].map(l => ({...l[0], label: l.map((d, i) => (i ? d.label.toLowerCase() : d.label)).join(" or ")}));
		return all.length === 1 ? [{...all[0], label: ""}] : all;
	};
	/** Notes that hold for several attacks are printed once, below them all. */
	const notes = $derived([...new Map(s.attacks.flatMap(a => a.notes.map(n => [n.text, {text: n.text, from: n.from.label, on: s.attacks.filter(x => x.notes.some(y => y.text === n.text)).map(x => x.name)}] as const))).values()]);
</script>

<table>
	<thead><tr><th>Attack</th><th class="noprint"></th><th class="n">To hit</th><th>Damage</th></tr></thead>
	<tbody>
		{#each keyed(s.attacks, a => a.id) as {one: a, nth} (nth)}
			<tr>
				<td>{#if a.uid}<button class={["link", a.uid.includes("#") && "dmade"]} title={a.uid.includes("#") ? "Changed by your DM" : undefined} onclick={() => game.read_("item", a.uid!)}>{a.name}</button>{:else}{a.name}{/if}{#if extra(a)}<small>{extra(a)}</small>{/if}{#if !a.trained}<small>Not proficient</small>{/if}</td>
				<td class="throw noprint"><button aria-label="Roll {a.name}" title="Roll it" onclick={() => { hand.aim(a, s); game.rolling = true; }}><Die die="d20" size={26} text="20" /></button></td>
				<td class="n"><Tap num={a.hit} title="{a.name}: to hit" plus /></td>
				<td>{#each lines(a) as d}<span class="dmg">{#if d.bonus.parts.length}<Tap num={d.bonus} title="{a.name}: added damage" text={damageText(d)} />{:else}{damageText(d)}{/if} {d.type}{d.more ? ` + ${d.more}` : ""}{#if d.label || d.when}<em>{[d.label, d.when].filter(Boolean).join(", ")}</em>{/if}</span>{/each}{#each a.extras as x}<span class="dmg more">{x.instead ? "or" : "+"} {x.dice} {x.type}<em>{x.when}</em></span>{/each}</td>
			</tr>
		{/each}
	</tbody>
</table>
{#if s.attacksPerAction.value > 1 || s.critOn.value < 20}<p class="also">{#if s.attacksPerAction.value > 1}<Tap num={s.attacksPerAction} title="Attacks with one Attack action" /> attacks with each Attack action. {/if}{#if s.critOn.value < 20}<Term word="Critical Hit">Critical Hit</Term> on a roll of {s.critOn.value} to 20.{/if}</p>{/if}
{#if full}{#each s.attacks.filter(a => a.mastery?.known).filter((a, i, l) => l.findIndex(x => x.mastery!.name === a.mastery!.name) === i) as a}
	<p class="note"><strong>{a.mastery!.name}{a.mastery!.num ? ` (${a.mastery!.num.label} ${a.mastery!.num.plus ? signed(a.mastery!.num.num.value) : a.mastery!.num.num.value})` : ""}.</strong> <Rich text={a.mastery!.text} /></p>
{/each}
{#each notes as n}<p class="note"><strong>{n.from}{n.on.length < s.attacks.length && n.on.join() !== n.from ? ` (${n.on.join(", ")})` : ""}.</strong> <Rich text={n.text} /></p>{/each}{/if}

<style>
	.also { font-size: 15.5px; line-height: 1.4; margin: 9px 0; }
	.also > span { margin-right: .4em; }
	table { width: 100%; border-collapse: collapse; font-size: 16.5px; line-height: 1.25; }
	th { font: 500 15px/1.1 var(--caps); color: var(--ink-soft); text-align: left; padding: 6px 8px 3px 0; border-bottom: 1px solid var(--ink-soft); }
	td { padding: 6px 8px 6px 0; vertical-align: baseline; border-bottom: 1px solid rgb(var(--line) / .28); }
	.n { text-align: center; }
	th.n { white-space: nowrap; }
	td.n { font: 700 21px/1 var(--title); }
	/* The faces are tinted with the class colour, so the number needs the ink of the paper to be read on them everywhere */
	.throw :global(text) { fill: var(--ink); }
	.throw { width: 34px; padding: 0 2px 0 0; vertical-align: middle; } .throw button { display: grid; place-items: center; width: 32px; height: 32px; color: var(--deep); transition: transform .12s; } .throw button:hover { transform: rotate(-12deg) scale(1.12); }
	small { display: block; font-size: 14px; font-style: italic; color: var(--ink-soft); line-height: 1.2; }
	.dmg { display: block; }
	.more { font-size: 15px; color: var(--ink-soft); }
	.more em { margin-left: 5px; }
	em { margin-left: 7px; font-size: 14px; color: var(--ink-soft); }
	.note { font-size: 15px; line-height: 1.33; margin-top: 7px; }
</style>
