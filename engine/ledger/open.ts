// Finds sentences that change the character for good and that nothing in the app carries out.
// Used twice: by the audit, and on the sheet itself, where they are shown to the player in the book's words.
import type {Ent} from "../loader/copy.ts";
import type {Rule} from "../derive/build.ts";
import {readable} from "../derive/readers.ts";
import {readsNumber} from "../derive/autonumbers.ts";
import {said, type Said} from "../text.ts";
import {fieldSentence} from "./covered.ts";
import {IN_PLAY} from "./inplay.ts";
import {soundsPermanent} from "./scope.ts";
import type {Db} from "../loader/load.ts";

/** Wordings that only matter while playing: something happens, the player decides in the moment, or it wears off. */
const MOMENT = [
	/^(?:When|Whenever|If|Once|Once per turn|Once on each|On (?:a|your|each|subsequent)|Immediately|At the (?:start|end)|During|Each time|After|Before|Until|Otherwise|Alternatively|As an? (?:Bonus Action|bonus action|Reaction|reaction|action|Magic action|Utilize action|Study action))\b/,
	/^(?:In addition|Additionally|Moreover|Finally|Also), (?:when|whenever|if|as an?|once|while|on|at the)\b/,
	/^While (?!you (?:aren't|are not|are|'re)? ?(?:wearing|wielding|unarmored|not wearing)|wearing|not wearing|unarmored)/,
	/^(?:The|A|An|Any|Each|Every|That|This|These|Those|Its?|They|Your) (?:target|creature|creatures|spirit|beast|area|effect|illusion|damage|attack|spell|die|ally|allies|enemy|object|attacker|weapon|light|sphere|wall|saving throw|save|affected|chosen|summoned|marked|hit|roll|charmed|frightened|image|duplicate|corpse|undead|zombie|companion|steed|hand|cloud|aura|bonus|magic|transformation|healing)\b/,
	/^You can (?:use|take|choose|expend|spend|cause|make|move|end|teleport|force|see|target|also use|also expend|have|do|repeat|dismiss|command|affect|only|create|hurl|touch|summon|communicate|try|attempt|then|so|invoke|activate|conjure|magically|immediately|instead|gain)\b/,
	/\b(?:Bonus Action|bonus action|Reaction|Magic action|as an action|as a reaction|your reaction|saving throw or|must (?:succeed|make)|[Tt]emporary [Hh]it [Pp]oints)\b/,
	/\buntil (?:the (?:start|end) of|your next|you (?:finish|are|roll|use|end|dismiss|die|drop|lose|stop|cast)|it|the (?:spell|effect|creature|target|next|duration))/,
	/\bfor (?:1|10|one|ten|up to|the next|the duration) ?(?:minutes?|hours?|rounds?|days?)?\b/,
];
/** These begin like a moment in play but settle something for good. */
const FOR_GOOD = /^(?:If you already|If you have (?:proficiency|that)|Whenever you gain a|When you gain a|Each time you gain|At (?:\d+\w\w|character) level|When you reach)|\b(?:in this class|gain (?:a|an) level|hit point maximum increases|Hit Point maximum increases)\b/;
/** Sentences that explain, introduce, give an example, or repeat what a table or the next sentence says. */
const AB = "(?:Strength|Dexterity|Constitution|Intelligence|Wisdom|Charisma)";
const EXPLAINS = [
	new RegExp("^(?:Your spellcasting ability for (?:this|these|it).* is |)" + AB + "(?:, " + AB + ",?)*(?:,? or " + AB + ")?(?: is your spellcasting ability for |\\b.*choose when you)"),
	/^Your spellcasting ability for (?:this|these|the|it)\b/,
	/^You regain (?:all|one|any)(?: of)?(?: your| the| its)? ?(?:expended|spent) (?:uses?|slots|spell slots|Pact Magic)/, /^(?:These|The chosen|Each of these|This|The|They|It|For you, these) (?:spells?|cantrips?)?,? ?(?:cantrips )?(?:counts?|are|is|doesn't) /, /\bfollowing (?:\w+ )?(?:benefits?|options?|features?|effects?|traits?|ways|properties|techniques|spells)\b.*[:.]$/,
	/^You gain the following\b/, /^See (?:the|chapter|this|its)\b/, /^You must finish a\b/, /^You can't use (?:it|this \w+) (?:again|if|when)/,
	/^(?:For (?:example|instance)|As such|However, if you try)\b/, /^The information below details how/, /^The [\w' ]+ table shows (?:how many spell slots|when you learn|the number|the cost)/, /^Consult the table/,
	/^The number of spells on your list increases as you gain/, /^In addition, you use your \w+ modifier when setting the saving throw DC for/, /^You use your \w+ modifier when setting/,
	/^You (?:can cast an? [\w ]+ spell as a ritual if|can cast any \w+ spell you know as a ritual|prepare the list of|don't need to have the spell prepared|needn't have the spell)/, /^Each of these spells must be\b/, /^The (?:chosen )?spells? must be of a level/, /^The new spell must be\b/, /^A spell you choose must be\b/,
	/^You (?:can|also can) (?:also )?cast (?:it|this spell|the spell|these spells|those spells|either spell|either of those spells|either of these spells|each of these spells|the spells|this trait) (?:using|with) (?:any )?spell slots/, /^You can also cast (?:these|either|it|the spells?|this)\b.*\bspell slots?\b/, /^With this trait, you can also cast/,
	// "You have learned to untangle and reshape the fabric of reality..."
	/^(?:By (?:\d+\w+ level|then), )?[Yy]ou(?:'ve| have)? (?:learn(?:ed)?|mastered|developed|honed|discovered|acquired|refined|trained|practiced|unearthed|formed|manifested|absorbed|reached|achieved|become|plundered|studied|received|spent|invented|gained)\b(?!.*\b(?:cantrip|language|proficien|expertise|advantage|resistance|immunity|\d))/,
	/^You (?:also )?(?:gain|acquire|have) (?:the ability|an? (?:uncanny|superior|modicum|potent|limited|mind|knack|marvelous|mystical|special|mysterious)|mastery|greater control|new mastery|preternatural|inexplicable|extra resilience|martial training|superior vision|a talent)\b(?!.*\b(?:\d+ feet|cantrip|proficien))/,
	/^You (?:also )?(?:learn|know) (?:how|to|new ways|intricate|magical (?:theory|disciplines)|more|the secret)\b(?!.*speak, read)/,
	/^(?:Your|The) (?:training|study|studies|bond|connection|link|magic|body|soul|charm|instincts|spellbook's|martial arts technique|combat training|mastery|pact|patron|link|focus|physical|psionic|divine|ties|presence)\b(?!.*\b(?:proficien|advantage|resistance|immunity|bonus|speed|\d+ feet))/i,
	/^(?:As an? (?:student|artificer|Demon Hunter)|Through|Though|Although|Over the|Using|In battle|In the course|To (?:observers|many|determine)|Thanks to your \w+(?: \w+)?, you have superior vision|Accustomed to|Because your|Instead,? (?:you|they|the|their)|Rather than|Others?|Many|Some|Most|Certain|Even though|Does|Do you|Are)\b(?!.*\b(?:you gain|proficien|resistance))/,
	/^You (?:are|were) (?:a|an|the|now|blessed|haunted|encased|exceptionally|uncommonly|expert|skilled|naturally|part of|particularly|moved|surrounded|considered)\b(?!.*(?:proficien|immune|resistan|count))/,
	/\b(?:Player's Handbook|Dungeon Master's Guide|Monster Manual|your Dungeon Master|the DM|DM's)\b(?!.*\b(?:languages?|gain|learn|proficien\w+|resist\w+)\b)/, /\bstat block\b/,
	/^(?:You|Your)\b[^.]*\b(?:choose|determine|your choice)\b[^.]*\b(?:appearance|coloration|looks?|shape|whether it|specific)\b/,
	/\byou (?:thereafter )?always have (?:the (?:listed )?spells?|certain spells)\b/, /^(?:Your (?:oath|prowess|connection|magic)|The magic)\b.*\bcertain spells\b/, /\bas shown (?:in|on) the .* table\b/, /^You (?:also )?learn an? additional spells?\b.*\btable\b/, /^You gain (?:\w+ )?(?:oath|oathbreaker) spells\b/, /\baccess to (?:the spells|circle spells|some spells)\b/, /^Once you gain (?:access to )?an? /,
	/doesn't count against (?:the|your) number of/, /\bdon't count against the number of/,
];

export class Ledger {
	private quotes = new Map<string, string[]>();
	private twins = new Map<string, string[]>();
	private swaps: string[] = [];
	private seen = new WeakMap<object, Map<string, string[]>>();
	/** Notes in inplay.ts that matched something, so the audit can find stale ones. */
	used = new Set<string>();

	constructor (rules: Iterable<Rule>) {
		for (const r of rules) {
			const own = [...r.quotes, ...Object.values(r.swaps ?? {}).map(s => s.quote)];
			this.swaps.push(...Object.values(r.swaps ?? {}).map(s => s.quote));
			const key = `${r.kind}:${r.uid.split("#")[0]}`;
			this.quotes.set(key, [...(this.quotes.get(key) ?? []), ...own]);
			// The same class feature is printed again at each level where it improves
			if (r.kind === "classFeature") { const t = r.uid.split("|").slice(0, 3).join("|"); this.twins.set(t, [...(this.twins.get(t) ?? []), ...own]); }
		}
	}
	quotesFor (e: Ent): string[] {
		const uid = e._uid.split("#")[0];
		const base = e._versionBase ? `${e._versionBase.name}|${e._versionBase.source}`.toLowerCase() : "";
		return [...(this.quotes.get(`${e._kind}:${uid}`) ?? []), ...(base ? this.quotes.get(`${e._kind}:${base}`) ?? [] : []),
			...(e._kind === "classFeature" ? this.twins.get(uid.split("|").slice(0, 3).join("|")) ?? [] : []), ...this.swaps];
	}
	/** Why a sentence needs no attention, or nothing if it does. */
	settled (e: Ent, s: Said, quotes: string[], read: Set<string>, db?: Db): string | null {
		const t = s.full;
		if (!soundsPermanent(t)) return "says nothing lasting";
		if (quotes.some(q => t.includes(q) || q.includes(t))) return "hand-written";
		if (read.has(t)) return "read";
		if (fieldSentence(e, s.text, db) || fieldSentence(e, t, db)) return "field";
		if (readsNumber(t)) return "number";
		const note = IN_PLAY.find(([q]) => t.includes(q));
		if (note) { this.used.add(note[0]); return "in play"; }
		if (EXPLAINS.some(r => r.test(s.text))) return "explains";
		if (!FOR_GOOD.test(t) && (MOMENT.some(r => r.test(s.text)) || MOMENT.slice(5).some(r => r.test(s.intro)) || s.passing && !/^You (?:gain|have|learn|know) (?:proficiency|training|expertise)/i.test(s.text))) return "in play";
		return null;
	}
	open (e: Ent, entries: any, b: {db: Db; coreSource: string}): string[] {
		const by = this.seen.get(e) ?? new Map<string, string[]>();
		this.seen.set(e, by);
		const had = by.get(b.coreSource);
		if (had) return had;
		const quotes = this.quotesFor(e);
		const read = new Set(readable(e, entries, b).map(r => r.s.full));
		const out = said(entries).filter(s => !this.settled(e, s, quotes, read, b.db)).map(s => s.full);
		by.set(b.coreSource, out);
		return out;
	}
}
