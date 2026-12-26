<script lang="ts">
	// One field that finds a thing: type a few letters, take one of the closest.
	import {keyed} from "../lib/keyed.ts";
	import type {Thing} from "../lib/forms.ts";
	import {search} from "../lib/search.ts";
	let {of, hold, label, value, onpick, onclear}: {of: () => Thing[]; hold: string; label: string; /** What is chosen already. */ value?: string; onpick: (id: string) => void; onclear?: () => void} = $props();
	let find = $state(""), open = $state(false);
	// The list is only laid out once somebody asks for it
	const all = $derived(open || value ? of() : []);
	const now = $derived(value ? all.find(t => t.id === value) : undefined);
	const found = $derived(open ? search(find, all, t => t.label).hits.slice(0, find ? 7 : 40) : []);
	const take = (id: string) => { onpick(id); find = ""; open = false; };
</script>

<div class="seek" onfocusout={e => { if (!(e.currentTarget as HTMLElement).contains(e.relatedTarget as Node)) open = false; }}>
	{#if value}<span class="has">{now?.label ?? value}</span><button class="words" aria-label="{label}: choose another" onclick={() => (onclear ? onclear() : onpick(""))}>take back</button>
	{:else}<input class="field" type="text" autocomplete="off" spellcheck="false" placeholder={hold} aria-label={label} bind:value={find} onfocus={() => (open = true)} oninput={() => (open = true)} onkeydown={e => { if (e.key === "Enter" && found[0]) { e.preventDefault(); take(found[0].id); } if (e.key === "Escape" && open) { e.stopPropagation(); open = false; } }}>
		{#if open}<div class="found scroll">{#each keyed(found, t => t.id) as {one: t, nth} (nth)}<button onclick={() => take(t.id)}>{t.label}{#if t.note}<small>{t.note}</small>{/if}</button>{:else}<p>Nothing by that name.</p>{/each}</div>{/if}{/if}
</div>

<style>
	.seek { position: relative; flex: 1; min-width: 150px; display: flex; align-items: baseline; gap: 8px; flex-wrap: wrap; }
	.has { font-weight: 700; }
	.field { flex: 1; min-width: 0; padding: 3px 4px; background: none; border: 0; border-bottom: 1.5px solid var(--ink-faint); color: var(--ink); }
	.field::placeholder { color: var(--ink-faint); font-style: italic; }
	.field:focus { outline: none; border-color: var(--deep); }
	.found { width: 100%; max-height: 190px; padding: 4px 0 6px; }
	.found button { display: flex; justify-content: space-between; align-items: baseline; gap: 12px; width: 100%; padding: 3px 6px; border-radius: 4px; }
	.found button:hover, .found button:focus-visible { background: rgb(var(--line) / .16); }
	small { font-size: 14px; font-style: italic; color: var(--ink-soft); text-align: right; }
	p { font-style: italic; color: var(--ink-soft); padding: 3px 6px; }
</style>
