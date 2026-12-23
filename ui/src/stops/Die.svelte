<script lang="ts">
	// A bone die that tumbles and settles on its number.
	let {n, turn = 0, wait = 0, out = false}: {n: number; turn?: number; wait?: number; out?: boolean} = $props();
	const PIPS: Record<number, number[]> = {1: [5], 2: [1, 9], 3: [1, 5, 9], 4: [1, 3, 7, 9], 5: [1, 3, 5, 7, 9], 6: [1, 3, 4, 6, 7, 9]};
	const FACE: Record<number, string> = {1: "rotateY(0deg)", 2: "rotateY(90deg)", 3: "rotateX(90deg)", 4: "rotateX(-90deg)", 5: "rotateY(-90deg)", 6: "rotateY(180deg)"};
	const SHOW: Record<number, string> = {1: "rotateX(0deg) rotateY(0deg)", 2: "rotateX(0deg) rotateY(-90deg)", 3: "rotateX(-90deg) rotateY(0deg)", 4: "rotateX(90deg) rotateY(0deg)", 5: "rotateX(0deg) rotateY(90deg)", 6: "rotateX(0deg) rotateY(180deg)"};
</script>

<span class="die" class:out role="img" aria-label="{n}{out ? ', set aside' : ''}">
	{#key turn}<span class="cube" style:--end={SHOW[n]} style:animation-delay="{wait}ms">
		{#each [1, 2, 3, 4, 5, 6] as f}<span class="side" style:transform="{FACE[f]} translateZ(13px)">{#each PIPS[f] as p}<i style:grid-area="{Math.ceil(p / 3)} / {(p - 1) % 3 + 1}"></i>{/each}</span>{/each}
	</span>{/key}
</span>

<style>
	/* Tumbling corners reach far outside the die, and must never swallow a click meant for a button */
	.die { width: 26px; height: 26px; perspective: 190px; transition: opacity .3s; pointer-events: none; }
	.out { opacity: .36; }
	.cube { display: block; position: relative; width: 26px; height: 26px; transform-style: preserve-3d; transform: var(--end); animation: tumble .32s cubic-bezier(.2, .7, .3, 1) backwards; }
	@keyframes tumble { from { transform: translateY(-34px) rotateX(520deg) rotateY(400deg); opacity: 0; } 25% { opacity: 1; } to { transform: var(--end); } }
	.side { position: absolute; inset: 0; display: grid; grid-template: repeat(3, 1fr) / repeat(3, 1fr); padding: 3.5px; border-radius: 4px; background: radial-gradient(circle at 35% 25%, #fbf3df, #e3d0a6 90%); box-shadow: inset 0 0 3px rgb(110 78 32 / .75); backface-visibility: hidden; }
	i { place-self: center; width: 4.5px; height: 4.5px; border-radius: 50%; background: #3b1410; }
</style>
