<script lang="ts">
	// The parchment beside the table. It fills in with every choice, and shows only the essentials.
	import {fade} from "svelte/transition";
	import {ABILITIES, ABILITY_NAME, signed, type Sheet} from "../../../engine/index.ts";
	import {game} from "../lib/game.svelte.ts";
	import {kin} from "../lib/look.ts";
	import Tap from "../text/Tap.svelte";
	import Term from "../text/Term.svelte";
	const s = $derived(game.sheet!), hero = $derived(game.hero!);
	const who = $derived([kin(s), s.classes.map(c => `${c.name} ${c.level}`).join(", ")].filter(Boolean).join(" "));

	/** Everything the hero has, by name, so the newest arrivals can be pointed out. */
	const has = (x: Sheet): Map<string, string> => new Map([
		...x.features.map(f => [`f:${f.uid}:${f.parent ?? ""}`, f.name] as [string, string]),
		...x.skills.filter(k => k.trained).map(k => [`s:${k.name}`, `${k.name}${k.expert ? " (Expertise)" : ""}`] as [string, string]),
		...x.tools.map(t => [`t:${t.name}`, t.name] as [string, string]),
		...x.languages.map(l => [`l:${l.name}`, l.name] as [string, string]),
		...x.spells.map(p => [`p:${p.uid}`, p.ent.name] as [string, string]),
		...x.resist.map(r => [`r:${r.type}`, `Resistance to ${r.type}${r.when ? ` ${r.when}` : ""}`] as [string, string]),
		...x.defenses.map(d => [`d:${d.kind}${d.type}`, `${d.kind === "vulnerable" ? "Vulnerable to" : "Immune to"} ${d.type}`] as [string, string]),
		...x.masteries.map(m => [`m:${m}`, `${game.db!.need("item", m).name} mastery`] as [string, string]),
		...x.gear.map(g => [`g:${g.id}`, g.qty > 1 ? `${g.qty} × ${g.name}` : g.name] as [string, string]),
	]);
	let fresh = $state.raw<string[]>([]);
	let old: Map<string, string> | null = null;
	let whose = "";
	$effect(() => {
		const now = has(s);
		if (old && whose === hero.id) { const more = [...now].filter(([k]) => !old!.has(k)).map(([, v]) => v); if (more.length) fresh = more; else if (now.size < old.size) fresh = []; }
		old = now; whose = hero.id;
	});
</script>

<aside class="side paper">
	<h2 class:empty={!hero.name}>{hero.name || "A new hero"}</h2>
	<p class="who">{who || "Nobody yet"}{#if s.background}<br>{s.background.name}{/if}</p>
	<div class="six">
		{#each ABILITIES as a}<div><span>{ABILITY_NAME[a].slice(0, 3)}</span>{#if s.abilities[a].set}<b>{signed(s.abilities[a].mod)}</b><Tap num={s.abilities[a].score} title={ABILITY_NAME[a]} />{:else}<b class="none">–</b>{/if}</div>{/each}
	</div>
	<div class="four">
		<div><span><Term word="Armor Class">Armor Class</Term></span><b>{#if s.abilities.dex.set}<Tap num={s.ac} title="Armor Class" />{:else}<i>–</i>{/if}</b></div>
		<div><span><Term word="Hit Points">Hit Points</Term></span><b>{#if s.level && s.abilities.con.set}<Tap num={s.hp} title="Hit Points" />{:else}<i>–</i>{/if}</b></div>
		<div><span><Term word="Initiative">Initiative</Term></span><b>{#if s.abilities.dex.set}<Tap num={s.initiative} title="Initiative" plus />{:else}<i>–</i>{/if}</b></div>
		<div><span><Term word="Speed">Speed</Term></span><b>{#if s.species || s.sidekick}<Tap num={s.speed} title="Speed" />{:else}<i>–</i>{/if}</b></div>
	</div>
	{#key fresh}<div class="new" in:fade={{duration: game.still ? 0 : 350}}>
		{#if fresh.length}<h3>Just gained</h3><ul>{#each fresh.slice(0, 7) as f}<li>{f}</li>{/each}{#if fresh.length > 7}<li class="more">and {fresh.length - 7} more</li>{/if}</ul>{/if}
	</div>{/key}
	{#each s.warnings as w}<p class="warn">{w.text}</p>{/each}
	{#if s.classes.length || s.species || s.background}<button class="words whole" onclick={() => game.finish()}>See the whole sheet</button>{/if}
</aside>

<style>
	.side {
		align-self: center; width: 100%; max-height: 100%; min-height: min(560px, 100%); padding: 34px 28px 22px; display: flex; flex-direction: column; overflow: hidden;
		clip-path: polygon(1% 1%, 9% .2%, 18% .9%, 31% .1%, 44% .8%, 58% .2%, 71% 1%, 84% .3%, 98.6% .8%, 99.4% 8%, 98.5% 17%, 99.7% 29%, 98.8% 41%, 99.6% 54%, 98.6% 66%, 99.5% 78%, 98.7% 89%, 99.2% 99%, 88% 99.7%, 76% 98.9%, 63% 99.8%, 49% 99.1%, 36% 99.8%, 22% 99%, 10% 99.7%, .8% 99.1%, 1.3% 88%, .3% 76%, 1.4% 63%, .5% 50%, 1.3% 37%, .3% 24%, 1.2% 12%);
	}
	h2 { font: 700 30px/1.05 var(--title); color: var(--deep); overflow-wrap: anywhere; }
	.empty { color: var(--ink-faint); }
	.who { font-size: 17px; line-height: 1.28; margin-top: 4px; }
	.six { display: grid; grid-template-columns: repeat(3, 1fr); gap: 9px 6px; margin: 17px 0 15px; padding: 13px 0; border-block: 1px solid rgb(var(--line) / .5); text-align: center; }
	.six div { display: grid; justify-items: center; line-height: 1; font-size: 15px; color: var(--ink-soft); }
	span { font: 500 14px/1.1 var(--caps); color: var(--ink-soft); }
	b { font: 700 29px/1.05 var(--title); color: var(--ink); }
	.none, i { color: var(--ink-faint); font-style: normal; }
	.four { display: grid; grid-template-columns: 1fr 1fr; gap: 6px 22px; }
	.four div { display: flex; justify-content: space-between; align-items: baseline; }
	.four b { font-size: 25px; }
	.new { flex: 1; min-height: 0; margin-top: 16px; }
	h3 { font: 700 19px/1.2 var(--title); color: var(--deep); }
	ul { list-style: none; margin: 3px 0 0; padding: 0; font-size: 16px; line-height: 1.32; }
	.more { font-style: italic; color: var(--ink-soft); }
	.warn { font-size: 15px; line-height: 1.25; font-style: italic; color: var(--deep); margin-top: 8px; }
	.whole { align-self: center; margin-top: 10px; }
</style>
