// What is in the player's hand, and what was rolled with it. It stays as it was when the dice are put away and taken out again.
import {falls, MOST, type Count, type Fall, type Kind, type Told, type Way} from "./count.ts";

class Hand {
	count = $state<Count>({d4: 0, d6: 0, d8: 0, d10: 0, d12: 0, d20: 1, d100: 0});
	plus = $state(0);
	way = $state<Way>("plain");
	told = $state.raw<Told | undefined>();
	falls = $derived<Fall[]>(falls(this.count, this.way));
	/** Whether one more of these can be taken. */
	fits (k: Kind): boolean { return this.falls.length + (k === "d100" || (k === "d20" && this.way !== "plain") ? 2 : 1) <= MOST; }
}
export const hand = new Hand();
