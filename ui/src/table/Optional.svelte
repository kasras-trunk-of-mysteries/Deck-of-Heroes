<script lang="ts">
	// Optional rules of the books, each with its own text. None is on until the table says so.
	import {extrasOf, playsWith, rulesToRead, TABLE_RULES, type TableRule} from "../../../engine/index.ts";
	import {keyed} from "../lib/keyed.ts";
	import {game} from "../lib/game.svelte.ts";
	const db = game.db!, hero = $derived(game.hero!), read = rulesToRead(db);
	const on = $derived((hero.table?.rules ?? []).length);
	let open = $state(false);
	const flip = (id: string, group?: string) => game.change(c => {
		const had = c.table?.rules ?? [], out = had.includes(id) ? had.filter(x => x !== id) : [...had.filter(x => !group || !TABLE_RULES.some(r => r.group === group && r.id === x)), id];
		const t = {...c.table};
		if (out.length) t.rules = out; else delete t.rules;
		c.table = t;
		// "add one 11 to the array for each optional ability", which point buying reaches with its 3 more points as well. Dice and the DM's numbers are asked for
		if (/array|points/.test(c.abilities.method) && c.abilities.scores.str != null) for (const a of extrasOf(c)) c.abilities.scores[a] ??= 11;
	});
</script>

{#snippet line(id: string, name: string, say: string, group?: string)}
	<p><label><input type="checkbox" checked={playsWith(hero, id)} onchange={() => flip(id, group)}> <span>{name}{#if say}<small>{say}</small>{/if}</span></label><button class="link" onclick={() => game.read_("variantrule", id.split("#")[0])}>Read</button></p>
{/snippet}

<p>The books offer optional rules. {on ? `Your table plays with ${on}.` : "Your table plays with none of them."} <button class="link" onclick={() => (open = !open)}>{open ? "Hide them" : "Show them"}</button></p>
{#if open}
	{#each keyed([["sheet", "They change the sheet"], ["play", "They change play mode"]] as [TableRule["sort"], string][], ([sort, title]) => sort) as {one: [sort, title], nth} (nth)}<h4>{title}</h4>{#each TABLE_RULES.filter(r => r.sort === sort) as r (r.id)}{@render line(r.id, r.name, r.line, r.group)}{/each}{/each}
	<h4>Only to read</h4><p class="soft">The ones you tick are kept at the end of "My turn".</p>
	{#each keyed(read, e => e._uid) as {one: e, nth} (nth)}{@render line(e._uid, e.name, "")}{/each}
{/if}

<style>
	p { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 0 12px; align-items: baseline; line-height: 1.4; }
	p:first-child { justify-content: flex-start; }
	label { display: flex; gap: 9px; align-items: baseline; flex: 1; min-width: 0; padding: 2px 0; }
	small { display: block; font: italic 400 15px/1.25 var(--text); color: var(--ink-soft); }
	h4 { font: 700 17px/1.2 var(--title); color: var(--deep); margin: 10px 0 2px; }
	.soft { font-style: italic; color: var(--ink-soft); }
	input { accent-color: var(--deep); }
</style>
