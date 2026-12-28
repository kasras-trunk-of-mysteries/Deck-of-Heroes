// Finds sentences that change the character for good and that nothing in the app carries out.
// Used twice: by the audit, and on the sheet itself, where they are shown to the player in the book's words.
import type {Ent} from "../loader/copy.ts";
import type {Rule} from "../derive/build.ts";
import {readable} from "../derive/readers.ts";
import {readsNumber} from "../derive/autonumbers.ts";
import {fingerprint, said, type Said} from "../text.ts";
import {fieldSentence} from "./covered.ts";
import {IN_PLAY} from "./inplay.ts";
import {READ} from "./read.ts";
import {soundsPermanent} from "./scope.ts";
import type {Db} from "../loader/load.ts";

/** Wordings that only matter while playing: something happens, the player decides in the moment, or it wears off. */
const MOMENT = [
	/^(?:When|Whenever|If|Once|Once per turn|Once on each|On (?:a|your|each|subsequent)|Immediately|At the (?:start|end)|During|Each time|After|Before|Until|Otherwise|Alternatively|As an? (?:Bonus Action|bonus action|Reaction|reaction|action|Magic action|Utilize action|Study action))\b/,
	/^(?:In addition|Additionally|Moreover|Finally|Also|At \d+\w\w level|From \d+\w\w level|Starting at \d+\w\w level|Beginning at \d+\w\w level),? (?:when|whenever|if|as an?|once|while|on|at the|anyone|immediately|the first time)\b/,
	/\b(?:rolls? (?:a|the|that|half|1?d\d)|the number (?:you )?roll\w*|the roll's total|equal to the (?:total|roll|number|damage)|on a failed save|the triggering|this damage|the damage dealt|spend(?:ing)? \d|you (?:can|may) expend|you cast|you deal|dealt by|your next turn|end of the turn|this turn|per turn|before the)\b/i,
	/^You (?:then|must|also regain|regain|deal|take|lose|shed|make this|make a|manifest|project|conjure|roll|touch|appear|sense|immediately|temporarily|perform|summon)\b/,
	/^While (?!you (?:aren't|are not|are|'re)? ?(?:wearing|wielding|unarmored|not wearing)|wearing|not wearing|unarmored)/,
	/^(?:The|A|An|Any|Each|Every|That|This|These|Those|Its?|They|Your) (?:target|creature|creatures|spirit|beast|area|effect|illusion|damage|attack|spell|die|ally|allies|enemy|object|attacker|weapon|light|sphere|wall|saving throw|save|affected|chosen|summoned|marked|hit|roll|charmed|frightened|image|duplicate|corpse|undead|zombie|companion|steed|hand|cloud|aura|bonus|magic|transformation|healing)\b/,
	/^You can (?:use|take|choose|expend|spend|cause|make|move|end|teleport|force|see|target|also use|also expend|have|do|repeat|dismiss|command|affect|only|create|hurl|touch|summon|communicate|try|attempt|then|so|invoke|activate|conjure|magically|immediately|instead|gain)\b/,
	/\b(?:Bonus Action|bonus action|Reaction|Magic action|as an action|as a reaction|your reaction|saving throw or|must (?:succeed|make)|[Tt]emporary [Hh]it [Pp]oints)\b/,
	/\buntil (?:the (?:start|end) of|your next|you (?:finish|are|roll|use|end|dismiss|die|drop|lose|stop|cast)|it|the (?:spell|effect|creature|target|next|duration))/,
	/\bfor (?:1|10|one|ten|up to|the next|the duration) ?(?:minutes?|hours?|rounds?|days?)?\b/,
];
/** Always true, but with no number, choice or proficiency behind it. The sentence itself is the rule, and it stands on the card in full. */
const NO_NUMBER = [
	/\b(?:doesn't|don't|no longer|isn't|aren't) (?:impose|provoke|costs?|require|need|slow|gain Exhaustion|suffer|reduced)\b/i, /\bignores? (?:\w+ )?(?:Resistance|half cover|difficult|the Loading|all class|the verbal|cover|the bonus)\b/i, /\bcosts? you (?:no extra|only)\b/i, /\bprovoke an? opportunity attack/i,
	/\b(?:telepath\w*|mimic|don't need to share a language|hold your breath|breathe (?:underwater|air|normally)|aged? magically|ages? only|visibly aging|can't put you to sleep|need food|sleep)\b/i,
	/\b(?:count as magical|counts as magical|considered magical)\b/i, /\b(?:sunlight|direct light|dim light)\b.*\b(?:Disadvantage|disadvantage)\b|\b(?:Disadvantage|disadvantage)\b.*\bsunlight\b/, /\b(?:climb|move) (?:along|up,|across)\b/i, /\bgrasp|\bcarry it\b/,
	/^(?:You|Other creatures|Creatures|Attack rolls|Opportunity attacks|No attack roll|Enemies)\b.*\b(?:Disadvantage|Advantage|advantage|disadvantage)\b.*\b(?:against you|against them|against any|opportunity attacks?|Opportunity Attacks?|attack rolls? (?:against|while|made|you make)|attack rolls)\b/i,
	/\bopportunity attacks? against you\b/i, /\b(?:gain|give yourself) Heroic Inspiration\b/, /\b(?:in the aura|in your Aura|while in the (?:area|aura)|within the (?:sphere|cube|aura)|half cover while)\b/i, /\b(?:the (?:drake|beast|familiar|cannon|defender|companion|homunculus|spirit|hound|servant|steed|echo|vessel|tentacle|spirits|creation|sword|spores))(?:'s)?\b/i, /\byour (?:primal beast|steel defender|companion|drake|familiar|spirit)\b/i,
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
	/^At \d+\w\w level, (?:when you adopt this path, )?you (?:gain a magical benefit|choose a totem spirit)/, /^(?:For (?:example|instance)|As such|However, if you try)\b/, /^The information below details how/, /^The [\w' ]+ table shows (?:how many spell slots|when you learn|the number|the cost)/, /^Consult the table/,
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
	/\byou (?:thereafter |therefore )?always have (?:the (?:listed )?spells?|certain spells)\b/i, /\brecommended if you have proficiency\b/, /^(?:You (?:have a pool of healing power|gain the (?:might|eyesight|hunting)|have been exposed)|The model you choose|To gain this benefit|This feature replaces|You have dedicated yourself|Whenever you reach a level in this class that grants|At your option|Such an|Here are)\b/, /^(?:Your (?:oath|prowess|connection|magic)|The magic)\b.*\bcertain spells\b/, /\bas shown (?:in|on) the .* table\b/, /^You (?:also )?learn an? additional spells?\b.*\btable\b/, /^You gain (?:\w+ )?(?:oath|oathbreaker) spells\b/, /\baccess to (?:the spells|circle spells|some spells)\b/, /^Once you gain (?:access to )?an? /,
	/doesn't count against (?:the|your) number of/, /\bdon't count against the number of/,
];

/** Things the sheet counts. A sentence that mentions one of them is never settled by its wording alone: someone has to have read it. */
const COUNTED = [
	/\b(?:learn|know|speak)\b.*\b(?:language|cantrip|spell|plan|invocation|maneuver|discipline|infusion|rune|metamagic|draconic|option)/i, /\badd(?:s|ed|ing)? (?:your|half|twice|double|\d|its|the)|bonus equal|[+]\d|\bbonus to\b/i,
	/proficien|expertise/i, /resistance|immun|vulnerab/i, /\bspeeds?\b/i, /hit point maximum|armor class|\bAC\b/i, /\badditional\b|\bincreases? (?:by|to)|\bincreased\b|\btwice\b|\bmaximum\b/i,
	/\bof your choice|\bchoose\b/i, /\badvantage\b/i, /darkvision|blindsight|truesight|tremorsense|telepath/i, /\binstead of\b|\bcan use your\b|\buse your\b/i,
];

/** How read.ts names a sentence: always together with the entry it stands in. The same words can be a moment in one place and a lasting rule in another,
 * such as "You gain blindsight out to 10 feet." Once they were known by their words alone, and rules went missing that way. */
export const readKey = (e: Ent, sentence: string): string => {
	const uid = e._versionBase ? `${e._versionBase.name}|${e._versionBase.source}`.toLowerCase() : e._uid.split("#")[0];
	return fingerprint(`${e._kind}:${uid} ${sentence}` as unknown as Ent).slice(0, 10);
};
const counted = (t: string): number => COUNTED.filter(r => r.test(t)).length;
/** "You learn a cantrip, and you gain Resistance": a sentence with a second promise, which what settles the first says nothing about. */
const second = (t: string): boolean => /\band\b|;/.test(t) && counted(t) > 1;
/** What is left of a sentence once the quoted parts are taken out. */
const beyond = (t: string, quotes: string[]): string => quotes.some(q => q.includes(t)) ? "" : [...quotes].sort((a, b) => b.length - a.length).reduce((rest, q) => rest.replace(q, " "), t);

/** The reasons that rest on a wording pattern alone. */
const PLAYED = "in play", QUOTED = "hand-written", FIELD = "field", NUMBER = "number", SWAP = "swap";
const BARE = "says nothing lasting", MOMENTARY = "only while playing", EXPLAINED = "explains", NUMBERLESS = "no number";
const BY_WORDING = new Set([BARE, MOMENTARY, EXPLAINED, NUMBERLESS, PLAYED, SWAP]);

export class Ledger {
	private quotes = new Map<string, string[]>();
	private twins = new Map<string, string[]>();
	private swaps: string[] = [];
	private seen = new WeakMap<object, Map<string, string[]>>();
	/** Notes in inplay.ts that matched something, so the audit can find stale ones. */
	used = new Set<string>();
	/** The sentences only read.ts settles. */
	known = new Set<string>();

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
			...(e._kind === "classFeature" ? this.twins.get(uid.split("|").slice(0, 3).join("|")) ?? [] : [])];
	}
	/** Why a sentence needs no attention, or nothing if it does. */
	settled (e: Ent, s: Said, quotes: string[], read: Set<string>, db?: Db): string | null {
		const why = this.reason(e, s, quotes, read, db);
		const doubtful = !why || (BY_WORDING.has(why) ? counted(s.full) > 0 : why === QUOTED ? counted(beyond(s.full, quotes)) > 0 : (why === FIELD || why === NUMBER) && second(s.full));
		if (!doubtful) return why;
		const key = readKey(e, s.full);
		if (READ.has(key)) { this.known.add(key); return "read"; }
		return null;
	}
	private reason (e: Ent, s: Said, quotes: string[], read: Set<string>, db?: Db): string | null {
		const t = s.full;
		if (quotes.some(q => t.includes(q) || q.includes(t))) return QUOTED;
		if (read.has(t)) return "read";
		if (fieldSentence(e, s.text, db) || fieldSentence(e, t, db)) return FIELD;
		if (readsNumber(t)) return NUMBER;
		if (this.swaps.some(q => t.includes(q) || q.includes(t))) return SWAP;
		const note = IN_PLAY.find(([q]) => t.includes(q));
		if (note) { this.used.add(note[0]); return PLAYED; }
		if (!soundsPermanent(t)) return BARE;
		if (EXPLAINS.some(r => r.test(s.text))) return EXPLAINED;
		if (NO_NUMBER.some(r => r.test(t)) && !/\b(?:you|You) (?:also )?(?:gain|have) (?:proficiency|resistance|immunity|expertise|an? (?:\w+ )?speed)\b/i.test(t)) return NUMBERLESS;
		if (!FOR_GOOD.test(t) && (MOMENT.some(r => r.test(s.text)) || MOMENT.slice(5).some(r => r.test(s.intro)) || s.passing && !/^You (?:gain|have|learn|know) (?:proficiency|training|expertise)/i.test(s.text))) return MOMENTARY;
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
