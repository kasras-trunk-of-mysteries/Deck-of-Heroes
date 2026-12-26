<script lang="ts">
	// The ornaments of the Grimoire, drawn as a woodcutter would: the all-seeing eye of its title page, and the vine between two parts.
	let {kind}: {kind: "eye" | "vine"} = $props();
	const f = (x: number) => x.toFixed(1);
	/** Rays around the eye, long and short in turn. They start outside the lids. */
	const rays = Array.from({length: 48}, (_, i) => {
		const a = i / 48 * Math.PI * 2, c = Math.cos(a), s = Math.sin(a), from = [82 * c, 47 * s], long = i % 4 === 0 ? 1.52 : i % 2 ? 1.2 : 1.34;
		return `M${f(120 + from[0])} ${f(80 + from[1])}L${f(120 + from[0] * long)} ${f(80 + from[1] * long)}`;
	}).join("");
	const iris = Array.from({length: 30}, (_, i) => { const a = i / 30 * Math.PI * 2; return `M${f(120 + 10.5 * Math.cos(a))} ${f(80 + 10.5 * Math.sin(a))}L${f(120 + 21 * Math.cos(a))} ${f(80 + 21 * Math.sin(a))}`; }).join("");
	/** Shading under the upper lid. */
	const hatch = Array.from({length: 19}, (_, i) => { const x = 66 + i * 6, y = 80 - 34 * Math.sqrt(Math.max(0, 1 - ((x - 120) / 66) ** 2)); return `M${x} ${f(y + 1)}l2 ${f(7 - Math.abs(i - 9) * .35)}`; }).join("");
	const HALF = "M100 14C86 14 84 4 72 4C60 4 58 14 64 17C69 19 73 14 69 11M72 4C54 -2 40 12 22 12C12 12 6 9 2 9M58 9C52 15 46 18 40 18M44 9.500C40 5 35 3 29 4M30 12C26 16 21 18 16 17";
</script>

{#if kind === "eye"}
	<svg class="eye" viewBox="0 0 240 160" aria-hidden="true">
		<path d={rays} stroke-width="1.7" />
		<path d="M50 80C76 38 164 38 190 80C164 122 76 122 50 80Z" stroke-width="3" />
		<path d="M57 72C86 32 154 32 183 72" stroke-width="1.4" />
		<path d="M70 94C92 116 148 116 170 94" stroke-width="1" />
		<path d={hatch} stroke-width="1.1" />
		<circle cx="120" cy="80" r="24" stroke-width="2.6" /><path d={iris} stroke-width="1.2" /><circle cx="120" cy="80" r="9.500" class="full" /><circle cx="124" cy="76" r="2.600" class="light" />
	</svg>
{:else}
	<svg class="vine" viewBox="0 0 200 26" aria-hidden="true"><path d={HALF} /><path d={HALF} transform="translate(200 0) scale(-1 1)" /><path class="full" d="M100 7l6 7l-6 7l-6 -7z" /></svg>
{/if}

<style>
	svg { display: block; margin-inline: auto; overflow: visible; }
	.eye { width: min(230px, 62%); }
	.vine { width: 170px; }
	path, circle { fill: none; stroke: currentColor; stroke-width: 1.5; stroke-linecap: round; }
	.full { fill: currentColor; }
	.light { fill: color-mix(in srgb, var(--paper), var(--paper-light) 35%); stroke: none; }
</style>
