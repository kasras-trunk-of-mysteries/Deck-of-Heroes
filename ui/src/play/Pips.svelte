<script lang="ts">
	// How much of something is left. Tapping the marks spends one, the plus gives one back.
	let {name, max, spent, onset}: {name: string; max: number; spent: number; onset: (spent: number) => void} = $props();
	const left = $derived(max - spent);
</script>

<span class="pips"><button class="marks" disabled={left < 1} aria-label="{name}: {left} of {max} left. Use one" onclick={() => onset(spent + 1)}>{#if max <= 10}{#each {length: max} as _, i}<i class:full={i < left}></i>{/each}{:else}<b>{left}</b> of {max}{/if}</button><button class="more" disabled={spent < 1} aria-label="{name}: give one back" onclick={() => onset(spent - 1)}>+</button></span>

<style>
	.pips { display: inline-flex; align-items: center; gap: 7px; white-space: nowrap; }
	.marks { display: inline-flex; align-items: center; gap: 5px; padding: 4px 2px; font-size: 16px; color: var(--ink); }
	i { width: 13px; height: 13px; border-radius: 50%; border: 1.4px solid var(--ink-soft); transition: background var(--quick); }
	.full { border-color: var(--deep-dark); background: radial-gradient(circle at 36% 30%, color-mix(in srgb, var(--deep), #fff 32%), var(--deep) 55%, var(--deep-dark)); }
	.marks:hover:not(:disabled) .full { filter: brightness(1.2); }
	b { font: 700 20px/1 var(--title); color: var(--deep); margin-right: 4px; }
	.more { width: 22px; height: 22px; border-radius: 50%; text-align: center; line-height: 1; border: 1px solid var(--ink-faint); color: var(--ink-soft); }
	.more:disabled { visibility: hidden; }
	.more:hover { color: var(--deep); border-color: var(--deep); }
</style>
