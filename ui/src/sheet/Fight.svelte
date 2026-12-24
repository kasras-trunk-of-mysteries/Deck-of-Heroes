<script lang="ts">
	// What matters when swords are drawn: the big numbers, attacks, and things with a limited number of uses.
	import {damageText, signed, type Attack} from "../../../engine/index.ts";
	import {game} from "../lib/game.svelte.ts";
	import Tap from "../text/Tap.svelte";
	const s = $derived(game.sheet!);
	const reach = (a: Attack) => [a.kind !== "ranged" && a.reach && a.reach !== 5 ? `reach ${a.reach} ft.` : "", a.range ? `range ${a.range}` : ""].filter(Boolean).join(", ");
	const extra = (a: Attack) => [reach(a), ...a.properties, a.mastery?.known ? a.mastery.name : ""].filter(Boolean).join(", ");
	/** One line for ways to hit that deal the same damage. */
	const lines = (a: Attack) => {
		const all = [...Map.groupBy(a.damage, d => `${damageText(d)}|${d.type}|${d.when ?? ""}`).values()].map(l => ({...l[0], label: l.map((d, i) => (i ? d.label.toLowerCase() : d.label)).join(" or ")}));
		return all.length === 1 ? [{...all[0], label: ""}] : all;
	};
	const uses = $derived([...s.resources].sort((a, b) => Number(!/lass/.test(a.from.kind ?? "")) - Number(!/lass/.test(b.from.kind ?? ""))));
	/** Notes that hold for several attacks are printed once, below them all. */
	const notes = $derived([...new Map(s.attacks.flatMap(a => a.notes.map(n => [n.text, {text: n.text, from: n.from.label, on: s.attacks.filter(x => x.notes.some(y => y.text === n.text)).map(x => x.name)}] as const))).values()]);
</script>

<div class="big">
	<div><b><Tap num={s.ac} title="Armor Class" /></b><span>Armor Class</span></div>
	<div><b><Tap num={s.hp} title="Hit Point maximum" /></b><span>Hit Points</span></div>
	<div><b><Tap num={s.initiative} title="Initiative" plus /></b><span>Initiative</span></div>
	<div><b><Tap num={s.speed} title="Speed" /></b><span>Speed</span></div>
</div>
<p class="also">
	<span>Proficiency Bonus <Tap num={s.pb} title="Proficiency Bonus" plus />.</span>
	{#if s.hitDice.length}<span>Hit Dice {s.hitDice.map(h => `${h.count}d${h.faces}`).join(", ")}.</span>{/if}
	<span>Passive Perception <Tap num={s.passivePerception} title="Passive Perception" />.</span>
	{#each s.acOther as o}<span>Armor Class <Tap num={o.num} title="Armor Class, {o.label}" /> {o.label}.</span>{/each}
	{#each s.speeds as v}<span>{v.name} <Tap num={v.num} title={v.name} /> feet.</span>{/each}
	{#each s.senses as v}<span>{v.name} <Tap num={v.num} title={v.name} /> feet.</span>{/each}
	{#if s.resist.length}<span>Resistance to {s.resist.map(r => `${r.type}${r.when ? ` ${r.when}` : ""}`).join(", ")}.</span>{/if}
	{#each [["immune", "Immune to"], ["condition", "Can't be affected by"], ["vulnerable", "Vulnerable to"]] as const as [k, words]}{@const l = s.defenses.filter(d => d.kind === k)}{#if l.length}<span>{words} {l.map(d => `${d.type}${d.when ? ` ${d.when}` : ""}`).join(", ")}.</span>{/if}{/each}
	{#each s.classNumbers.filter(c => !s.resources.some(r => r.name === c.label || `${r.name}s` === c.label)) as c}<span>{c.label} {c.value}.</span>{/each}
</p>
<table>
	<thead><tr><th>Attack</th><th class="n">To hit</th><th>Damage</th></tr></thead>
	<tbody>
		{#each s.attacks as a (a.id)}
			<tr>
				<td>{#if a.uid}<button class="link" onclick={() => game.read_("item", a.uid!)}>{a.name}</button>{:else}{a.name}{/if}{#if extra(a)}<small>{extra(a)}</small>{/if}{#if !a.trained}<small>Not proficient</small>{/if}</td>
				<td class="n"><Tap num={a.hit} title="{a.name}: to hit" plus /></td>
				<td>{#each lines(a) as d}<span class="dmg">{#if d.bonus.parts.length}<Tap num={d.bonus} title="{a.name}: added damage" text={damageText(d)} />{:else}{damageText(d)}{/if} {d.type}{#if d.label || d.when}<em>{[d.label, d.when].filter(Boolean).join(", ")}</em>{/if}</span>{/each}</td>
			</tr>
		{/each}
	</tbody>
</table>
{#if s.attacksPerAction.value > 1 || s.critOn.value < 20}<p class="also">{#if s.attacksPerAction.value > 1}<Tap num={s.attacksPerAction} title="Attacks with one Attack action" /> attacks with each Attack action. {/if}{#if s.critOn.value < 20}Critical Hit on a roll of {s.critOn.value} to 20.{/if}</p>{/if}
{#each s.attacks.filter(a => a.mastery?.known).filter((a, i, l) => l.findIndex(x => x.mastery!.name === a.mastery!.name) === i) as a}
	<p class="note"><strong>{a.mastery!.name}{a.mastery!.num ? ` (${a.mastery!.num.label} ${a.mastery!.num.plus ? signed(a.mastery!.num.num.value) : a.mastery!.num.num.value})` : ""}.</strong> {a.mastery!.text}</p>
{/each}
{#each notes as n}<p class="note"><strong>{n.from}{n.on.length < s.attacks.length && n.on.join() !== n.from ? ` (${n.on.join(", ")})` : ""}.</strong> {n.text}</p>{/each}
{#if s.resources.length}
	<h3>Limited uses</h3>
	<table><tbody>{#each uses as r (r.id)}<tr><td>{#if r.from.kind && r.from.uid}<button class="link" onclick={() => game.read_(r.from.kind!, r.from.uid!)}>{r.name}</button>{:else}{r.name}{/if}</td><td class="pips">{#if r.max.value >= 99}unlimited{:else}<Tap num={r.max} title={r.name} />{/if}{r.die ? ` × ${r.die}` : ""}<span class="boxes" aria-hidden="true">{r.max.value > 12 ? "" : "□".repeat(r.max.value)}</span></td><td class="back">{r.back}</td></tr>{/each}</tbody></table>
{/if}

<style>
	.big { display: grid; grid-template-columns: repeat(4, 1fr); text-align: center; border-bottom: 1.5px solid var(--ink-soft); padding-bottom: 9px; }
	.big div { display: grid; }
	.big div + div { border-left: 1px solid rgb(122 90 34 / .4); }
	.big b { font: 700 46px/1 var(--title); color: var(--deep); }
	.big span { font: 500 15px/1.1 var(--caps); color: var(--ink-soft); }
	.also { font-size: 15.5px; line-height: 1.4; margin: 9px 0; }
	.also > span { margin-right: .4em; }
	table { width: 100%; border-collapse: collapse; font-size: 16.5px; line-height: 1.25; }
	th { font: 500 15px/1.1 var(--caps); color: var(--ink-soft); text-align: left; padding: 6px 8px 3px 0; border-bottom: 1px solid var(--ink-soft); }
	td { padding: 6px 8px 6px 0; vertical-align: baseline; border-bottom: 1px solid rgb(122 90 34 / .28); }
	.n { text-align: center; }
	td.n { font: 700 21px/1 var(--title); }
	small { display: block; font-size: 14px; font-style: italic; color: var(--ink-soft); line-height: 1.2; }
	.dmg { display: block; }
	em { margin-left: 7px; font-size: 14px; color: var(--ink-soft); }
	.note { font-size: 15px; line-height: 1.33; margin-top: 7px; }
	h3 { font: 700 21px/1.2 var(--title); color: var(--deep); margin-top: 16px; }
	.pips { white-space: nowrap; font-weight: 700; }
	.boxes { display: none; letter-spacing: 3px; margin-left: 10px; font-weight: 400; }
	.back { font-size: 14.5px; font-style: italic; color: var(--ink-soft); }
	@media print { .boxes { display: inline; } }
</style>
