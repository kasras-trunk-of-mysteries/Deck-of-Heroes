<script lang="ts">
	// A little die, drawn from its real shape. `colors`: body and ink, otherwise only its edges are drawn.
	import {dot, SOLID, type Die} from "./solids.ts";
	let {die, size = 46, text = "", colors}: {die: Die; size?: number; text?: string; colors?: [string, string]} = $props();

	const s = $derived(SOLID[die]), top = $derived(s.faces.reduce((a, b) => (b.value > a.value ? b : a)));
	/** Seen straight onto the highest face. */
	const sides = $derived(s.faces.filter(f => dot(f.n, top.n) > .02).map(f => ({
		at: f.corners.map(([x, y]) => { const p = [0, 1, 2].map(i => f.c[i] + f.right[i] * x + f.up[i] * y) as [number, number, number]; return `${(dot(p, top.right) / s.r).toFixed(3)},${(-dot(p, top.up) / s.r).toFixed(3)}`; }).join(" "),
		light: dot(f.n, top.n), front: f === top,
	})));
</script>

<svg viewBox="-1.06 -1.06 2.12 2.12" width={size} height={size} aria-hidden="true">
	{#each sides as f}<polygon points={f.at} class:front={f.front} style:fill={colors?.[0]} style:fill-opacity={colors ? .45 + .55 * f.light ** 2 : undefined} style:stroke={colors?.[1]} />{/each}
	{#if text}<text x="0" y={die === "d4" ? .3 : .19} font-size={text.length > 2 ? .42 : .56}>{text}</text>{/if}
</svg>

<style>
	svg { display: block; overflow: visible; }
	polygon { fill: rgb(var(--gleam) / .05); stroke: currentColor; stroke-width: .045; stroke-linejoin: round; }
	.front { fill: rgb(var(--gleam) / .13); }
	text { fill: currentColor; font: 700 .56px var(--title); text-anchor: middle; font-variant-numeric: lining-nums; }
</style>
