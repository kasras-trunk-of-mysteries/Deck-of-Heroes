// Reads save DCs and limited uses straight out of a feature's own wording, in both editions' phrasing.
// Only these fixed phrasings are understood. Anything else is left as text, never guessed.
import {ABILITIES, ABILITY_NAME, num, sum, type Ability, type FeatureNumber, type Num, type Src} from "../model.ts";
import {sentences, textBits} from "../text.ts";
import type {Build, Owner} from "./build.ts";
import {castsOf} from "./free.ts";

const DC_NEW = /DC(?: equals)? 8 plus (?:your |the )([^.;]*?modifier[^.;]*?)(?: \(your choice\))? and (?:your )?Proficiency Bonus/g;
const DC_OLD = /(?:DC (?:for this saving throw )?(?:is |equals |equal to |of |= ?)?|\()8 \+ (?:your proficiency bonus \+ (?:your |the )([^.;)]*?modifier[^.;)]*?)|(?:your |the )([^.;)]*?modifier) \+ your proficiency bonus)(?=[.;,)]| \(| or | and |$)/g;
/** The gifts of the Mists turn on their owner: "make a Constitution saving throw (DC 13 plus your Proficiency Bonus)". */
const DC_FLAT = /DC (\d+) plus your Proficiency Bonus/g;
const REST = "(short or long rest|short rest|long rest|\\dd4 long rests|rest(?=\\.))";
const FINISH = `(?:finish(?:es)?|completes?) (?:a )?`;
const ABILITY = "(Strength|Dexterity|Constitution|Intelligence|Wisdom|Charisma)";
const COUNT = new RegExp(`\\bnumber of times equal to (?:(twice |half )?your (proficiency bonus)|your ${ABILITY} modifier|the ability modifier of the (score) increased by this feat)`, "i");
const TIMES = /\b(?:use this (?:feature|trait|reaction|ability|benefit|action|bonus action)|do so) (once|twice|two times|three times|four times)\b(?! (?:per|on|each|a) )/i;
const REGAIN = new RegExp(`re(?:gain|cover) (?:all|any|the)? ?(?:expended|of them|of its|uses|spent)?[^.]*?\\b(?:when|whenever|after|once) you finish a ${REST}`, "i");
const OR_INITIATIVE = "(?:roll Initiative(?: at the start of combat)? or (?:until you )?)?";
const ONCE = new RegExp(`(?:Once|After) you(?:'ve)? (?!cast)[^.]*?, you can't ([^.]*?) again until you ${OR_INITIATIVE}${FINISH}${REST}`, "i");
/** The other ways the books say it: "You can't use this feature again until...", "After the saving throw succeeds, you can't use it again until...", "but you can't do so again until...". */
const AGAIN = new RegExp(`(?:^|\\b(?:and|but|so) |(?:^Once|^After|^When) [^.]*?, )(?:you|the paladin|it) can't (?:use (?:it|this \\w+|the feature|the trait)|do so|capture another one with it)(?: again)? until (?:you|it|he or she) ${OR_INITIATIVE}${FINISH}${REST}`, "i");
const MUST_IT = new RegExp(`^Once it uses this feature, it must finish a ${REST} before it can use it again`, "i");
/** A spell that may be cast without a slot now and then, as told after the spell itself was given. */
const FREE = new RegExp(`(?:^(?:Once|After) you cast [^.]*(?:can't (?:cast|do so)|must finish)[^.]*\\bagain\\b[^.]*until you ${FINISH}|^(?:Once|After) you cast [^.]*must finish a |regain the ability to (?:cast it|do so)[^.]*when you finish a |without (?:a|expending a) spell slot[^.]*must finish a )${REST}`, "i");
/** The feature as a whole rests, whatever it was used for: "After you cast either spell in this way, you can't use this feature again until..." */
const ALL_OF_IT = /can't use this (?:feature|trait|benefit) again/i;
const MUST = new RegExp(`you (?:must|have to|need to) finish a ${REST} before you can (?:use (?:it|this \\w+)|do so) again`, "i");
// Only later in a sentence: "At 10th level, ..." at its start is when the feature itself arrives
const LATER = /(?:[Ss]tarting at|when you reach|\bat) (?:\w+ )?(?:levels? \d+|\d+\w\w level)/;
const WORD: Record<string, number> = {once: 1, twice: 2, "two times": 2, "three times": 3, "four times": 4};

/** Whether this sentence states a limit or a save DC that the functions below turn into a number. */
export const readsNumber = (s: string): boolean => {
	if (LATER.test(s) && TIMES.test(s)) return false;
	// A regex that finds every match remembers where it stopped, so it is never asked with test(): the next text would be read from the middle
	return [DC_NEW, DC_OLD, DC_FLAT].some(r => s.search(r) >= 0) || COUNT.test(s) || TIMES.test(s) || (ONCE.test(s) && !/cast (?:that|it|the)/.test(s)) || MUST.test(s) || AGAIN.test(s) || MUST_IT.test(s);
};

function dcAbility (b: Build, o: Owner, phrase: string): Ability | null {
	if (/(?:ability|score) increased by this feat/.test(phrase)) return o.ability ?? null;
	const other = /spellcasting ability you chose for the (.+?) feat/.exec(phrase)?.[1];
	if (other) return b.abilityOf(other) ?? null;
	const spell = /for the (.+?) spell/.exec(phrase)?.[1]?.toLowerCase();
	if (spell) return b.spells.find(s => s.ent.name.toLowerCase() === spell && s.ability)?.ability ?? null;
	if (/spellcasting ability modifier/.test(phrase)) return b.castingAbility(o);
	const named = ABILITIES.filter(a => phrase.includes(ABILITY_NAME[a]));
	if (!named.length) return null;
	return named.reduce((best, a) => (b.mod(a) > b.mod(best) ? a : best));
}

export interface Uses { name: string; max: Num; back: string; /** The spells whose casting is limited by it. */ spells?: string[]; alone?: boolean }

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
		for (const m of bit.text.matchAll(DC_FLAT)) out.push({label: "Save DC", num: sum([{label: "Base", value: Number(m[1])}, {label: "Proficiency Bonus", value: b.pb}]), note: bit.head.at(-1)});
	}
	return out;
}

const title = (rest: string): string => (rest.toLowerCase() === "rest" ? "Short or Long Rest" : rest.replace(/\b(short|long|rests?)\b/gi, w => w[0].toUpperCase() + w.slice(1).toLowerCase()));
/** Whether the limit only comes with a later level than the feature itself: "At 17th level, you can use it twice". */
const later = (text: string, o: Owner): boolean => { const m = LATER.exec(text); return !!m && Number(/\d+/.exec(m[0])?.[0]) !== (o.ent.level ?? 0); };

/** Limited uses stated in the text. */
export function readUses (b: Build, o: Owner, entries: any[], src: Src, spells: string[] = []): Uses[] {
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
			const a = n[3] ? ABILITIES.find(x => ABILITY_NAME[x].toLowerCase() === n[3].toLowerCase())! : n[4] ? o.ability : null;
			if (n[4] && !a) continue;
			const max = a ? (least && b.mod(a) < 1 ? num(1, "At least one", src) : sum([b.modPart(a)]))
				: n[1] ? num(/half/i.test(n[1]) ? Math.floor(b.pb / 2) : b.pb * 2, `${/half/i.test(n[1]) ? "Half" : "Twice"} your Proficiency Bonus`, src) : b.pbNum();
			out.push({name, max, back: title(back), ...castsOf(bits, i, spells)});
			continue;
		}
		const fixed = TIMES.exec(bit.text);
		if (fixed && back && !later(bit.text, o)) { out.push({name, max: num(WORD[fixed[1].toLowerCase()], "Uses", src), back: title(back), ...castsOf(bits, i, spells)}); continue; }
		for (const s of sentences(bit.text)) {
			const m = ONCE.exec(s) ?? MUST.exec(s) ?? AGAIN.exec(s) ?? MUST_IT.exec(s);
			if (/\bcast\b/.test(s) && FREE.test(s) && !ALL_OF_IT.test(s)) continue;
			// "can't cast that spell in this way again" is a free casting, already counted with the spell
			if (!m || m.length > 2 && /cast (?:that|it|the) ?(?:spell)?|do so in this way/.test(m[1])) continue;
			if (later(bit.text, o)) continue;
			// The arcanum is a spell of its own, and that spell carries the count
			if (/\byour arcanum spell once\b/.test(bit.text)) continue;
			const rest = title(m.at(-1)!);
			if (!out.some(x => x.name === name)) out.push({name, max: num(1, "Uses", src), back: /roll Initiative/i.test(s) ? `roll of Initiative, or ${rest}` : rest, ...(!/\bmodif(?:y|ied)\b/i.test(s) && castsOf(bits, i, spells))});
		}
	}
	return out;
}

/** When a spell this feature gives can be cast without a slot, and how long until it can be again. */
export function readFree (entries: any[]): string | null {
	for (const bit of textBits(entries)) for (const s of sentences(bit.text)) { const m = FREE.exec(s); if (m && !ALL_OF_IT.test(s)) return title(m[1]); }
	return null;
}
