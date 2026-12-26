<script lang="ts">
	// Creatures at the hero's side, shapes to turn into, and what the hero's spells can call. Each opens as a stat block.
	import {companionBlock, creatureLine, type Companion} from "../../../engine/index.ts";
	import {keyed} from "../lib/keyed.ts";
	import {game} from "../lib/game.svelte.ts";
	import Statblock from "../text/Statblock.svelte";
	const s = $derived(game.sheet!), db = game.db!;
	const GROUPS: [Companion["group"], string][] = [["self", "Its stat block"], ["companion", "At your side"], ["familiar", "Your familiar"], ["shape", "Shapes you can take"], ["summon", "Called by your spells"]];
	let open = $state<Record<string, boolean>>({});
	const change = (c: Companion) => { const x = s.choices.find(y => y.id === c.choice); if (!x) return; if (x.swap?.when === "rest" && x.picked.length) game.takeRest(x); else game.edit(x.id); };
	const short = (c: Companion, uid: string): string => { if (c.group === "self") return ""; const b = companionBlock(db, game.hero!, s, c, uid), n = (x: typeof b.ac) => (typeof x === "string" ? /^\d+/.exec(x)?.[0] : String(x.value)); return [n(b.ac) && `AC ${n(b.ac)}`, n(b.hp) && `HP ${n(b.hp)}`].filter(Boolean).join(", "); };
</script>

{#each GROUPS as [group, title]}
	{@const list = s.companions.filter(c => c.group === group)}
	{#if list.length}
		<h2>{title}</h2>
		{#each keyed(list, c => c.id) as {one: c, nth} (nth)}
			{#if c.forms.length > 1 || group === "summon" || group === "companion"}<p class="from">{#if c.from.kind && c.from.uid && db.get(c.from.kind, c.from.uid)}<button class="link" onclick={() => game.read_(c.from.kind!, c.from.uid!)}>{c.title}</button>{:else}{c.title}{/if}</p>{/if}
			{#each keyed(c.forms, uid => uid) as {one: uid, nth} (nth)}
				{@const e = db.need("creature", uid)}{@const key = `${c.id}>${uid}`}
				<details bind:open={open[key]}>
					<summary><span>{e.name}</span><em>{short(c, uid)}</em><small>{creatureLine(e)}</small></summary>
					{#if open[key]}<div class="entry"><Statblock {uid} comp={c} mine /></div>{/if}
				</details>
			{/each}
			{#if c.choice}<p class="pick">{c.forms.length ? "" : group === "shape" ? "No beasts marked yet. " : "No form chosen yet. "}<button class="link" onclick={() => change(c)}>{c.forms.length ? "Change" : "Choose"}</button></p>{/if}
		{/each}
	{/if}
{/each}

<style>
	h2 { font: 700 23px/1.15 var(--title); color: var(--deep); margin: 18px 0 3px; }
	h2:first-child { margin-top: 0; }
	.from { font-style: italic; color: var(--ink-soft); margin-top: 8px; }
	details { border-bottom: 1px solid rgb(var(--line) / .28); }
	summary { display: grid; grid-template-columns: 1fr auto; align-items: baseline; gap: 0 12px; list-style: none; cursor: pointer; padding: 5px 0 6px; }
	summary span { font-weight: 500; font-size: 18px; }
	summary:hover span, details[open] summary span { color: var(--deep); }
	em { font-size: 15px; color: var(--ink-soft); }
	small { grid-column: 1 / -1; font-size: 14px; font-style: italic; color: var(--ink-soft); }
	.entry { padding: 4px 0 14px 14px; font-size: 16px; }
	.pick { font-size: 16px; font-style: italic; color: var(--ink-soft); margin-top: 6px; }
</style>
