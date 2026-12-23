<script lang="ts">
	// Small papers laid over the table: a rule that was tapped, how a number adds up, and the table rules.
	import {fly} from "svelte/transition";
	import art from "../../../art/art.json";
	import {signed} from "../../../engine/index.ts";
	import {bridge} from "../lib/bridge.ts";
	import {game} from "../lib/game.svelte.ts";
	import Reading from "../text/Reading.svelte";
	const note = $derived(game.notes.at(-1));
	const go = $derived({y: 22, duration: game.still ? 0 : 200});
	let credits = $state(false);
	const close = () => { if (game.sum) game.sum = null; else if (game.notes.length) game.notes = []; else game.drawer = false; };
	const key = (e: KeyboardEvent) => { if (e.key === "Escape" && (game.sum || game.notes.length || game.drawer)) { e.stopPropagation(); close(); } };
	const books = $derived(game.db ? [...new Set((["class", "subclass", "species", "background", "feat", "spell", "item"] as const).flatMap(k => game.db!.all(k).map(e => e.source)))].map(s => game.db!.bookName(s)).sort() : []);
	let shelf = $state(false);
	const list = [...new Map(Object.values(art).map(a => [a.title, a])).values()];
</script>

<svelte:window onkeydowncapture={key} />

{#if game.drawer}
	<div class="over" role="presentation" onclick={e => { if (e.target === e.currentTarget) game.drawer = false; }}>
		<div class="sheet paper scroll" in:fly={go} role="dialog" aria-label="Table rules">
			<h2>Table rules</h2>
			<h3>Books on the shelf</h3>
			<p>{books.length} books, all by Wizards of the Coast. <button class="link" onclick={() => (shelf = !shelf)}>{shelf ? "Hide the list" : "Show the list"}</button></p>
			{#if shelf}<p class="soft">{books.join(", ")}.</p>{/if}
			{#if game.hero}<label class="tick"><input type="checkbox" checked={!!game.hero.table?.mixed} onchange={e => { const on = e.currentTarget.checked; game.change(c => { c.table = {...c.table, mixed: on}; }); }}> This hero may use everything: both editions, and older printings that a newer book replaced</label>{/if}
			<h3>Movement</h3>
			<label class="tick"><input type="checkbox" checked={!game.still} onchange={e => { game.still = !e.currentTarget.checked; game.settle(); }}> Cards slide, dice tumble, candles flicker</label>
			{#if bridge.inApp}<h3>Your heroes</h3><p>Each hero is one file in the folder beside the program. <button class="link" onclick={() => bridge.openFolder()}>Open the folder</button></p>{/if}
			<h3>Pictures</h3>
			<p>All paintings are more than ninety years old and in the public domain. <button class="link" onclick={() => (credits = !credits)}>{credits ? "Hide the list" : "Show the list"}</button></p>
			{#if credits}<ul>{#each list as a}<li>{a.title}{a.artist ? `, ${a.artist}` : ""}{a.year ? `, ${a.year}` : ""}</li>{/each}</ul>{/if}
			<button class="words shut" onclick={() => (game.drawer = false)}>Close</button>
		</div>
	</div>
{/if}

{#if note}
	<div class="over" role="presentation" onclick={e => { if (e.target === e.currentTarget) game.notes = []; }}>
		{#key note}<div class="sheet paper" in:fly={go} role="dialog" aria-label="Rule">
			<div class="scroll in"><Reading kind={note.kind} uid={note.uid} small mine /></div>
			<div class="ends">{#if game.notes.length > 1}<button class="words" onclick={() => (game.notes = game.notes.slice(0, -1))}>Back</button>{/if}<button class="words" onclick={() => (game.notes = [])}>Close</button></div>
		</div>{/key}
	</div>
{/if}

{#if game.sum}
	{@const s = game.sum}
	<div class="over" role="presentation" onclick={e => { if (e.target === e.currentTarget) game.sum = null; }}>
		<div class="sheet paper sum" in:fly={go} role="dialog" aria-label="How {s.title} adds up">
			<h2>{s.title}</h2>
			<table><tbody>
				{#each s.num.parts as p, i}
					{@const src = p.src}
					<tr><td>{p.label}{#if src?.kind && src.uid && game.db!.get(src.kind, src.uid)}<button class="link small" onclick={() => { game.sum = null; game.read_(src.kind!, src.uid!); }}>{src.label === p.label ? "read the rule" : src.label}</button>{:else if src && src.label !== p.label}<span class="small">{src.label}</span>{/if}</td><td class="n">{i || s.plus ? signed(p.value) : p.value}</td></tr>
				{/each}
			</tbody><tfoot><tr><td>Total</td><td class="n">{s.plus ? signed(s.num.value) : s.num.value}</td></tr></tfoot></table>
			<div class="ends"><button class="words" onclick={() => (game.sum = null)}>Close</button></div>
		</div>
	</div>
{/if}

{#if game.word}
	<div class="word" in:fly={{y: 14, duration: game.still ? 0 : 200}} role="status">{game.word.text}{#if game.word.undo}<button class="words" onclick={() => { game.word?.undo?.(); game.word = null; }}>Bring back</button>{/if}</div>
{/if}

<style>
	.over { position: fixed; inset: 0; z-index: 100; display: grid; grid-template: minmax(0, 1fr) / minmax(0, 1fr); place-items: center; background: rgb(8 4 2 / .58); padding: 30px; }
	.sheet { width: min(620px, 100%); max-height: 100%; padding: 30px 38px 20px; border-radius: 5px; display: flex; flex-direction: column; box-shadow: 0 30px 60px rgb(0 0 0 / .7), inset 0 0 60px rgb(120 84 34 / .3); }
	.in { min-height: 0; margin-right: -20px; padding-right: 20px; }
	.sum { width: min(460px, 100%); }
	h2 { font: 700 32px/1.05 var(--title); color: var(--deep); margin-bottom: 12px; }
	h3 { font: 700 20px/1.2 var(--title); color: var(--deep); margin: 16px 0 2px; }
	.soft { font-style: italic; color: var(--ink-soft); margin-top: 4px; }
	ul { padding-left: 1.1em; font-size: 14.5px; line-height: 1.3; }
	.tick { display: flex; gap: 9px; align-items: center; }
	input { accent-color: var(--deep); width: 17px; height: 17px; }
	table { border-collapse: collapse; width: 100%; font-size: 18px; }
	td { padding: 6px 0; border-bottom: 1px solid rgb(122 90 34 / .3); vertical-align: baseline; }
	.n { text-align: right; font: 700 21px/1.1 var(--title); white-space: nowrap; padding-left: 16px; }
	tfoot td { border: 0; font-weight: 700; padding-top: 10px; }
	tfoot .n { font-size: 28px; color: var(--deep); }
	.small { font-size: 14.5px; font-style: italic; color: var(--ink-soft); margin-left: 9px; }
	.ends { display: flex; justify-content: center; gap: 24px; padding-top: 12px; }
	.shut { align-self: center; margin-top: 14px; }
	.word { position: fixed; left: 50%; bottom: 26px; translate: -50% 0; z-index: 120; padding: 11px 24px 12px; border-radius: 5px; background: #1c100a; border: 1px solid var(--brass-dark); color: var(--chalk); box-shadow: var(--shadow); }
</style>
