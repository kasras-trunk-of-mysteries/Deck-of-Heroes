<script lang="ts">
	// One run of the book's text. Rules it mentions can be tapped, and the hero's own numbers follow phrases like "your Proficiency Bonus".
	import {ABILITIES, ABILITY_NAME, signed} from "../../../engine/index.ts";
	import {game} from "../lib/game.svelte.ts";
	import {pieces, type Piece, type Place} from "../lib/rich.ts";
	import {getContext} from "svelte";
	import {hand} from "../dice/hand.svelte.ts";
	import {grimoire} from "../lib/grimoire.svelte.ts";
	import Self from "./Rich.svelte";

	let {text, kids, mine = false}: {text?: string; kids?: Piece[]; mine?: boolean} = $props();
	/** The entry being read. It needn't point at itself. */
	const self = getContext<(() => string) | undefined>("reading");
	const go = getContext<((p: Place["place"]) => void) | undefined>("places");
	const list = $derived(kids ?? pieces(text ?? "", game.db!, game.hero?.edition ?? grimoire.edition));

	/** The hero's own value for what a phrase names, or nothing. Only phrases that start with "your" count. */
	function own (before: string, phrase: string): string | null {
		const s = game.sheet;
		if (!mine || !s || !/\byour (?:[A-Z][a-z]+,? (?:or|and|plus) )?$/.test(before)) return null;
		if (phrase === "Proficiency Bonus") return signed(s.pb.value);
		const a = ABILITIES.find(x => `${ABILITY_NAME[x]} modifier` === phrase);
		if (a) return s.abilities[a].set ? signed(s.abilities[a].mod) : null;
		const c = s.classes.find(x => `${x.name} level` === phrase);
		return c ? String(c.level) : null;
	}
	const PHRASE = /(Proficiency Bonus|(?:Strength|Dexterity|Constitution|Intelligence|Wisdom|Charisma) modifier|[A-Z][a-z]+ level)(?! \d)/g;
	type Bit = {t: string; own?: string | null};
	function bits (i: number): Bit[] {
		const p = list[i] as {text: string};
		if (!mine) return [{t: p.text}];
		const out: Bit[] = [];
		let at = 0;
		const prior = i ? (list[i - 1] as {text?: string}).text ?? "" : "";
		for (const m of p.text.matchAll(PHRASE)) {
			const o = own(prior + p.text.slice(0, m.index), m[1]);
			if (!o) continue;
			const end = m.index + m[1].length;
			out.push({t: p.text.slice(at, end), own: o});
			at = end;
		}
		out.push({t: p.text.slice(at)});
		return out;
	}
</script>

{#each list as p, i}{#if "em" in p}{#if p.em === "b"}<b><Self kids={p.kids} {mine} /></b>{:else}<i><Self kids={p.kids} {mine} /></i>{/if}{:else if "place" in p && p.place}{#if go}<button class="link" onclick={e => { e.stopPropagation(); go(p.place!); }}>{p.text}</button>{:else}{p.text}{/if}{:else if "dice" in p}<button class="link soft dice" title="Take these dice" onclick={e => { e.stopPropagation(); hand.take(p.dice); game.rolling = true; }}>{p.text}</button>{:else if "kind" in p}<button class="link" class:soft={p.soft} disabled={p.uid === self?.()} onclick={e => { e.stopPropagation(); game.read_(p.kind, p.uid); }}>{p.text}</button>{@const o = own(i ? (list[i - 1] as {text?: string}).text ?? "" : "", p.text)}{#if o}<span class="mine">{o}</span>{/if}{:else}{#each bits(i) as b}{b.t}{#if b.own}<span class="mine">{b.own}</span>{/if}{/each}{/if}{/each}
