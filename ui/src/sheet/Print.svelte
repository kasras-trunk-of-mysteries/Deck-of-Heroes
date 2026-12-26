<script lang="ts">
	// The same hero on paper: one page of numbers, then a turn at a glance, every rule in full, and a card for each spell. Two columns, so that a phone can show one at a time.
	import {coins, freeWords, plain, signed, whence, type Feature} from "../../../engine/index.ts";
	import {keyed} from "../lib/keyed.ts";
	import {facts, faithOf, spellDuration, spellLine, spellParts, spellRange, spellsOnce, spellTime} from "../lib/facts.ts";
	import {game} from "../lib/game.svelte.ts";
	import {portrait} from "../lib/portrait.ts";
	import Entries from "../text/Entries.svelte";
	import Rich from "../text/Rich.svelte";
	import Fight from "./Fight.svelte";
	import Statblock from "../text/Statblock.svelte";
	import Stats from "./Stats.svelte";
	import Turn from "./Turn.svelte";
	let {who, features}: {who: string; features: Feature[]} = $props();
	const s = $derived(game.sheet!), hero = $derived(game.hero!);
	const made = $derived(s.gear.filter(g => g.made && g.ent));
	const names = (l: {name: string}[]) => l.map(x => x.name).join(", ");
</script>

<div class="print" data-place="tavern">
	<div class="first">
		<header><img src={portrait(hero)} alt=""><div><h1>{hero.name || "Unnamed hero"}</h1><p>{who}</p><p>{[s.background?.name, hero.details.alignment, faithOf(game.db!, hero) && `follows ${faithOf(game.db!, hero)}`, s.size].filter(Boolean).join(", ")}</p></div></header>
		<div class="two"><div><Stats /></div><div><Fight />
			<p class="line"><strong>Armor training.</strong> {names(s.armor) || "None"}</p>
			<p class="line"><strong>Weapons.</strong> {names(s.weapons)}</p>
			{#if s.tools.length}<p class="line"><strong>Tools.</strong> {names(s.tools)}</p>{/if}
			<p class="line"><strong>Languages.</strong> {names(s.languages)}</p>
			<p class="line"><strong>Gear.</strong> {s.gear.map(g => `${g.qty > 1 ? `${g.qty} × ` : ""}${g.name}`).join(", ")}. {coins(s.coins)}.</p>
			{#if s.groups.length}<p class="line"><strong>Belongs to.</strong> {s.groups.map(g => `${g.name}${g.score ? ` (${g.word} ${g.score.value})` : ""}`).join(", ")}</p>{/if}
			{#if s.bastion}<p class="line"><strong>{s.bastion.name || "Bastion"}.</strong> {s.bastion.rooms.map(r => `${r.name}${r.set.length ? ` (${r.set.join(", ")})` : ""}`).join(", ")}</p>{/if}
			{#each s.casters as c}<p class="line"><strong>{c.name} spells.</strong> Save DC {c.dc.value}, attack {signed(c.attack.value)}{c.attack.die ? ` + ${c.attack.die}` : ""}. {#if s.points && !c.pact}{s.points.max.value} spell points: {s.points.cost.slice(0, s.points.top).map((n, i) => `${n} for level ${i + 1}`).join(", ")}.{:else if s.slotNums.some(x => x.pact === !!c.pact)}Slots: {s.slotNums.filter(x => x.pact === !!c.pact).map(x => `level ${x.level} ${"□".repeat(x.num.value)}`).join("  ")}{/if}</p>{/each}
			{#if s.extra.length}<p class="line">{#each s.extra as x}<strong>{x.name}</strong> {x.score.value} ({signed(x.mod)}) {/each}</p>{/if}
			{#each s.casting as c}<p class="line"><strong>{c.from.join(", ")}.</strong> Spell save DC {c.dc.value}, attack {signed(c.attack.value)}.</p>{/each}
		</div></div>
	</div>
	<div class="rules turn"><h2>My turn</h2><Turn all /></div>
	<div class="rules">
		<h2>Features</h2>
		{#each keyed(features, f => f.uid + (f.parent ?? "")) as {one: f, nth} (nth)}<article class="entry"><h3>{f.name} <small>{f.from}</small></h3>{#if f.numbers.length}<p class="nums">{f.numbers.map(n => `${n.label} ${n.plus && n.num.value >= 0 ? "+" : ""}${n.num.value}${n.unit ?? ""}`).join(", ")}</p>{/if}<Entries entries={f.entries} depth={2} mine refs="skip" /></article>{/each}
	</div>
	{#if made.length}<div class="rules">
		<h2>Gear from your DM</h2>
		{#each keyed(made, g => g.id) as {one: g, nth} (nth)}<article class="entry"><h3>{g.name} <small>{g.name === g.ent!.name ? "" : g.ent!.name}</small></h3><p class="nums">{#each facts(game.db!, g.ent!).filter(f => f[0]) as [k, v], i}{i ? "; " : ""}{k} <Rich text={v} />{/each}</p><Entries entries={g.ent!.entries ?? []} depth={2} mine /></article>{/each}
	</div>{/if}
	{#if s.spells.length}
		<div class="rules cards"><h2>Spells</h2>{#each keyed(spellsOnce(s).toSorted((a, b) => a.ent.level - b.ent.level || a.ent.name.localeCompare(b.ent.name)), p => p.uid + p.from.label) as {one: p, nth} (nth)}
			<article class="entry"><h3>{p.ent.name}</h3><p class="kind">{[spellLine(p.ent), p.how === "book" ? "In your spellbook, not prepared" : "", ...freeWords(p), p.dc ? `Save DC ${p.dc}` : "", whence(p)].filter(Boolean).join(". ")}</p>
				<p class="meta"><b>Casting time</b> {spellTime(p.ent)}<br><b>Range</b> {spellRange(p.ent)}<br><b>Components</b> {spellParts(p.ent)}<br><b>Duration</b> {spellDuration(p.ent)}</p>
				<Entries entries={p.ent.entries} depth={2} mine />{#if p.ent.entriesHigherLevel}<Entries entries={p.ent.entriesHigherLevel} depth={2} mine />{/if}</article>
		{/each}</div>
	{/if}
	{#if s.companions.some(c => c.forms.length && c.group !== "self")}<div class="rules">
		<h2>Companions</h2>
		{#each s.companions.filter(c => c.group !== "self") as c}{#each c.forms.slice(0, 12) as uid}<article class="entry"><h3>{game.db!.need("creature", uid).name} <small>{c.title}</small></h3><Statblock {uid} comp={c} mine /></article>{/each}{/each}
	</div>{/if}
	{#if hero.details.looks || hero.details.story || hero.details.trinket}<div class="rules">
		<h2>Story</h2>
		{#each [["Looks", hero.details.looks], ["Story", hero.details.story], ["Trinket", hero.details.trinket && plain(hero.details.trinket)]] as [k, v]}{#if v}<p class="line"><strong>{k}.</strong> {v}</p>{/if}{/each}
	</div>{/if}
</div>

<style>
	.print { display: none; }
	@media print {
		.print { display: block; color: #1f150c; --ink: #1f150c; --ink-soft: #57432b; --paper: #fff; font-size: 13px; }
		.first { zoom: .8; break-after: page; }
		header { display: flex; gap: 18px; align-items: center; border-bottom: 2px solid var(--ink); padding-bottom: 12px; margin-bottom: 14px; }
		header img { width: 92px; height: 104px; object-fit: cover; border-radius: 6px; }
		h1 { font: 700 44px/1 var(--title); color: var(--deep); }
		header p { font-size: 18px; line-height: 1.3; }
		.two { display: grid; grid-template-columns: 1fr 1.12fr; gap: 28px; }
		.line { font-size: 15px; line-height: 1.35; margin-top: 7px; }
		.rules { columns: 2; column-gap: 24px; margin-top: 18px; }
		.turn { zoom: .86; margin-top: 0; }
		h2 { font: 700 28px/1.1 var(--title); color: var(--deep); column-span: all; margin-bottom: 8px; break-after: avoid; }
		.entry { font-size: 13.5px; line-height: 1.38; }
		.rules .entry { margin-bottom: 11px; }
		.entry h3 { font-size: 17px; margin: 0; break-after: avoid; }
		small { font: italic 12px/1 var(--text); color: var(--ink-soft); }
		.nums { font-weight: 700; break-after: avoid; }
		.cards { column-gap: 14px; }
		.cards .entry { border: 1.2px solid var(--brass-dark); border-radius: 8px; padding: 10px 12px; margin-bottom: 12px; break-inside: avoid; }
		.kind { font-style: italic; color: var(--ink-soft); }
		.meta { border-block: 1px solid rgb(122 90 34 / .5); padding: 4px 0; margin: 5px 0; line-height: 1.3; }
	}
	@page { margin: 13mm; }
</style>
