<script lang="ts">
	// Everything that was decided, on one list. Tap a line to decide it anew; what follows from it comes right after, then the sheet again.
	import {plain} from "../../../engine/index.ts";
	import {keyed} from "../lib/keyed.ts";
	import {game} from "../lib/game.svelte.ts";
	import {GROUPS, type Stop} from "../lib/path.ts";
	import {search} from "../lib/search.ts";
	const hero = $derived(game.hero!), sheet = $derived(game.sheet!);
	let find = $state("");
	const WORDS: Record<string, () => string> = {
		class: () => sheet.classes.map(c => `${c.name} ${c.level}`).join(", "), level: () => String(sheet.level || ""), species: () => sheet.species?.name ?? "", background: () => sheet.background?.name ?? "",
		abilities: () => "", shop: () => `${sheet.gear.length} things in the pack`, supplies: () => "", finish: () => [hero.name, hero.details.alignment].filter(Boolean).join(", "),
	};
	/** What stands there now. Points in the same score are counted, a long list is cut short. */
	function now (s: Stop): string {
		if (WORDS[s.id]) return WORDS[s.id]();
		const c = s.choice;
		if (!c) return "";
		const names = [...new Set(c.picked)].map(p => `${plain(c.options.find(o => o.id === p)?.label ?? p)}${c.kind === "points" ? ` +${c.picked.filter(x => x === p).length}` : ""}`);
		return names.length ? `${names.slice(0, 4).join(", ")}${names.length > 4 ? ` and ${names.length - 4} more` : ""}` : c.optional ? "nothing, which is fine" : "still open";
	}
	const lines = $derived(game.path.map(s => ({s, now: now(s)})));
	const found = $derived(find ? search(find, lines, l => l.s.title, l => `${l.now} ${l.s.group}`) : null);
	const groups = $derived(found ? [["", [...found.hits, ...found.also]] as const] : GROUPS.map(g => [g, lines.filter(l => l.s.group === g)] as const).filter(([, l]) => l.length));
	const close = () => (game.changing = false);
</script>

<svelte:window onkeydown={e => { if (e.key === "Escape") close(); }} />
<div class="over" role="presentation" onclick={e => { if (e.target === e.currentTarget) close(); }}>
	<div class="paper box" role="dialog" aria-label="Change a choice">
		<h2>What would you like to change?</h2>
		<!-- svelte-ignore a11y_autofocus -->
		<input class="find" type="text" placeholder="Search {lines.length} choices, such as feat or language" aria-label="Search the choices" bind:value={find} autofocus onkeydown={e => { if (e.key === "Enter" && find && groups[0]?.[1][0]) game.redecide(groups[0][1][0].s.id); }}>
		<div class="scroll">
			{#each keyed(groups, ([name, list]) => name) as {one: [name, list], nth} (nth)}
				{#if name}<h3>{name}</h3>{/if}
				{#each keyed(list, l => l.s.id) as {one: l, nth} (nth)}<button class="row" onclick={() => game.redecide(l.s.id)}><span>{l.s.title}</span><small class:open={l.now === "still open"}>{l.now}</small></button>{:else}<p class="none">Nothing like that was asked.</p>{/each}
			{/each}
		</div>
		<div class="ends"><button class="words" onclick={() => { close(); game.edit(); }}>Go through everything again</button><button class="words" onclick={close}>Never mind</button></div>
	</div>
</div>

<style>
	.over { position: fixed; inset: 0; z-index: 90; display: grid; place-items: center; background: rgb(var(--dim) / .58); padding: 30px; }
	.box { width: min(720px, 100%); max-height: 640px; padding: 24px 28px 14px; border-radius: 5px; display: flex; flex-direction: column; box-shadow: 0 30px 60px rgb(var(--shade) / .7), inset 0 0 60px rgb(var(--edge) / .3); }
	h2 { font: 700 27px/1.1 var(--title); color: var(--deep); }
	h3 { font: 700 19px/1.2 var(--title); color: var(--deep); margin: 12px 0 2px 8px; }
	.find { margin: 10px 0 8px; padding: 5px 4px; background: none; border: 0; border-bottom: 1.5px solid var(--ink-soft); font-style: italic; color: var(--ink); }
	.find:focus { outline: none; border-color: var(--deep); }
	.scroll { flex: 1; min-height: 0; }
	.row { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); align-items: baseline; gap: 16px; width: 100%; padding: 5px 8px 6px; border-radius: 4px; color: var(--ink); font-size: 17.5px; line-height: 1.25; }
	.row:hover, .row:focus-visible { background: rgb(var(--line) / .16); }
	small { font-size: 15px; font-style: italic; color: var(--ink-soft); text-align: right; }
	.open { color: var(--deep); font-weight: 700; }
	.none { font-style: italic; color: var(--ink-soft); padding: 8px; }
	.ends { display: flex; justify-content: center; gap: 22px; margin-top: 8px; }
</style>
