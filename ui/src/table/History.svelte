<script lang="ts">
	// Earlier versions of a hero, laid out by day. Going back keeps the present version too, so nothing can be lost here.
	import {whole, type Character} from "../../../engine/index.ts";
	import {keyed} from "../lib/keyed.ts";
	import {bridge} from "../lib/bridge.ts";
	import {game} from "../lib/game.svelte.ts";
	import {apart, heroLine} from "../lib/look.ts";
	let {hero}: {hero: Character} = $props();
	const db = game.db!;
	const now = $derived(game.heroes.find(h => h.id === hero.id) ?? hero);
	/** Each version once: a file that came from elsewhere may be kept twice, only written differently. */
	const all = $derived(bridge.versions(hero.id).then(l => l.flatMap(j => { try { return [whole(JSON.parse(j))].filter(c => c !== null); } catch { return []; } }).sort((a, b) => b.updated.localeCompare(a.updated)).filter((v, i, l) => v.updated !== now.updated && v.updated !== l[i - 1]?.updated)));
	const day = (iso: string): string => {
		const d = new Date(iso), ago = Math.round((new Date().setHours(0, 0, 0, 0) - new Date(iso).setHours(0, 0, 0, 0)) / 864e5);
		return ago === 0 ? "Today" : ago === 1 ? "Yesterday" : d.toLocaleDateString("en-GB", {weekday: "long", day: "numeric", month: "long", ...(d.getFullYear() !== new Date().getFullYear() && {year: "numeric"})});
	};
	const time = (iso: string) => new Date(iso).toLocaleTimeString("en-GB", {hour: "2-digit", minute: "2-digit"});
</script>

<h2>Earlier versions of {now.name || "your hero"}</h2>
{#await all then list}
	{#if list.length}
		<p class="soft">Copies are made by themselves while you change things. Going back keeps your present version as well.</p>
		<div class="scroll list">
			{#each keyed([...Map.groupBy(list, v => day(v.updated))], ([name, versions]) => name) as {one: [name, versions], nth} (nth)}
				<h3>{name}</h3>
				{#each keyed(versions, v => v.updated) as {one: v, nth} (nth)}
					<div class="row"><b>{time(v.updated)}</b><span>{heroLine(db, v)}<small>{apart(v, now)}</small></span><button class="link" onclick={() => void game.goBackTo(v)}>Go back to this</button></div>
				{/each}
			{/each}
		</div>
	{:else}<p>There is no earlier version yet. Copies are made by themselves as soon as you change something.</p>{/if}
{:catch e}
	<p>The earlier versions couldn't be read: {e.message}</p>
{/await}

<style>
	h2 { font: 700 30px/1.05 var(--title); color: var(--deep); margin-bottom: 8px; overflow-wrap: anywhere; }
	h3 { font: 700 20px/1.2 var(--title); color: var(--deep); margin: 14px 0 2px; }
	.soft { font-style: italic; color: var(--ink-soft); line-height: 1.35; }
	.list { min-height: 0; margin-right: -20px; padding-right: 20px; }
	.row { display: grid; grid-template-columns: 52px 1fr auto; gap: 10px; align-items: baseline; padding: 6px 0 7px; border-bottom: 1px solid rgb(var(--line) / .28); }
	b { font: 700 18px/1 var(--title); }
	small { display: block; font-size: 14.5px; font-style: italic; color: var(--ink-soft); line-height: 1.25; }
	.link { font-style: italic; color: var(--ink-soft); white-space: nowrap; }
</style>
