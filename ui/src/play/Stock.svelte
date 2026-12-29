<script lang="ts">
	// What the hero carries that gets used up. One tap takes one out of the pack, and does what its words say.
	import {doseOf, heal, readingOf, severalIn, shelfOf, shield, spellstrike, useUp, type GearItem, type Play} from "../../../engine/index.ts";
	import {keyed} from "../lib/keyed.ts";
	import {rollDie} from "../lib/dice.ts";
	import {throwSpell} from "../lib/throwspell.ts";
	import {game} from "../lib/game.svelte.ts";
	const s = $derived(game.sheet!), p = $derived(game.play!), hero = $derived(game.hero!), db = game.db!;
	const all = $derived(s.gear.filter(g => g.ent && shelfOf(g.ent)));
	const spellOf = (g: GearItem) => (g.ent!._spell ? db.get("spell", g.ent!._spell) : undefined);
	const VERB: Record<string, string> = {potion: "Drink it", scroll: "Read it", food: "Have some", ammo: "Shoot one", poison: "Use it", oil: "Use it", other: "Use it"};
	const verb = (g: GearItem) => (severalIn(g.ent!) ? "It is used up" : VERB[shelfOf(g.ent!)!]);
	/** How many are in a bundle that isn't opened yet, too. */
	const left = (g: GearItem) => { const n = (g.ent!.packContents?.length === 1 ? (g.ent!.packContents[0].quantity ?? 1) : 1) * g.qty - 1; return n ? `${n} left.` : "That was the last one."; };
	function roll (dice: string): {n: number; how: string} {
		const m = /^(\d*)d(\d+)(?: ?\+ ?(\d+))?$/.exec(dice);
		if (!m) return {n: Number(dice), how: ""};
		const got = Array.from({length: Number(m[1] || 1)}, () => rollDie(Number(m[2]))), plus = Number(m[3] ?? 0);
		return {n: got.reduce((a, b) => a + b, 0) + plus, how: ` (${got.join(" + ")}${plus ? ` + ${plus}` : ""})`};
	}
	const gone = (g: GearItem, play: Play, ...say: string[]) => game.happen(play, [`${g.name}:`, ...say, left(g)].filter(Boolean).join(" "), c => useUp(c, db, g));
	function use (g: GearItem): void {
		const e = g.ent!, spell = spellOf(g), dose = doseOf(e);
		if (spell) return read(g, false);
		if (dose.heal) { const r = roll(dose.heal), t = heal(s, p, hero.edition, r.n); return gone(g, t.play, `${r.n} Hit Points back${r.how}.`, ...t.say); }
		if (dose.temp) { const r = roll(dose.temp), t = shield(p, r.n); return gone(g, t.play, `${r.n} temporary Hit Points${r.how}.`, ...t.say); }
		gone(g, p, "used.");
	}
	/** "Once the spell is cast, the words on the scroll fade". Somebody without the spell on their list can't read it, unless the Dungeon Master says so. */
	function read (g: GearItem, waved: boolean): void {
		const spell = spellOf(g)!, r = readingOf(s, hero, g.ent!, spell), hold = spell.duration?.some((d: any) => d.concentration);
		if (!r.mine && !waved) return game.say(`${spell.name} isn't on your hero's spell list, so the scroll can't be read.`, () => read(g, true), "My DM allows it");
		const first = r.check ? `First a DC ${r.check} check with your spellcasting ability. If it fails, the spell is lost.` : "";
		const words = [
			first,
			spell.savingThrow?.length && r.dc ? `Saving throws against it have DC ${r.dc}.` : "", spell.spellAttack?.length && r.hit ? `It hits with +${r.hit}.` : "",
			hold && p.focus && p.focus !== spell.name ? `Concentration on ${p.focus} ends.` : hold ? "You are concentrating on it." : "",
		];
		gone(g, hold ? {...p, focus: spell.name} : p, ...words);
		throwSpell(spellstrike(s, {uid: spell._uid, ent: spell, from: {label: g.name}, ability: null, how: "innate"}, spell.level, false, r), s, false, first);
	}
</script>

<h3>Potions, scrolls and supplies</h3>
{#each keyed(all, g => g.id) as {one: g, nth} (nth)}
	{@const more = severalIn(g.ent!)}{@const spell = spellOf(g)}
	<div class="row"><span><button class="link" onclick={() => (spell ? game.read_("spell", spell._uid) : game.read_("item", g.key))}>{g.name}</button>{g.qty > 1 ? ` × ${g.qty}` : ""}{#if more}<small>{more}</small>{/if}</span>
		{#if doseOf(g.ent!).heal}<button class="words" title="Somebody else gets it" onclick={() => gone(g, p, "given to somebody else.")}>Give it</button>{/if}
		<button class="words" onclick={() => use(g)}>{verb(g)}</button></div>
{:else}<p class="none">Nothing in the pack that gets used up.</p>{/each}
<p class="more"><button class="link" onclick={() => (game.supplying = true)}>Open the deck of potions and scrolls</button></p>

<style>
	h3 { font: 700 21px/1.2 var(--title); color: var(--deep); margin: 15px 0 2px; }
	.row { display: flex; align-items: center; gap: 12px; min-height: 32px; padding: 3px 0; border-bottom: 1px solid rgb(var(--line) / .2); font-size: 16.5px; line-height: 1.25; }
	.row > span { flex: 1; min-width: 0; }
	.words { font-size: 15.5px; white-space: nowrap; }
	small { display: block; font-size: 14px; font-style: italic; color: var(--ink-soft); }
	.none, .more { font-style: italic; color: var(--ink-soft); margin-top: 4px; }
</style>
