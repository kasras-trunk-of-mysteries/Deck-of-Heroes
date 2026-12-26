<script lang="ts">
	// Stands where a page couldn't be drawn. Heroes are saved apart from what is on screen, so nothing is lost, and there is always a way on.
	import {game} from "../lib/game.svelte.ts";
	let {error, reset, as}: {error: unknown; reset: () => void; as: "page" | "over" | "part"} = $props();
	const why = $derived(error instanceof Error ? error.message.split("\n")[0] : String(error));
	const name = $derived(game.hero?.name || "Your hero");
	const first = game.hero;
	// Whatever changes about the hero may be what was missing
	$effect(() => { if (game.hero !== first) reset(); });
	const close = () => { game.clear(); reset(); };
	async function leave (): Promise<void> { game.clear(); if (game.stage === "table") { reset(); return; } await game.toTable(); }
	async function copy (): Promise<void> {
		try { await navigator.clipboard.writeText([error instanceof Error ? error.stack : String(error), JSON.stringify(game.hero)].join("\n\n")); game.say("Copied. Send it to whoever looks after this program."); } catch { game.say("That couldn't be copied."); }
	}
</script>

{#snippet words()}
	<p>{as === "page" ? "This page" : as === "over" ? "This paper" : "This part"} couldn't be drawn. That is a mistake in the program, not yours.</p>
	{#if game.hero}<p>{name} is saved, and so is everybody else.</p>{/if}
	<p class="soft">What went wrong: {why}</p>
	<p class="ways">{#if game.past.length && game.hero}<button class={as === "page" ? "words" : "link"} onclick={() => game.undo()}>Undo the last change</button>{/if}<button class={as === "page" ? "words" : "link"} onclick={reset}>Try again</button><button class={as === "page" ? "words" : "link"} onclick={() => void copy()}>Copy what went wrong</button></p>
{/snippet}

{#if as === "page"}
	<div class="page noprint"><h1>The cards got stuck</h1>{@render words()}<button class="plate" onclick={() => void leave()}>{game.stage === "table" ? "Try again" : "Back to the table"}</button></div>
{:else if as === "over"}
	<div class="over noprint"><div class="sheet paper" role="alertdialog" aria-label="The cards got stuck"><h2>The cards got stuck</h2>{@render words()}<button class="plate" onclick={close}>Close</button></div></div>
{:else}
	<div class="part"><h2>The cards got stuck</h2>{@render words()}</div>
{/if}

<style>
	.page { height: 100%; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 12px; text-align: center; padding: 30px; }
	h1 { font: 700 46px/1 var(--title); color: var(--brass-light); text-shadow: 0 3px 6px rgb(var(--halo)); margin-bottom: 10px; }
	h2 { font: 700 26px/1.1 var(--title); color: var(--deep); }
	p { font-size: 18.5px; line-height: 1.4; max-width: 620px; overflow-wrap: anywhere; }
	.part p { font-size: 16.5px; }
	.soft { font-style: italic; opacity: .8; }
	.ways { display: flex; flex-wrap: wrap; gap: 8px 26px; justify-content: center; }
	.part .ways { justify-content: flex-start; gap: 6px 20px; }
	.part { display: grid; gap: 8px; }
	.over { position: absolute; inset: 0; z-index: 130; display: grid; place-items: center; padding: 30px; background: rgb(var(--cloth) / .66); }
	.sheet { width: min(560px, 100%); padding: 26px 32px 24px; border-radius: 6px; box-shadow: var(--shadow); display: grid; gap: 12px; justify-items: center; text-align: center; }
	.plate { margin-top: 12px; }
</style>
