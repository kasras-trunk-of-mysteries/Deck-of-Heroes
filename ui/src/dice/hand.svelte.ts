// What is in the player's hand, and what was rolled with it. It stays as it was when the dice are put away and taken out again.
import {hurts, readDice, riders, waysToHit, type Attack, type Hurt, type Rider, type Sheet} from "../../../engine/index.ts";
import {falls, KINDS, MOST, type Count, type Fall, type Kind, type Told, type Way} from "./count.ts";

/** An attack that is being rolled: first the d20, then its damage. */
export interface Strike { attack: Attack; step: "hit" | "damage"; /** Which of its ways to hit. */ way: number; on: string[]; crit: boolean; critOn: number; sheet: Sheet }
const NONE: Count = {d4: 0, d6: 0, d8: 0, d10: 0, d12: 0, d20: 0, d100: 0};

class Hand {
	count = $state<Count>({...NONE, d20: 1});
	plus = $state(0);
	way = $state<Way>("plain");
	told = $state.raw<Told | undefined>();
	falls = $derived<Fall[]>(falls(this.count, this.way));
	strike = $state.raw<Strike | undefined>();
	/** The hand as it was before the attack. It comes back afterwards. */
	private before: {count: Count; plus: number; way: Way} | undefined;
	ways = $derived(this.strike ? waysToHit(this.strike.attack) : []);
	riders = $derived<Rider[]>(this.strike && this.ways.length ? riders(this.strike.attack, this.strike.sheet, this.ways[this.strike.way]) : []);
	hurts = $derived<Hurt[]>(this.strike?.step === "damage" && this.ways.length ? hurts(this.strike.attack, this.ways[this.strike.way], this.riders.filter(r => this.strike!.on.includes(r.label)), this.strike.crit) : []);
	/** Whether one more of these can be taken. */
	fits (k: Kind): boolean { return this.falls.length + (k === "d100" || (k === "d20" && this.way !== "plain") ? 2 : 1) <= MOST; }

	/** Takes exactly the dice a text names. */
	take (text: string): void {
		const got = readDice(text);
		if (!got) return;
		if (this.strike) this.rest();
		this.count = {...NONE, ...got.dice}; this.plus = got.plus; this.way = "plain"; this.told = undefined;
	}
	aim (attack: Attack, sheet: Sheet): void {
		this.before ??= {count: {...this.count}, plus: this.plus, way: this.way};
		this.strike = {attack, sheet, step: "hit", way: 0, on: [], crit: false, critOn: Math.min(sheet.critOn.value, attack.critOn ?? 20)};
		this.count = {...NONE, d20: 1}; this.plus = attack.hit.value; this.told = undefined;
		// "Disadvantage: Heavy needs Strength 13"
		this.way = attack.notes.some(n => /^Disadvantage\b/.test(n.text)) ? "lower" : "plain";
	}
	/** Changes how the damage comes about, and takes the dice for it. */
	wound (change: Partial<Strike> = {}): void {
		this.strike = {...this.strike!, step: "damage", ...change};
		const count = {...NONE};
		for (const h of this.hurts) for (const k of KINDS) count[k] += h.dice[k] ?? 0;
		this.count = count; this.plus = this.hurts.reduce((n, h) => n + h.plus, 0); this.way = "plain"; this.told = undefined;
	}
	/** The attack is over: back to the dice that were in the hand before it. */
	rest (): void {
		if (this.before) { this.count = this.before.count; this.plus = this.before.plus; this.way = this.before.way; this.told = undefined; }
		this.before = this.strike = undefined;
	}
}
export const hand = new Hand();
