// Reads save DCs and limited uses straight out of a feature's own wording.
// Only these fixed phrasings are understood. Anything else is left as text, never guessed.
import {ABILITIES, ABILITY_NAME, num, type Ability, type FeatureNumber, type Num, type Src} from "../model.ts";
import {sentences, textBits} from "../text.ts";
import type {Build, Owner} from "./build.ts";

const DC = /DC(?: equals)? 8 plus (?:your |the )([^.;]*?modifier[^.;]*?)(?: \(your choice\))? and (?:your )?Proficiency Bonus/g;
const REST = "(Short or Long Rest|Short Rest|Long Rest)";
const PER_PB = /a number of times equal to your Proficiency Bonus/;
const REGAIN_ALL = new RegExp(`you regain all (?:expended uses|of them) when you finish a ${REST}`);
const ONCE = new RegExp(`Once you [^.]*?, you can't ([^.]*?) again until you (?:roll Initiative or )?finish a ${REST}`);
const TWICE_LATER = /(?:Starting at|when you reach) (?:\w+ )?levels? \d+/;

function dcAbility (b: Build, o: Owner, phrase: string): Ability | null {
	if (/(?:ability|score) increased by this feat/.test(phrase)) return o.ability ?? null;
	const named = ABILITIES.filter(a => phrase.includes(ABILITY_NAME[a]));
	if (!named.length) return null;
	return named.reduce((best, a) => (b.mod(a) > b.mod(best) ? a : best));
}

export interface Uses { name: string; max: Num; back: string }

/** Save DCs stated in the text, worked out for this character. */
export function readDcs (b: Build, o: Owner, entries: any[]): FeatureNumber[] {
	const out: FeatureNumber[] = [];
	for (const bit of textBits(entries)) {
		for (const m of bit.text.matchAll(DC)) {
			const a = dcAbility(b, o, m[1]);
			if (!a) continue;
			const head = bit.head.at(-1);
			if (!out.some(n => n.num.value === b.dc(a).value)) out.push({label: "Save DC", num: b.dc(a), note: head});
		}
	}
	return out;
}

/** Limited uses stated in the text. */
export function readUses (b: Build, o: Owner, entries: any[], src: Src): Uses[] {
	const out: Uses[] = [];
	for (const bit of textBits(entries)) {
		const name = bit.head.at(-1) && !src.label.includes(bit.head.at(-1)!) ? bit.head.at(-1)! : src.label;
		if (PER_PB.test(bit.text)) {
			const back = REGAIN_ALL.exec(bit.text)?.[1];
			if (back) out.push({name, max: b.pbNum(), back});
			continue;
		}
		for (const s of sentences(bit.text)) {
			const m = ONCE.exec(s);
			// "can't cast that spell in this way again" is a free casting, already counted with the spell
			if (!m || /cast (?:that|it|the) ?(?:spell)?|do so in this way/.test(m[1])) continue;
			if (TWICE_LATER.test(bit.text)) continue;
			out.push({name, max: num(1, "Uses", src), back: /roll Initiative/.test(s) ? `roll of Initiative, or ${m[2]}` : m[2]});
		}
	}
	return out;
}
