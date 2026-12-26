<script lang="ts">
	// Everything that was made for this hero, and the way to one more.
	import {nameOfOwn} from "../../../engine/index.ts";
	import {keyed} from "../lib/keyed.ts";
	import {OWN_KINDS} from "../lib/forms.ts";
	import {game} from "../lib/game.svelte.ts";
	let asking = $state(false);
	const kindName = (k: string) => (OWN_KINDS.find(([x]) => x === k)?.[1] ?? "An answer of your own").toLowerCase();
</script>

{#each keyed(game.hero?.own ?? [], o => o.tag) as {one: o, nth} (nth)}<p class="line"><button class="link" onclick={() => game.openOwn(o.tag)}>{nameOfOwn(o)}</button> <span>{kindName(o.kind)}</span></p>{/each}
{#if asking}<p class="line">What shall it be? {#each OWN_KINDS as [k, name], i (k)}{i ? ", " : ""}<button class="link" onclick={() => { asking = false; game.drawer = false; game.makeOwn({kind: k}); }}>{name.toLowerCase()}</button>{/each}.</p>
{:else}<p class="line"><button class="link" onclick={() => (asking = true)}>Make something of your own</button>{game.hero?.own?.length ? "" : ", if no book has it. Every deck and list has “Make your own” too."}</p>{/if}

<style>
	span { margin-left: 8px; font-size: 14.5px; font-style: italic; color: var(--ink-soft); }
	.line { padding: 2px 0; }
</style>
