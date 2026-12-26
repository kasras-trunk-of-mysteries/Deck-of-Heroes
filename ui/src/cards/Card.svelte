<script lang="ts">
	// One card. Picture on top, words on plain leather below. A card that can't be taken lies face down and says why.
	import {focus, type DeckItem} from "./deck.ts";
	let {item, deep}: {item: DeckItem; deep?: string} = $props();
</script>

{#if item.blocked}
	<div class="card leather back">
		<svg viewBox="0 0 100 100" aria-hidden="true"><path d="M50 6 90 28v44L50 94 10 72V28zM50 6 28 62h44zM10 28l18 34 22 32 22-32 18-34M28 62 10 72M72 62l18 10" /></svg>
		<h3>{item.title}</h3>
		<p>{item.blocked}</p>
	</div>
{:else}
	<div class="card leather" class:bare={!item.art} style:--deep-card={deep}>
		{#if item.art}<img src={item.art} alt="" draggable="false" style:object-position={focus(item.art)}>{/if}
		<div class="words-side">
			<h3>{item.title}</h3>
			{#if item.book}<small class="book">{item.book}</small>{/if}
			{#if item.line}<p class="line" class:three={(item.facts?.length ?? 0) > 1}>{item.line}</p>{/if}
			{#if item.facts?.length}<ul>{#each item.facts as f}<li>{f}</li>{/each}</ul>{/if}
		</div>
		{#if item.star}<span class="star">{item.star}</span>{/if}
	</div>
{/if}

<style>
	.book { display: block; font: 500 calc(var(--h) * .026 + 2px)/1.2 var(--caps); color: var(--brass-light); opacity: .85; margin-top: 2px; }
	.card {
		position: relative; display: flex; flex-direction: column; width: 100%; height: 100%; overflow: hidden;
		border-radius: 14px; border: 1.5px solid var(--rim); outline: 7px solid var(--card); outline-offset: -8px;
		background: linear-gradient(rgb(0 0 0 / .1), rgb(0 0 0 / .38)), var(--tex-leather) center / 260px;
		box-shadow: var(--shadow);
	}
	/* The words take what they need, at least their usual share, and the picture gives way */
	img { display: block; width: calc(100% - 14px); flex: 1 1 0; min-height: 0; margin: 7px 7px 0; object-fit: cover; border-radius: 8px 8px 0 0; }
	.words-side { flex: none; min-height: calc(42% - 14px); margin: 0 7px 7px; padding: 11px 16px 10px; display: flex; flex-direction: column; background: linear-gradient(color-mix(in srgb, var(--deep-card, var(--cls)) 62%, transparent), rgb(var(--card-low) / .72)); border-top: 1.5px solid var(--rim); border-radius: 0 0 8px 8px; }
	h3 { font: 700 clamp(21px, calc(var(--h, 433px) * .0596), 30px)/1.05 var(--title); color: var(--brass-light); text-align: center; text-shadow: 0 2px 3px rgb(0 0 0 / .7); }
	.line { flex: none; margin-top: 6px; font-size: clamp(13.5px, calc(var(--h, 433px) * .0293), 16.5px); line-height: 1.3; color: var(--gilt-soft); text-align: center; text-wrap: pretty; display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 4; line-clamp: 4; overflow: hidden; }
	.three { -webkit-line-clamp: 3; line-clamp: 3; }
	ul { list-style: none; margin: auto 0 0; padding: 6px 0 0; text-align: center; font: 500 clamp(12.5px, calc(var(--h, 433px) * .0255), 14.5px)/1.32 var(--caps); color: var(--brass); }
	.bare .words-side { flex: 1; min-height: 0; margin: 7px; border-top: 0; border-radius: 8px; justify-content: center; padding: 18px; }
	.bare .book { text-align: center; }
	.bare .line { -webkit-line-clamp: 12; line-clamp: 12; margin-top: 12px; }
	.bare ul { margin-top: 12px; font-size: clamp(14px, calc(var(--h, 433px) * .032), 17px); line-height: 1.5; }
	.bare .words-side { justify-content: center; }
	.bare ul { margin-block: 12px 0; }
	.star { position: absolute; top: 16px; left: 50%; translate: -50% 0; padding: 4px 13px 5px; font: 500 13.5px/1 var(--caps); color: var(--plate-ink); background: var(--plate); border-radius: 3px; box-shadow: 0 3px 7px rgb(0 0 0 / .55); white-space: nowrap; }
	.back { align-items: center; justify-content: center; text-align: center; padding: 26px; }
	.back svg { width: 46%; fill: none; stroke: var(--gilt-dim); stroke-width: 1.6; stroke-linejoin: round; opacity: .75; filter: drop-shadow(0 1px 0 rgb(0 0 0 / .8)); }
	.back h3 { color: var(--gilt-dim); margin-top: 18px; }
	.back p { color: var(--gilt-dim); font-style: italic; font-size: 15px; line-height: 1.3; margin-top: 5px; }
</style>
