<script lang="ts">
	// What the new level brought, in the book's words.
	import {keyed} from "../lib/keyed.ts";
	import {game} from "../lib/game.svelte.ts";
	import Entries from "../text/Entries.svelte";
	import Foot from "./Foot.svelte";
	import Heading from "./Heading.svelte";
	const sheet = $derived(game.sheet!);
	const fresh = $derived(sheet.features.filter(f => f.level === sheet.level && f.kind !== "optionalfeature" && f.kind !== "psionic" || (f.kind === "species" && f.level === sheet.level)));
	const chosen = $derived(sheet.choices.flatMap(c => {
		const old = game.rise?.before[c.id] ?? [];
		const now = c.picked.filter(p => !old.includes(p)).map(p => c.options.find(o => o.id === p)?.label ?? p);
		return now.length ? [`${c.title.replace(": ", " ")}: ${now.join(", ")}`] : [];
	}));
</script>

<Heading title="You are now level {sheet.level}" ask={fresh.length || chosen.length ? "This is what you gained." : "This level makes you tougher and brings your next feature closer."} />
<div class="leaf paper scroll">
	{#each keyed(fresh, f => f.uid) as {one: f, nth} (nth)}<article class="entry"><h3>{f.name}</h3><Entries entries={f.entries} depth={1} mine refs="skip" /></article>{/each}
	{#if chosen.length}<article class="entry"><h3>You chose</h3><ul>{#each chosen as c}<li>{c}</li>{/each}</ul></article>{/if}
	{#if !fresh.length && !chosen.length}<article class="entry"><p>Your Hit Point maximum is now {sheet.hp.value}.</p></article>{/if}
</div>
<Foot label="Back to the sheet" onact={() => game.finish()}>
	{#snippet right()}{#if game.openChoices.length}<button class="words" onclick={() => game.edit(game.openChoices[0].id)}>Choose what is still open</button>{/if}{/snippet}
</Foot>

<style>
	.leaf { flex: 0 1 auto; min-height: 0; width: min(720px, 100%); margin: auto; padding: 26px 40px; border-radius: 5px; box-shadow: var(--shadow), inset 0 0 50px rgb(var(--edge) / .3); }
	article + article { margin-top: 18px; }
</style>
