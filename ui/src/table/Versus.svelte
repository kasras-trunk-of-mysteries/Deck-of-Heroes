<script lang="ts">
	// Two cards side by side. Facts that differ carry a mark, and what is the same in both steps back.
	import {keyed} from "../lib/keyed.ts";
	import {ahead, classOf, names, subclassLevel} from "../lib/ahead.ts";
	import {sideFacts} from "../lib/facts.ts";
	import {game, type Side} from "../lib/game.svelte.ts";
	import {about} from "../lib/look.ts";
	import {search} from "../lib/search.ts";
	import Reading from "../text/Reading.svelte";
	import Rich from "../text/Rich.svelte";
	const db = game.db!;
	const v = $derived(game.versus!);
	const a = $derived(v.list.find(x => x.uid === v.a)!), b = $derived(v.list.find(x => x.uid === v.b));
	let find = $state("");
	let field = $state<HTMLInputElement>();
	const others = $derived(v.list.filter(x => x.uid !== v.a));
	const found = $derived(search(find, others, x => x.title, x => about(db, x.kind, x.uid)));
	const shown = $derived(find ? [...found.hits, ...found.also].slice(0, 60) : others);
	const pick = (uid: string | null) => { game.versus = {...v, b: uid}; find = ""; };
	/** Classes and subclasses are compared level by level, everything else by its text. */
	const steps = $derived(a.kind === "class" || a.kind === "subclass");
	const factsOf = (s: Side): Map<string, string> => {
		const e = db.need(s.kind, s.uid), out = new Map<string, string>();
		if (s.kind === "class" && subclassLevel(e)) out.set("Subclass", `At level ${subclassLevel(e)}`);
		for (const [k, t] of sideFacts(db, e)) out.set(k, out.has(k) ? `${out.get(k)}; ${t}` : t);
		if (steps) for (const l of s.kind === "class" ? ahead(db, e) : ahead(db, classOf(db, e), e).map(x => ({...x, gains: x.gains.filter(g => g.sub)}))) if (l.gains.length) out.set(`Level ${l.level}`, names(l));
		return out;
	};
	const rows = $derived.by(() => {
		if (!b) return [];
		const x = factsOf(a), y = factsOf(b);
		const at = (k: string) => (/^Level /.test(k) ? 100 + Number(k.slice(6)) : k === "Book" ? 99 : 0);
		return [...new Set([...x.keys(), ...y.keys()])].map((k, i) => ({k, i, x: x.get(k), y: y.get(k)})).sort((m, n) => at(m.k) - at(n.k) || m.i - n.i);
	});
	const go = (s: Side) => { const to = v.go; game.versus = null; to?.(s.uid); };
	$effect(() => { if (!b) field?.focus(); });
</script>

{#snippet head(s: Side)}
	<div class="head"><h2>{s.title}</h2>{#if s.note}<p>{s.note}</p>{/if}
		<div class="acts">{#if v.go}<button class="link" onclick={() => go(s)}>Go to this one</button>{/if}<button class="link" onclick={() => (game.versus = {...v, a: s === a ? b!.uid : a.uid, b: null})}>Compare with another</button></div></div>
{/snippet}

{#if b}
	<div class="scroll all">
		<div class="two top">{@render head(a)}{@render head(b)}</div>
		<table><tbody>
			{#each keyed(rows, r => r.k) as {one: r, nth} (nth)}
				<tr class:same={r.x === r.y}><th scope="row">{#if r.x !== r.y}<i title="Different"></i>{/if}{r.k}</th><td>{#if r.x}<Rich text={r.x} />{:else}–{/if}</td><td>{#if r.y}<Rich text={r.y} />{:else}–{/if}</td></tr>
			{/each}
		</tbody></table>
		{#if steps}
			<p class="soft">A line with a mark is different. <button class="link" onclick={() => game.read_(a.kind, a.uid)}>Read all about {a.title}</button> or <button class="link" onclick={() => game.read_(b.kind, b.uid)}>{b.title}</button>.</p>
		{:else}
			<p class="soft">A line with a mark is different. Below is what each of them says.</p>
			<div class="two texts"><Reading kind={a.kind} uid={a.uid} small bare /><Reading kind={b.kind} uid={b.uid} small bare /></div>
		{/if}
	</div>
{:else}
	<h2>Compare {a.title} with</h2>
	<input class="find" bind:this={field} type="text" placeholder="Search {others.length} others" aria-label="Search for the other one" bind:value={find} onkeydown={e => { if (e.key === "Enter" && find && shown[0]) { e.preventDefault(); e.stopPropagation(); pick(shown[0].uid); } }}>
	<div class="scroll all">
		{#if find && found.guess}<p class="soft">Nothing is called that. These come closest:</p>{/if}
		<div class="cols">{#each keyed(shown, o => o.uid) as {one: o, nth} (nth)}<button onclick={() => pick(o.uid)}>{o.title}{#if o.note}<small>{o.note}</small>{/if}</button>{/each}</div>
	</div>
{/if}

<style>
	h2 { font: 700 28px/1.05 var(--title); color: var(--deep); overflow-wrap: anywhere; }
	.all { min-height: 0; margin-right: -20px; padding-right: 20px; }
	.two { display: grid; grid-template-columns: 1fr 1fr; gap: 0 34px; }
	.top { padding-left: 148px; column-gap: 0; }
	.head { padding-right: 34px; }
	.head p { font-style: italic; font-size: 14.5px; color: var(--ink-soft); }
	.acts { display: flex; flex-wrap: wrap; gap: 0 16px; font-size: 15px; font-style: italic; color: var(--ink-soft); margin: 3px 0 9px; }
	table { width: 100%; border-collapse: collapse; table-layout: fixed; font-size: 16px; line-height: 1.33; border-top: 1px solid rgb(var(--line) / .5); }
	th { position: relative; width: 148px; padding: 5px 12px 6px 18px; text-align: left; font-weight: 700; vertical-align: top; }
	th i { position: absolute; left: 2px; top: 12px; width: 8px; height: 8px; rotate: 45deg; background: var(--deep); }
	td { padding: 5px 34px 6px 0; vertical-align: top; overflow-wrap: anywhere; }
	td:last-child { padding-right: 0; }
	tr + tr { border-top: 1px solid rgb(var(--line) / .24); }
	.same { color: var(--ink-soft); }
	.same th { font-weight: 500; }
	.soft { font-style: italic; color: var(--ink-soft); margin: 12px 0 10px; }
	.texts { border-top: 1px solid rgb(var(--line) / .5); padding-top: 12px; }
	.texts > :global(*) { min-width: 0; }
	.find { width: 100%; margin: 12px 0 10px; padding: 5px 4px; background: none; border: 0; border-bottom: 1.5px solid var(--ink-soft); font-style: italic; color: var(--ink); }
	.find::placeholder { color: var(--ink-faint); }
	.find:focus { outline: none; border-color: var(--deep); }
	.cols { columns: 3 200px; column-gap: 26px; }
	.cols button { display: block; width: 100%; padding: 3px 6px 4px; border-radius: 4px; text-align: left; font-size: 16.5px; line-height: 1.25; color: var(--ink); break-inside: avoid; }
	.cols button:hover, .cols button:focus-visible { background: rgb(var(--line) / .16); }
	.cols small { display: block; font-size: 12.5px; font-style: italic; color: var(--ink-soft); }
</style>
