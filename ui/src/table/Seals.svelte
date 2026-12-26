<script lang="ts">
	// The road through the character: a wax seal for each part that is done.
	import {game} from "../lib/game.svelte.ts";
	import {GROUPS, type Group} from "../lib/path.ts";
	const ICON: Record<Group, string> = {
		Class: "M12 3v13M8.3 16h7.4M12 16v5M10.5 21h3",
		Species: "M12 21v-9M12 12c0-5-3-7-7-7 0 5 3 7 7 7zM12 15c0-4 3-6 7-6 0 4-3 6-7 6z",
		Background: "M7 4h10v13c0 2-1 3-3 3H7c-1.600 0-3-1-3-3h9c0 2 1 3 2 3M10 8h4M10 11h4",
		Abilities: "M12 3l8 4.600v8.800L12 21l-8-4.600V7.600zM12 3L7 14h10zM4 7.600L7 14l5 7 5-7 3-6.400",
		Training: "M12 3l7 2.500V11c0 5-3 8-7 10-4-2-7-5-7-10V5.500zM12 7v9",
		Spells: "M12 3c1.500 4 5 5.500 5 10.500a5 5 0 0 1-10 0c0-2.700 1.800-3.700 2-6 1.200.6 2 1.600 2.200 3C12.400 8.500 12.700 6 12 3z",
		Gear: "M8.500 8c0-3 1.500-4 3.500-4s3.500 1 3.500 4M6 8h12l1.500 12h-15zM9 12h6",
		Bastion: "M4 21V6h3v2h2V6h6v2h2V6h3v15zM10 21v-5a2 2 0 0 1 4 0v5",
		Name: "M20 4C12 4 8.500 9 7 15l-2.500 5M7 15c5.500 0 9-2 10.500-6",
	};
	const groups = $derived(GROUPS.map(g => ({g, stops: game.path.filter(p => p.group === g)})).filter(x => x.stops.length));
	const here = $derived(game.stop?.group);
</script>

<nav class="seals" aria-label="Parts of the character">
	{#each groups as {g, stops}}
		{@const done = stops.every(s => s.done)}
		{@const later = !done && stops.every(s => s.done || game.hero!.later?.includes(s.id))}
		<button class:done class:later class:here={g === here} title={later ? "Left for later" : undefined} aria-current={g === here ? "step" : undefined} onclick={() => game.part(stops)}>
			<svg viewBox="-4 -4 32 32" aria-hidden="true">
				{#if done}<path class="wax" d="M12-2.600c3-.6 4.300 1.500 6.700 2.200s4.700 2 5.700 4.500-.3 4.200.5 6.700 1.500 4.700-.4 7-4.200 1.800-6.200 3.800-4 4.300-7 4-4-2.300-6.500-3.300-5.300-1-6.300-4 .7-4.300 0-7-1.400-5 .6-7.200 4-1.700 6-3.500S9-2.200 12-2.600z" />{:else}<circle cx="12" cy="12" r="13" />{/if}
				<path class="icon" transform="translate(3 3) scale(.75)" d={ICON[g]} />
			</svg>
			<span>{g}</span>
		</button>
	{/each}
</nav>

<style>
	.seals { display: flex; justify-content: center; gap: 20px; }
	button { display: grid; justify-items: center; gap: 2px; min-width: 58px; opacity: .62; transition: opacity var(--quick); }
	button:hover, .done, .here { opacity: 1; }
	svg { width: 40px; height: 40px; overflow: visible; }
	circle { fill: rgb(var(--well) / .45); stroke: var(--brass-dark); stroke-width: 1.2; }
	.here circle { stroke: var(--brass-light); stroke-width: 1.8; }
	.wax { fill: var(--wax); stroke: var(--wax-dark); stroke-width: .8; filter: drop-shadow(0 2px 2px rgb(var(--shade) / .6)); }
	.icon { fill: none; stroke: color-mix(in srgb, var(--brass) 55%, var(--brass-dark)); stroke-width: 1.7; stroke-linecap: round; stroke-linejoin: round; }
	.here .icon { stroke: var(--brass-light); }
	.later { opacity: .62; }
	.done .icon { stroke: var(--wax-deep); }
	.done.here .icon { stroke: var(--wax-light); }
	span { font: 500 14px/1 var(--caps); color: var(--chalk-soft); }
	.here span { color: var(--brass-light); }
</style>
