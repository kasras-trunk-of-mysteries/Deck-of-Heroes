// Reads save DCs and limited uses straight out of a feature's own wording, in both editions' phrasing.
// Only these fixed phrasings are understood. Anything else is left as text, never guessed.
import {ABILITIES, ABILITY_NAME, num, sum, type Ability, type FeatureNumber, type Num, type Src} from "../model.ts";
import {sentences, textBits} from "../text.ts";
import type {Build, Owner} from "./build.ts";

const DC_NEW = /DC(?: equals)? 8 plus (?:your |the )([^.;]*?modifier[^.;]*?)(?: \(your choice\))? and (?:your )?Proficiency Bonus/g;
const DC_OLD = /(?:DC (?:for this saving throw )?(?:is |equals |equal to |of |= ?)?|\()8 \+ (?:your proficiency bonus \+ (?:your |the )([^.;)]*?modifier[^.;)]*?)|(?:your |the )([^.;)]*?modifier) \+ your proficiency bonus)(?=[.;,)]| \(| or | and |$)/g;
const REST = "(short or long rest|short rest|long rest)";
const ABILITY = "(Strength|Dexterity|Constitution|Intelligence|Wisdom|Charisma)";
const COUNT = new RegExp(`\\bnumber of times equal to (?:(twice |half )?your (proficiency bonus)|your ${ABILITY} modifier)`, "i");
const TIMES = /\b(?:use this (?:feature|trait|reaction|ability|benefit|action|bonus action)|do so) (once|twice|two times|three times|four times)\b(?! (?:per|on|each|a) )/i;
const REGAIN = new RegExp(`regain (?:all|any|the)? ?(?:expended|of them|of its|uses|spent)?[^.]*?\\b(?:when|whenever|after|once) you finish a ${REST}`, "i");
const ONCE = new RegExp(`(?:Once|After) you (?!cast)[^.]*?, you can't ([^.]*?) again until you (?:roll Initiative or )?(?:finish|complete) a ${REST}`, "i");
const MUST = new RegExp(`you (?:must|have to|need to) finish a ${REST} before you can (?:use (?:it|this \\w+)|do so) again`, "i");
// Only later in a sentence: "At 10th level, ..." at its start is when the feature itself arrives
const LATER = /(?:[Ss]tarting at|when you reach|\bat) (?:\w+ )?(?:levels? \d+|\d+\w\w level)/;
const WORD: Record<string, number> = {once: 1, twice: 2, "two times": 2, "three times": 3, "four times": 4};

/** Whether this sentence states a limit or a save DC that the functions below turn into a number. */
export const readsNumber = (s: string): boolean => {
	if (LATER.test(s) && TIMES.test(s)) return false;
	return [DC_NEW, DC_OLD].some(r => { r.lastIndex = 0; return r.test(s); }) || COUNT.test(s) || TIMES.test(s) || (ONCE.test(s) && !/cast (?:that|it|the)/.test(s)) || MUST.test(s);
};

function dcAbility (b: Build, o: Owner, phrase: string): Ability | null {
	if (/(?:ability|score) increased by this feat/.test(phrase)) return o.ability ?? null;
	if (/spellcasting ability modifier/.test(phrase)) return b.castingAbility(o);
	const named = ABILITIES.filter(a => phrase.includes(ABILITY_NAME[a]));
	if (!named.length) return null;
	return named.reduce((best, a) => (b.mod(a) > b.mod(best) ? a : best));
}

export interface Uses { name: string; max: Num; back: string }

/** Save DCs stated in the text, worked out for this character. */
export function readDcs (b: Build, o: Owner, entries: any[]): FeatureNumber[] {
	const out: FeatureNumber[] = [];
	for (const bit of textBits(entries)) {
		for (const m of [...bit.text.matchAll(DC_NEW), ...bit.text.matchAll(DC_OLD)]) {
			const a = dcAbility(b, o, m[1] ?? m[2]);
			if (!a) continue;
			const head = bit.head.at(-1);
			if (!out.some(n => n.num.value === b.dc(a).value)) out.push({label: "Save DC", num: b.dc(a), note: head});
		}
	}
	return out;
}

const title = (rest: string): string => rest.replace(/\b(short|long|rest)\b/gi, w => w[0].toUpperCase() + w.slice(1).toLowerCase());

/** Limited uses stated in the text. */
export function readUses (b: Build, o: Owner, entries: any[], src: Src): Uses[] {
	const out: Uses[] = [];
	const bits = textBits(entries);
	for (const [i, bit] of bits.entries()) {
		const name = bit.head.at(-1) && !src.label.includes(bit.head.at(-1)!) ? bit.head.at(-1)! : src.label;
		const near = [bit, ...bits.slice(i + 1).filter(x => x.head.join() === bit.head.join())];
		const back = near.map(x => REGAIN.exec(x.text)?.[1]).find(Boolean);
		const n = COUNT.exec(bit.text);
		if (n) {
			if (!back) continue;
			const least = /minimum of (?:once|one)|at least once/i.test(bit.text);
			const a = n[3] ? ABILITIES.find(x => ABILITY_NAME[x].toLowerCase() === n[3].toLowerCase())! : null;
			const max = a ? (least && b.mod(a) < 1 ? num(1, "At least one", src) : sum([b.modPart(a)]))
				: n[1] ? num(/half/i.test(n[1]) ? Math.floor(b.pb / 2) : b.pb * 2, `${/half/i.test(n[1]) ? "Half" : "Twice"} your Proficiency Bonus`, src) : b.pbNum();
			out.push({name, max, back: title(back)});
			continue;
		}
		const fixed = TIMES.exec(bit.text);
		if (fixed && back && !LATER.test(bit.text)) { out.push({name, max: num(WORD[fixed[1].toLowerCase()], "Uses", src), back: title(back)}); continue; }
		for (const s of sentences(bit.text)) {
			const m = ONCE.exec(s) ?? MUST.exec(s);
			// "can't cast that spell in this way again" is a free casting, already counted with the spell
			if (!m || m.length > 2 && /cast (?:that|it|the) ?(?:spell)?|do so in this way/.test(m[1])) continue;
			if (LATER.test(bit.text)) continue;
			const rest = title(m.at(-1)!);
			if (!out.some(x => x.name === name)) out.push({name, max: num(1, "Uses", src), back: /roll Initiative/.test(s) ? `roll of Initiative, or ${rest}` : rest});
		}
	}
	return out;
}
