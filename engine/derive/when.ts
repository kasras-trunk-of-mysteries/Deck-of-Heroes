// Reads from a sentence when it lets its owner act: as an action, a Bonus Action, a Reaction, or for free along with something else.
// Only wordings that say so are sorted. Everything else that offers something is handed to the reader as "check the text".
import {said} from "../text.ts";

export type When = "action" | "bonus" | "reaction" | "free" | "check";
export interface Placed { when: When; /** The named part of the entry it stands under. */ head: string; /** The sentence that says so, as printed. */ text: string }

const KIND = "(?:magic|utilize|attack|search|study|influence|help|dash|dodge|disengage|hide|ready|cast a spell|use an object)";
const TAKES = "(?:as|with|use|uses?|using|take|taking|spend|spending|or|requires?|is|of|by)";
const COST: [When, RegExp][] = [
	["bonus", new RegExp(`\\b${TAKES} (?:a|1|your|this|the same|another) bonus action\\b|\\byour bonus action\\b`, "i")],
	["reaction", new RegExp(`\\b${TAKES} (?:a|1|your|this|the same|a special) reaction\\b|\\byour reaction\\b`, "i")],
	["action", new RegExp(`\\b(?:as|with|use|using|take|taking|spend|spending|requires?) (?:an|1|your|this|the same|another) action\\b|\\b(?:as|take|taking|use|using) an? ${KIND} action\\b|\\brequires your action\\b|\\byou (?:can|may) (?:also )?(?:take|use) the ${KIND} action\\b`, "i")],
];
/** Named, but not spent: "can't take Reactions", "no action required", "without using your action". */
const NOT = /\b(?:can't|cannot|can not|no longer|don't|doesn't|not|without|instead of|except|only|rather than)\b[^.,;]{0,40}$/i;
/** Who acts: "you can", "the target must", "an ally of your choice can". The last one named before the price is the one who pays it. */
const WHO = /\b(you|it|they|he or she|creatures?|targets?|all(?:y|ies)|beasts?|persons?|enem(?:y|ies)|familiars?|companions?|servants?|holder|bearer|wielder|wearer|attacker|user|characters?|drake|hound|spirit|steed|cannon|defender|vestige|echo|item|weapon|one|someone|anyone|warrior|monsters?|members?|dragon|homunculus|construct|undead|skeleton|zombie|devil|demon|fiend|elemental|humanoid)(?: of your choice)?(?: (?:within|in|that|who|touching|wearing|holding|carrying|affected|summoned|under|bonded)\b[^,;.]{0,60}?)? (?:can|may|must|could|has to|have to|takes|uses|spends)\b/gi;
const byOther = (before: string): boolean => { const last = [...before.matchAll(WHO)].at(-1); return !!last && !/^you/i.test(last[1]); };
/** Ending something early isn't what it is for. */
const ENDING = /\buntil (?:you|it)\b[^.;,]*$|\b(?:when|if|or|and) you (?:choose to )?(?:end|dismiss|sever|stop)\b[^.;,]*$|\bwhen you $/i;
const ENDS = /\b(?:end|ends|dismiss|dismisses)\b[^.]*\(?no action/i;
/** Things that happen between fights, not during a turn. */
const OUTSIDE = /\b(?:finish(?:es)? (?:a|an|your|any|each|the)?[^.,]{0,12}?(?:short|long)?[^.,]{0,12}?rest|(?:short|long) rests?, you|during (?:a|your|the|each) (?:short|long) rest|(?:gain|reach|take|attain)(?: a| another| your)?(?: \w+)?(?: \w+)? level|when you (?:choose|select|gain|learn|take|adopt) this|(?:when(?:ever)?|each time) you learn (?:a |an |the |new )|create your character|starting equipment|downtime|workday)\b/i;
const NOW = /\bno (?:additional |extra )?action (?:is )?(?:required|needed)|\bdoesn't require an? (?:additional |extra )?action\b|\b(?:once|one time|one creature|one of your attacks|only once|twice) (?:per|on each of your|on each|each|in each|every|on a) turns?\b|\bon (?:each of )?your turns?, you can take one additional action\b/i;
/** Something that happens in play and lets the owner answer it at once. */
const TRIGGER = /^(?:When(?:ever)?|If|Immediately (?:after|before|when|following)|(?:Right |Just )?(?:After|Before)|Each time|Every time|The first time|Once|As part of|On (?:each of )?your turns?|At the (?:start|end|beginning) of (?:each of )?your turns?|While|During your turns?)\b[^.]*?\b(?:hits?|miss(?:es)?|attack(?:s|ed)?|damage[ds]?|rolls?|casts?|casting|turns?|drops?|reduces?|reduced|mov(?:e|es|ed|ing)|saving throws?|saves?|checks?|critical|rag(?:e|ing)|initiative|fails?|succeeds?|deals?|dies|dying|jump|fall|teleport|grapple[ds]?|kills?|action|reaction|expend|heals?|restores?|regains?)\b[^.]*?,? (?:and |then )?you (?:can|may)\b(?!'t| (?:only|no longer))/i;
const OFFER = /(?<!\bonly )\byou (?:can|may)\b(?!'t|not| (?:(?:\w+ )?only|(?:still |also )?use a shield|no longer|see|hear|breathe|speak|read|understand|choose (?:one|two|a|this|from)|use (?:\w+ ){1,3}(?:once|twice|three times)|have up to|take this feat|attune|increase (?:one|your|two)|prepare|hold your breath|replace one of the (?:spells|cantrips)|also (?:speak|read|breathe|choose)))|\byour? (?:choice|option)\b.*\bexpend\b/i;
/** The spells themselves are listed with their casting times, and Extra Attack is part of every attack. */
const ELSEWHERE = /\b(?:cast|casting)\b[^.]*\b(?:without (?:expending|using|a)|once|again|at will|using (?:any|your|a|the) spell|with this (?:trait|feature|feat|benefit)|prepared)\b|\battack (?:twice|two times|three times|four times)\b|\b(?:twice|three times|four times), instead of once\b/i;

/** When this one sentence lets its owner act. \`null\`: it doesn't offer anything to do. */
export function whenOf (s: string): When | null {
	// "When you use your action to cast a spell, you can ... as a Bonus Action": what comes first is the occasion, not the price
	const lead = /^(?:When(?:ever)?|If|Immediately (?:after|before)|After|Before|Once|While|Each time)\b[^,]*,\s*/i.exec(s)?.[0] ?? "";
	for (const part of lead ? [s.slice(lead.length), s] : [s]) {
		for (const [when, re] of COST) {
			const all = new RegExp(re, "gi");
			for (const m of part.matchAll(all)) {
				const before = part.slice(0, m.index), after = part.slice(m.index + m[0].length);
				if (NOT.test(before) || ENDING.test(before) || byOther(before)) continue;
				// "As a Bonus Action, the creature can..."
				if (/^\s*,\s*(?:an?|the|each|any|that|one|its?|they|another) /i.test(after) && !/\byou (?:can|may|regain|gain|move|make|take|cause)\b/i.test(after)) continue;
				if (part === s && lead && m.index < lead.length) {
					// The occasion alone names the action. Swapping an attack is still part of it, anything else comes on top for free
					if (!/\byou (?:can|may)\b/i.test(s.slice(lead.length))) return null;
					return /\b(?:replace|forgo|in place of|instead of)\b[^.]*\battacks?\b/i.test(s) && /\bAttack action\b/i.test(lead) ? "action" : "free";
				}
				return when;
			}
		}
	}
	if (/\btake the Attack action\b/i.test(s) && /\b(?:replace|forgo|in place of)\b[^.]*\battacks?\b|\bone of (?:your|the) attacks\b/i.test(s) && /\byou can\b/i.test(s)) return "action";
	if (ELSEWHERE.test(s)) return null;
	if (OUTSIDE.test(s)) return null;
	if (ENDS.test(s)) return null;
	if (NOW.test(s) && /\byou(?:r)?\b/i.test(s)) return "free";
	if (TRIGGER.test(s)) return "free";
	return OFFER.test(s) ? "check" : null;
}

/** "Starting at 7th level, " says when the feature came, not when it is used. */
const LEVEL = /^(?:(?:Starting|Beginning) (?:at|when)|At|By|Also(?: starting)? at|Upon reaching|When you (?:reach|adopt|choose|take|join|enter|swear|select) (?!the\b))[^,]*\b(?:levels?|this \w+|\d+(?:st|nd|rd|th))\b[^,]*, (?:and )?(\w)/;

/** Everything an entry lets its owner do, each once per named part and kind of action. What only comes with a later level is left out. */
export function readWhen (entries: any, level = 20): Placed[] {
	const out: Placed[] = [];
	const all = said(entries).filter(s => s.from <= level).map(s => ({when: whenOf(s.full.replace(LEVEL, (_, c: string) => c.toUpperCase())), head: s.head.split(" > ").at(-1) ?? "", text: s.full}));
	for (const s of all) {
		if (!s.when || s.when === "check") continue;
		if (!out.some(o => o.when === s.when && o.head === s.head)) out.push(s as Placed);
	}
	// Only what has no clear place at all is left to the reader. A part that was sorted explains itself
	const sorted = out.length > 0;
	for (const s of all) if (s.when === "check" && !(sorted && !s.head) && !out.some(o => o.head === s.head)) out.push(s as Placed);
	return out;
}
