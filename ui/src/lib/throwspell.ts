// Opens the dice for a spell.
import type {Sheet, Spellstrike} from "../../../engine/index.ts";
import {hand} from "../dice/hand.svelte.ts";
import {game} from "./game.svelte.ts";

/** `asked`: the player tapped its die, so it opens for dice that only fall later on, too. `note`: what has to be done first. */
export function throwSpell (x: Spellstrike | null, s: Sheet, asked = false, note = ""): void {
	if (!x || x.dice.later && !asked) return;
	hand.conjure(x, s); hand.note = note;
	game.rolling = true;
}
