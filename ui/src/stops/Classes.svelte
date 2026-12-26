<script lang="ts">
	// Picking another class for a level: every class of the hero's rules, and what each one asks for.
	import {closed, multiclassNeeds, type Ent} from "../../../engine/index.ts";
	import {keyed} from "../lib/keyed.ts";
	import {game} from "../lib/game.svelte.ts";
	import {about} from "../lib/look.ts";
	import {search} from "../lib/search.ts";
	let {onpick, onclose}: {onpick: (uid: string) => void; onclose: () => void} = $props();
	const hero = $derived(game.hero!), sheet = $derived(game.sheet!), db = game.db!;
	let find = $state("");
	/** With `waved`, the Dungeon Master waves the requirement. */
	const pick = (uid: string, waved = false) => { if (waved && multiclassNeeds(db.need("class", uid), a => sheet.abilities[a].score.value)) game.change(c => { c.dm = {...c.dm, allow: [...new Set([...(c.dm?.allow ?? []), ...[...known, uid].map(u => `class>${u}`)])]}; }); onpick(uid); };
	const known = $derived(new Set(hero.levels.map(l => l.cls)));
	const set = $derived(Object.values(sheet.abilities).every(a => a.set));
	const all = $derived(db.all("class").filter(c => c.hd && !closed(db, c, hero)).sort((a, b) => Number(!known.has(a._uid)) - Number(!known.has(b._uid)) || a.name.localeCompare(b.name)));
	const found = $derived(search(find, all, c => c.name, c => about(db, "class", c._uid)));
	const list = $derived(find ? [...found.hits, ...found.also] : all);
	/** While the scores are still open, the requirement is only told. Afterwards it decides. */
	const needs = (c: Ent) => ((known.has(c._uid) && known.size === 1) ? "" : multiclassNeeds(c, a => (set ? sheet.abilities[a].score.value : 0)));
</script>

<div class="over" role="presentation" onclick={e => { if (e.target === e.currentTarget) onclose(); }}>
	<div class="paper box" role="dialog" aria-label="Choose a class for this level">
		<h2>Which class gains this level?</h2>
		<!-- svelte-ignore a11y_autofocus -->
		<input class="find" type="text" placeholder="Search {all.length} classes" bind:value={find} aria-label="Search the classes" autofocus onkeydown={e => { if (e.key === "Escape") { e.stopPropagation(); onclose(); } if (e.key === "Enter" && list[0] && !(set && needs(list[0]))) onpick(list[0]._uid); }}>
		<div class="scroll">
			{#each keyed(list, c => c._uid) as {one: c, nth} (nth)}{@const need = needs(c)}
				<div class="one"><button class="row" disabled={set && !!need} onclick={() => pick(c._uid)}><span>{c.name}{#if known.has(c._uid)}<em>already yours</em>{/if}</span><small>{need ? `Needs ${need}` : db.bookName(c.source)}</small></button>{#if set && need}<button class="words dm" onclick={() => pick(c._uid, true)}>My DM allows it</button>{/if}</div>
			{/each}
		</div>
		<div class="ends"><button class="words" onclick={onclose}>Never mind</button></div>
	</div>
</div>

<style>
	.over { position: fixed; inset: 0; z-index: 90; display: grid; place-items: center; background: rgb(var(--dim) / .58); padding: 30px; }
	.box { width: min(520px, 100%); max-height: min(620px, 100%); padding: 24px 28px 14px; border-radius: 5px; display: flex; flex-direction: column; box-shadow: 0 30px 60px rgb(var(--shade) / .7), inset 0 0 60px rgb(var(--edge) / .3); }
	h2 { font: 700 27px/1.1 var(--title); color: var(--deep); }
	.find { margin: 10px 0 8px; padding: 5px 4px; background: none; border: 0; border-bottom: 1.5px solid var(--ink-soft); font-style: italic; color: var(--ink); }
	.find:focus { outline: none; border-color: var(--deep); }
	.scroll { flex: 1; min-height: 0; }
	.one { display: flex; align-items: baseline; gap: 10px; }
	.dm { font-size: 14.5px; white-space: nowrap; }
	.row { display: flex; justify-content: space-between; align-items: baseline; gap: 14px; width: 100%; padding: 6px 8px 7px; border-radius: 4px; color: var(--ink); font-size: 18px; }
	.row:hover:not(:disabled) { background: rgb(var(--line) / .16); }
	.row:disabled { opacity: .55; }
	em { margin-left: 9px; font-size: 14px; color: var(--deep); }
	small { font-size: 14px; font-style: italic; color: var(--ink-soft); text-align: right; }
	.ends { display: flex; justify-content: center; gap: 22px; margin-top: 8px; }
</style>
