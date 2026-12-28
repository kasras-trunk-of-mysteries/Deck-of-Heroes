// Reads what a magic item does for whoever wears, holds or is attuned to it, from the item's own sentences.
// The data has fields for some of it, but a field never says "only against ranged attacks" or "only while you wear no armor", so the sentence decides.
// As with every other reader, a sentence is understood from its first word to its full stop, or it stays open for a hand-written rule in rules/items.ts.
import type {Ent} from "../loader/copy.ts";
import {ABILITIES, ABILITY_NAME, cap, signed, sum, type Ability, type Extra} from "../model.ts";
import {said, type Said} from "../text.ts";
import {SKILLS, type Build, type Owner} from "./build.ts";
import {hooksOf} from "./derive.ts";
import {conditionsIn, damageIn, list, readOne, training} from "./readers.ts";
import {DAMAGE, isArmor, isShield, isWeapon} from "./combat.ts";
import {keyOf, plusOf} from "./magic.ts";

/** One thing a sentence does. */
export interface Effect {
	/** In a few words, for the checks and for reading them all side by side. */
	says: string;
	/** The data field that would do the same. The sentence takes its place. */
	field?: string;
	/** Scores and training with the item itself count before anyone can say which armor is worn. */
	early?: boolean;
	run (b: Build, o: Owner, i: Ent): void;
}
export interface ItemLine { s: Said; effects: Effect[] | null; /** Stands behind something the player does first, so it isn't read by itself. */ doubt?: boolean }

type Reads = Pick<Build, "db" | "coreSource">;
const AB = "(?:Strength|Dexterity|Constitution|Intelligence|Wisdom|Charisma)", ABS = `${AB}(?:(?:, (?:and |or )?| and | or )${AB})*`;
const abilityOf = (name: string): Ability => ABILITIES.find(a => ABILITY_NAME[a] === cap(name.toLowerCase()))!;
const abilitiesIn = (s: string): Ability[] => [...s.matchAll(new RegExp(AB, "gi"))].map(m => abilityOf(m[0]));
const upper = (s: string): string => s && s[0].toUpperCase() + s.slice(1);

// ---------------------------------------------------------------- what a bonus, advantage or disadvantage is for

/** Where on the sheet something belongs, and the book's own words for it. */
interface Goal { at: string[]; words: string; /** What only this one of several is about. */ only?: string }
const skillGoal = (m: RegExpExecArray): string[] | null => { const l = [...m[0].matchAll(/\(([^)]+)\)/g)].flatMap(x => list(x[1])).map(x => x.toLowerCase()); return l.length && l.every(x => x in SKILLS) ? l.map(x => `skill:${x}`) : null; };
const GOALS: [RegExp, (m: RegExpExecArray) => string[] | null][] = [
	[new RegExp(`^(?:an? |any |all |every |the |your )?${AB} \\([\\w' ,]+\\)(?:(?:, (?:and |or )?| and | or )(?:${AB} )?\\([\\w' ,]+\\))* (?:ability )?checks?\\b`, "i"), skillGoal],
	[new RegExp(`^(?:an? |any |all |your )?(${ABS}) (?:ability )?checks?\\b`, "i"), m => abilitiesIn(m[1]).map(a => `check:${a}`)],
	[/^(?:an? |any |all |your )?ability checks?\b/i, () => ["checks"]],
	[/^(?:any |all |your )?death saving throws\b/i, () => ["death"]],
	[new RegExp(`^(?:any |all |your )?(${ABS}) saving throws?\\b`, "i"), m => abilitiesIn(m[1]).map(a => `save:${a}`)],
	[/^(?:any |all |your )?saving throws?\b/i, () => ["saves"]],
	[/^(?:your )?(?:initiative(?: rolls?)?|rolls for initiative)\b/i, () => ["initiative"]],
	[/^(?:any |all |your |the )?(?:melee |ranged )?(?:weapon |spell )?attack rolls?\b/i, () => ["attack"]],
	[/^(?:your )?(?:AC|Armor Class)\b/i, () => ["ac"]],
];
/** "Dexterity (Stealth) checks and on saving throws against spells": what it is for, and what comes after. Nothing if any word of it is strange. */
function goals (t: string): {goals: Goal[]; rest: string} | null {
	const out: Goal[] = [];
	for (let s = t; ;) {
		const hit = GOALS.map(([re, at]) => ({m: re.exec(s), at})).find(x => x.m);
		const at = hit?.at(hit.m!);
		if (!hit || !at) return null;
		out.push({at, words: hit.m![0]});
		s = s.slice(hit.m![0].length);
		const more = /^(?:,? and |, | or )(?:on |to )?(?:your )?/i.exec(s);
		if (more && GOALS.some(([re]) => re.test(s.slice(more[0].length)))) { if (/ (?:on|to) $/i.test(more[0])) out.at(-1)!.only = ""; s = s.slice(more[0].length); continue; }
		// "checks made to interact with good creatures and Charisma (Intimidation) checks made to interact with evil ones"
		const own = /^ ((?:made|you make|that|to) .+?)(?:,? and |, )(?:on |to )?(?=(?:any |all )?(?:Strength|Dexterity|Constitution|Intelligence|Wisdom|Charisma|saving|initiative|ability)\b)/i.exec(s);
		if (own && GOALS.some(([re]) => re.test(s.slice(own[0].length)))) { out.at(-1)!.only = own[1]; s = s.slice(own[0].length); continue; }
		// A second rule hidden behind the first is never swallowed as if it were a condition
		if (/(?:,| and|;) (?:(?:it|this) \w+s\b|you\b|your\b|it\b|resistance|immunity|advantage|disadvantage|proficiency|darkvision|a \+)/i.test(s) || s && !/^ (?:to|against|that|made|you|while|when|with|if|for|within|made|in|involving|related|based|using|against|as|on|by|about|and other|or other)\b/i.test(s)) return null;
		return {goals: out.map((g, i) => (i === out.length - 1 && out.some(x => x.only != null) ? {...g, only: g.only ?? s.trim()} : g)), rest: s.trim()};
	}
}
const spotOf = (at: string): string => (at.startsWith("check:") ? "checks" : at);
/** "Advantage on Strength checks", with whatever condition the book names. */
function rolls (how: "Advantage" | "Disadvantage", t: string, when: string): Effect[] | null {
	const g = goals(t);
	if (!g) return null;
	const one = g.goals.length === 1 || !g.rest;
	return g.goals.flatMap(x => {
		const tail = [x.only ?? g.rest, when].filter(Boolean).join(", ");
		const checks = x.at[0].startsWith("check:") || x.at[0] === "checks" || x.at[0] === "attack", noun = x.at[0].startsWith("skill:") ? "checks" : "saving throws";
		const text = !one && x.only == null ? `${how} on ${t}${when ? `, ${when}` : ""}` : checks ? `${how} on ${x.words}${tail ? ` ${tail}` : ""}` : `${how}${tail ? ` on ${x.at[0] === "initiative" ? "Initiative rolls" : x.at[0] === "death" ? "Death Saving Throws" : noun} ${tail}` : ""}`;
		return [...new Set(x.at.map(spotOf))].map((on): Effect => ({says: `${on}: ${text}`, run: (b, o) => b.note(on, text, o.src)}));
	});
}

/** What the Dungeon Master wrote instead of the book's number. */
const FIELD: Record<string, string> = {ac: "bonusAc", saves: "bonusSavingThrow", checks: "bonusAbilityCheck", spellAttack: "bonusSpellAttack", spellDc: "bonusSpellSaveDc"};
const given = (i: Ent, k: string, n: number): number => i._made?.gives?.[k] ?? (i._mine && i[FIELD[k]] != null ? plusOf(i[FIELD[k]]) : n);
/** The bonus of a suit or shield is part of its own line in Armor Class. */
const itself = (i: Ent): boolean => isArmor(i) || isShield(i);
function bonus (n: number, t: string, when: string): Effect[] | null {
	const spell = spellBonus(n, t, when);
	if (spell) return spell;
	// "+2 to Armor Class, saving throws, and spell attack rolls"
	const all = /^(.+), and (spell attack rolls)$/i.exec(t);
	if (all) { const x = bonus(n, all[1].replace(/, /, " and "), when), y = spellBonus(n, all[2], when); return x && y && [...x, ...y]; }
	const fist = /^(?:the |your )?attack(?: rolls?)?(?: and|,) (?:the )?damage rolls? (?:of|with|made with|you make with) (?:your )?unarmed strikes( and natural weapons)?$/i.exec(t);
	if (fist && !when) return [{says: `fists${signed(n)}${fist[1] ?? ""}`, field: "bonusWeapon", run: (b, o) => {
		const part = {label: o.src.label, value: n, src: o.src};
		hooksOf.get(b)!.fists.push(part);
		if (fist[1]) b.onFinish(() => { b.naturals = b.naturals.map(a => ({...a, hit: sum([...a.hit.parts, part]), damage: a.damage.map(d => ({...d, bonus: sum([...d.bonus.parts, part])}))})); });
	}}];
	const hurt = /^damage rolls (for melee weapon attacks|made with ranged weapons)$/i.exec(t)?.[1];
	if (hurt && !when) return [{says: `damage${signed(n)} ${hurt}`, field: "bonusWeaponDamage", run: (b, o) => { const far = /ranged/.test(hurt); hooksOf.get(b)!.damage.push((i, how) => ((far ? /^R/.test(String(i.type)) : how !== "thrown" && how !== "ranged") ? {label: o.src.label, value: n, src: o.src} : null)); }}];
	const g = goals(t);
	if (!g) return null;
	const out: Effect[] = [];
	for (const x of g.goals) for (const at of x.at) {
		const tail = [x.only ?? g.rest, when].filter(Boolean).join(", ");
		if (at === "attack") return null;
		if (at === "ac") {
			const state = tail ? stateOf(tail) : () => true;
			out.push(state ? {says: `ac${signed(n)}${tail ? ` ${tail}` : ""}`, field: "bonusAc", run: (b, o, i) => { if (tail || !itself(i)) b.acBonus.push({value: given(i, "ac", n), src: o.src, when: state}); }}
				: {says: `ac${signed(n)} sometimes: ${tail}`, field: "bonusAc", run: (b, o, i) => { b.acSometimes.push({label: `${upper(tail)} (${o.src.label})`, part: () => ({label: o.src.label, value: given(i, "ac", n), src: o.src})}); }});
			continue;
		}
		if (tail || at === "death") { const on = spotOf(at), words = `${signed(n)}${at === "death" ? " to Death Saving Throws" : on === "checks" ? ` to ${x.words}` : ""}${tail ? ` ${tail}` : ""}`; out.push({says: `${on}: ${words}`, field: at.startsWith("save") || at === "death" ? "bonusSavingThrow" : /^checks?/.test(at) ? "bonusAbilityCheck" : undefined, run: (b, o) => b.note(on, words, o.src)}); continue; }
		if (at === "saves" || at.startsWith("save:")) out.push({says: `${at}${signed(n)}`, field: "bonusSavingThrow", run: (b, o, i) => { b.saveBonus.push({on: at === "saves" ? "all" : [at.slice(5) as Ability], part: () => ({label: o.src.label, value: given(i, "saves", n), src: o.src})}); }});
		else if (at === "initiative") out.push({says: `initiative${signed(n)}`, run: (b, o) => { b.initiative.push({label: o.src.label, value: n, src: o.src}); }});
		else if (at.startsWith("skill:")) out.push({says: `${at}${signed(n)}`, run: (b, o) => { b.skillBonus.push({on: s => s === at.slice(6), part: () => ({label: o.src.label, value: n, src: o.src})}); }});
		else out.push({says: `${at}${signed(n)}`, field: "bonusAbilityCheck", run: (b, o, i) => {
			const v = given(i, "checks", n), part = {label: o.src.label, value: v, src: o.src}, a = at.startsWith("check:") ? at.slice(6) : "";
			b.skillBonus.push({on: (_s, x) => !a || x === a, part: () => part});
			// Rolling initiative is a Dexterity check
			if (!a || a === "dex") b.initiative.push(part);
			b.note("checks", `${signed(v)} to every ${a ? `${ABILITY_NAME[a as Ability]}` : "ability"} check`, o.src);
		}});
	}
	return out;
}
/** Armor Class that depends on what else is worn can be worked out. Anything else is shown as a second number. */
function stateOf (t: string): ((s: {armor: Ent | null; shield: boolean}) => boolean) | null {
	const s = t.toLowerCase().replace(/ at the same time$/, "").replace(/^(if|while) you do not /, "$1 you don't ").replace(/^(?:if|while) you don't wear armor or use a shield$/, "wearing no armor and using no shield").replace(/^(?:if|while|when|as long as) you(?:'re| are)? /, "").replace(/^you(?:'re| are) /, "");
	if (/^(?:wearing no armor and using no shield|aren't wearing armor or using a shield|not wearing armor or using a shield|wearing no armor and not using a shield|aren't wearing armor or wielding a shield)$/.test(s)) return x => !x.armor && !x.shield;
	if (/^(?:wearing no armor|aren't wearing (?:any )?armor|not wearing (?:any )?armor)$/.test(s)) return x => !x.armor;
	if (/^(?:aren't (?:using|wielding|holding) a shield|not (?:using|wielding|holding) a shield)$/.test(s)) return x => !x.shield;
	return null;
}

/** "+1 to spell attack rolls and to the saving throw DCs of your warlock spells". */
function spellBonus (n: number, t: string, when: string): Effect[] | null {
	// "any spell attack rolls and spell saving throw DCs that use Charisma as the spellcasting ability"
	const by = / that use (\w+) as the spellcasting ability$/i.exec(t);
	if (by && ABILITIES.some(a => ABILITY_NAME[a] === by[1])) return spellBonus(n, "spell attack rolls and your spell save DC", when)?.map(e => ({...e, says: `${e.says} with ${by[1]}`, run: (b, o, i) => { e.run(b, o, i); for (const l of [b.spellAttack, b.spellDc]) for (const p of l) if (p.src === o.src) p.only = {ability: abilityOf(by[1])}; }})) ?? null;
	const m = /^(?:(the |your )?(?:any )?spell attack(?: rolls| bonus|(?= and spell save)))?(?:,? and (?:to )?)?(?:(?:the )?(?:spell )?saving throw DCs? of (?:your |the )?(?:([\w ]+?) )?spells(?: you cast)?|(?:to )?(?:your )?spell save DC(?: and spell attack bonus)?|the save DCs? of your spells)?$/i.exec(t);
	if (!m || !t) return null;
	const hits = /spell attack/i.test(t), dcs = /\bDC/.test(t), of = m[2] ? m[2].toLowerCase().split(/ and | or /).map(x => x.trim()) : undefined;
	if (when) return [{says: `spells: ${signed(n)} to ${t} ${when}`, field: hits ? "bonusSpellAttack" : "bonusSpellSaveDc", run: (b, o) => b.note("spells", `${signed(n)} to ${t} ${when}`, o.src)}];
	const only = (all: boolean) => (of && !all ? {only: {classes: of}} : {});
	return [
		// "to the spell attack rolls and the saving throw DCs of your artificer spells" means both, "to spell attack rolls and to the DCs of your warlock spells" every attack
		...(hits ? [{says: `spell attack${signed(n)}${of && m[1] ? ` for ${of}` : ""}`, field: "bonusSpellAttack", run: (b: Build, o: Owner, i: Ent) => { b.spellAttack.push({label: o.src.label, value: given(i, "spellAttack", n), src: o.src, ...only(!m[1])}); }}] : []),
		...(dcs ? [{says: `spell dc${signed(n)}${of ? ` for ${of}` : ""}`, field: "bonusSpellSaveDc", run: (b: Build, o: Owner, i: Ent) => { b.spellDc.push({label: o.src.label, value: given(i, "spellDc", n), src: o.src, ...only(false)}); }}] : []),
	];
}

// ---------------------------------------------------------------- one wording at a time

/** "+2 to attack and damage rolls made with it" stands in every magic weapon, in many wordings. The number itself is in the data. */
function weaponBonus (t: string, when: string, i: Ent, said: string): Effect[] | null {
	const m = /^(.*?)\ban? \+(\d) bonus (?:to|on) (?:the |your )?(attack(?: rolls?)?(?:(?: and|,)? (?:the |your )?damage rolls?)?)(?: (?:you make|made))?(?: (?:with|using) ((?:it|this|these|the|that|[A-Z])[^.;]*?))?((?: when| while| if) [^,]+)?$/.exec(t);
	if (!m || /unarmed|\b(?:advantage|resistan|immun|proficien|saving|initiative|armor class|AC)\b/i.test(m[1] + (m[4] ?? "")) || !m[4] && !/\bweapon\b/i.test(m[1]) || /,/.test((m[4] ?? "").replace(/^this \w+, \w+ \w+$/, "")) || /\b(?:while|when|if|unless)\b/i.test(m[4] ?? "")) return null;
	let but = [m[5]?.trim(), when].filter(Boolean).join(", ");
	const shape = /^while the \w+ is in the form of an? (\w+)$/i.exec(but)?.[1], form = isWeapon(i) ? undefined : shape ?? [...said.slice(0, said.search(/ an? \+\d bonus/) + 1).matchAll(/\b(?:as|into) an? (?:magic(?:al)? |sentient )*([a-z][a-z ]*?)(?= that| and| which|,|$)/gi)].at(-1)?.[1].toLowerCase();
	if (shape) but = "";
	return [{says: `weapon+${m[2]}${/damage/.test(m[3]) ? "" : " to hit"}${but ? ` ${but}` : ""}`, field: "bonusWeapon", run: (b, o, x) => {
		if (!isWeapon(x)) { if (form) asWeapon(b, x, form, Number(m[2]), hooksOf.get(b)!.extra.some(e => keyOf(e) === keyOf(x)) ? form : "", but); return; }
		if (!but) return;
		notNow(b, x, "bonusWeapon");
		onIt(b, o, x, `+${m[2]}${/damage/.test(m[3]) ? " to attack and damage rolls" : " to attack rolls"} ${but}`);
	}}];
}
/** A number of the data that isn't there all the time. */
export const notNow = (b: Build, i: Ent, field: string): void => { const l = b.notNow.get(keyOf(i)) ?? new Set(); b.notNow.set(keyOf(i), l.add(field)); };
/** A rod that "functions as a magic mace": the data gives it no dice, so it borrows those of the plain weapon. */
export function asWeapon (b: Build, i: Ent, like: string, plus: number, form = "", when = ""): Ent | undefined {
	const base = b.db.get("item", `${like}|${b.coreSource}`) ?? b.db.get("item", `${like}|phb`);
	if (!base) return undefined;
	const e: Ent = {...base, _key: keyOf(i) + (form && `~${form}`), _uid: i._uid, name: i.name, source: i.source, entries: i.entries, _called: `${i._called ?? i.name}${form ? ` (${form})` : ""}`, _baseName: base.name, _baseSource: base.source, _isBase: false, bonusWeapon: plus ? signed(plus).replace("−", "-") : undefined, mastery: base.mastery};
	hooksOf.get(b)!.extra.push(e);
	if (when) onIt(b, {src: {label: i._called ?? i.name, kind: "item", uid: keyOf(i)}} as Owner, e, upper(when));
	return e;
}
/** A line below the attacks, for this weapon alone. */
export const onIt = (b: Build, o: Owner, i: Ent, text: string): void => { hooksOf.get(b)!.notes.push(x => (keyOf(x) === keyOf(i) ? {on: "attack", text, from: o.src} : null)); };

// ---------------------------------------------------------------- more damage than the weapon's own

const NUMBER = "(?:\\d+ \\()?(\\d+d\\d+|\\d+)\\)?", KIND = "(acid|bludgeoning|cold|fire|force|lightning|necrotic|piercing|poison|psychic|radiant|slashing|thunder)";
const MORE = new RegExp(`(or |, or |and )?(?:(if [^,]+), )?(?:an? (?:extra|additional) ${NUMBER}(?: ${KIND})? damage|${NUMBER} (?:extra|additional) ${KIND} damage|(?<=\\bor(?: an extra)? |\\bor, if [^,]+, )${NUMBER}(?: ${KIND})? damage)`, "gi");
const ANYONE = /^(?:an? |any |one |each )?(?:creatures?|targets?|creature or object|creature you hit)$/i;
/** Who a hit has to land on: "a giant", "undead", "a creature of the dragon type". */
const against = (who: string): string => (ANYONE.test(who.trim()) ? "" : `against ${who.trim()}`);
/** "When you hit a giant with this weapon, the giant takes an extra 2d6 damage of the weapon's type". The condition stays in the book's own words. */
export function extraDamage (t: string, when: string, i: Ent): Omit<Extra, "from">[] | null {
	t = t.replace(/ to any (?:target|creature) it hits(?! that)/i, "").replace(/ (to objects) it hits /i, " $1 ");
	const found = [...t.matchAll(MORE)];
	if (!found.length || /\bper\b|for each|saving throw,|\bif it fails\b|^such a|^note:|^in the hands of/i.test(t) || /\bspell attack/i.test(when)) return null;
	const out: Omit<Extra, "from">[] = [];
	// What the hit has to be like, from the words in front
	let first = when, hit = "";
	const h = /^(?:when(?:ever)?|if) you (?:hit|make a hit)\b(.*)$|^(?:when(?:ever)?|if) (?:you |an? )?attacks?\b(.*)$/i.exec(when);
	if (h) {
		const rest = (h[1] ?? h[2] ?? "").trim(), who = /^(an? .+?|any .+?|one .+?)(?: (?:with|using)\b.*)?$/i.exec(rest)?.[1];
		first = "";
		if (who && !/^an? (?:melee |ranged )?(?:weapon )?attack/i.test(who)) hit = against(who.replace(/ with an? (?:melee |ranged )?(?:weapon )?attack.*$/i, ""));
		if (/roll a 20/i.test(rest)) hit = "on a roll of 20";
		if (/\branged\b/.test(rest) && /^M/.test(String(i.type))) hit = "when thrown";
		if (/\bmelee\b/.test(rest) && /^R/.test(String(i.type))) hit = "in melee";
	} else if (/^(?:when(?:ever)?) you roll a 20\b/i.test(when)) { first = ""; hit = "on a roll of 20"; }
	else if (/^if the attack hits$/i.test(when)) first = "";
	else first = when.replace(/^when you use this \w+ to make an attack (?=against )/i, "");
	// "An Aberration hit with this greataxe takes an extra 1d12", "your sworn enemy takes an extra 3d6"
	const struck = /^(.+?) (?:(?:you )?hit (?:by|with) (?:it|the|this)\b.*? )?takes? an? (?:extra|additional)/i.exec(t)?.[1];
	if (struck && !hit && !/^(?:the|that|it|each|on|you|whether)\b/i.test(struck)) hit = against(struck.replace(/^(an?) (creature you hit with this \w+)$/i, "a creature")).replace(/^against (An?|Any|Your) /, x => x.toLowerCase());
	for (const [n, m] of found.entries()) {
		const dice = m[3] ?? m[5] ?? m[7], kind = (m[4] ?? m[6] ?? m[8] ?? "").toLowerCase(), end = m.index! + m[0].length, rest = t.slice(end, found[n + 1]?.index ?? t.length);
		const of = /^ of (?:the weapon's type|its type)/i.test(rest) || !kind && !/^ of /i.test(rest) ? DAMAGE[i.dmgType] : undefined, other = /^ of (?:the type dealt by the dragon's breath weapon|the same type as the breath infused in the bow)/i.test(rest) ? "Its dragon's breath" : undefined;
		const type = kind ? cap(kind) : of ?? other;
		if (!type) return null;
		const who = /^(?: of [\w' ]+)? (?:to|if) (?:the target (?:is|isn't) )?((?:an? \w+, )+or an? \w+|.+?)(?: (?:on a hit|it hits|with it))?(?:$|,|;| and (?:an extra|the|you|must|it|force)\b| (?=or an extra))/i.exec(rest), only = /^(?: of [\w' ]+)? (to|if) /i.exec(rest)?.[1];
		let aim = m[2] ?? "";
		if (who) {
			const x = who[1].replace(/^any target$|^any creature$|^the target$/i, "creature");
			aim = only === "to" ? against(x) : /^the target\b/i.test(rest.replace(/^(?: of [\w' ]+)? if /i, "")) ? against(x) : `if ${x}`;
		} else if (aim) aim = aim.replace(/^if the target is (.+)$/i, (_x, y: string) => against(y));
		const pay = /\b(?:you can|expend)\b/i.test(t.slice(0, m.index)) ? /expend (\w+) (?:of its )?charges?/i.exec(t)?.[1] ?? "yes" : "";
		const all = [first, hit, aim, pay && (pay === "yes" ? "if you choose" : `for ${pay === "a" ? "1" : pay} charge`)].filter(Boolean).join(", ");
		out.push({dice, type, ...(all && {when: all}), ...(n > 0 && {instead: true}), says: t});
	}
	return out;
}

type Read = (m: RegExpExecArray, when: string, b: Reads, i: Ent) => Effect[] | null;
const WAY: Record<string, string> = {climb: "Climb", climbing: "Climb", swim: "Swim", swimming: "Swim", fly: "Fly", flying: "Fly", burrow: "Burrow", burrowing: "Burrow"};
const FEET = "(\\d+) (?:feet|foot|ft\\.?)";
const always = (when: string, e: () => Effect[] | null): Effect[] | null => (when ? null : e());
const resists = (kind: "resist" | "immune" | "vulnerable", what: string, when: string): Effect[] | null => {
	// "damage from ranged weapon attacks", "the damage caused by any dragon's breath weapon", "nonmagical damage"
	const odd = /^(?:the )?(damage (?:from|dealt by|caused by) (?:(?:ranged |melee )?(?:weapon )?attacks(?: made with (?:ranged|melee) weapons)?|any dragon's breath weapon)|nonmagical damage|all damage)$/i.exec(what);
	if (odd) return [{says: `${kind}:${odd[1]}${when ? ` ${when}` : ""}`, field: kind, run: (b, o) => (kind === "resist" ? b.addResist(upper(odd[1]), o.src, when || undefined) : b.addDefense(kind, upper(odd[1]), o.src, when || undefined))}];
	// "the Poisoned condition and Poison damage"
	const two = kind === "immune" && /^(.+? conditions?) and (.+? damage)$/i.exec(what);
	if (two) { const x = conditions(two[1], when), y = resists("immune", two[2], when); if (x && y) return [...x, ...y]; }
	const from = / from (.+)$/i.exec(what), t = damageIn((from ? what.slice(0, from.index) : what).replace(/^(?:all )?(?:the following damage types: )/i, "")), but = [from?.[0].trim(), when].filter(Boolean).join(", ") || undefined;
	return t && t.map((x): Effect => ({says: `${kind}:${x}${but ? ` ${but}` : ""}`, field: kind, run: (b, o) => (kind === "resist" ? b.addResist(cap(x), o.src, but) : b.addDefense(kind, cap(x), o.src, but))}));
};
const conditions = (what: string, when: string): Effect[] | null => {
	const c = /^(?:(?:all|contracting any) )?diseases?$/i.test(what) ? ["disease"] : conditionsIn(what.replace(/\bbeing |\bbecoming |\bthe |\bknocked /gi, "").replace(/\bfear\b/i, "frightened"));
	return c && c.map((x): Effect => ({says: `condition:${x}${when ? ` ${when}` : ""}`, field: "conditionImmune", run: (b, o) => b.addDefense("condition", cap(x), o.src, when || undefined)}));
};
const LANGS = (s: string, b: Reads): string[] | null => {
	const all = new Map(b.db.all("language").map(l => [l.name.toLowerCase(), l.name])), l = list(s.replace(/\bthe languages? /gi, "")).map(x => all.get(x.toLowerCase()) ?? (/^(?:aquan|auran|ignan|terran)$/i.test(x) ? cap(x.toLowerCase()) : ""));
	return l.length && l.every(Boolean) ? l : null;
};
const speaks = (s: string, b: Reads): Effect[] | null => LANGS(s, b)?.map((x): Effect => ({says: `language:${x}`, field: "grantsLanguage", run: (y, o) => y.addLanguage(x, o.src)})) ?? null;

const LACKS = /^this armor even if you lack (?:proficiency|training) with (?:medium|heavy|light|such)(?: or (?:medium|heavy))? armor$/i;
const WORDINGS: [RegExp, Read][] = [
	// ---- numbers
	[/^(?:The saving throw DCs?|You (?:gain|have) a \+(\d) bonus to the saving throw DCs?) of your ki features$/i, (m, w) => always(w, () => [{says: `ki dc+${m[1]}`, field: "bonusSpellSaveDc", run: (b, o) => b.onFinish(() => { for (const f of b.features) if (/\bmonk\b/i.test(String(f.ent.className ?? ""))) for (const n of f.numbers) if (/\bDC\b/.test(n.label)) n.num = sum([...n.num.parts, {label: o.src.label, value: Number(m[1]), src: o.src}]); })}])],
	[/^You add (?:a |an )?(1?d\d+) to your Initiative(?: rolls| at the start of every combat)?$/i, (m, w) => [{says: `initiative: +${m[1]}`, run: (b, o) => b.note("initiative", `Add ${m[1].replace(/^d/, "1d")}${w ? ` ${w}` : ""}`, o.src)}]],
	[/^You can treat any 1 you roll on (?:a|one) (melee weapon's damage die|damage die for a spell you cast) as a 2$/i, (m, w) => always(w, () => [{says: `text: 1 on a ${m[1]} is a 2`, run: (b, o) => { if (/spell/.test(m[1])) b.note("spells", "Treat any 1 on a damage die as a 2", o.src); else hooksOf.get(b)!.notes.push(i => (/^R/.test(String(i.type)) ? null : {on: "damage", text: "Treat any 1 on a damage die as a 2", from: o.src})); }}])],
	[/^(?:You ignore (Half Cover) when making a ranged weapon attack roll|Using a ranged weapon at (long range) doesn't impose Disadvantage on your attack roll)$/i, (m, w) => always(w, () => [{says: `text: ranged ${m[1] ?? m[2]}`, run: (b, o) => { hooksOf.get(b)!.notes.push(i => (/^R/.test(String(i.type)) ? {on: "attack", text: m[1] ? "Ignore Half Cover" : "No Disadvantage at long range", from: o.src} : null)); }}])],
	[/^It deals double damage to (.+)$/i, (m, w, _b, i) => (isWeapon(i) && !w ? [{says: `text: double damage to ${m[1]}`, run: (b, o, x) => onIt(b, o, x, `Double damage to ${m[1]}`)}] : null)],
	// "attacks with the weapon deal radiant damage instead of bludgeoning damage", "it does 2d10 piercing damage instead of its regular damage"
	[new RegExp(`^(?:Attacks with (?:this|the) weapon deal|It does) (?:(\\d+d\\d+) )?${KIND} damage instead of (?:${KIND}|its regular) damage$`, "i"), (m, w, _b, i) => (isWeapon(i) && !w ? [{says: `own: ${m[1] ?? ""} ${m[2]}`, run: (b, o, me) => { hooksOf.get(b)!.own.push(x => (keyOf(x) === keyOf(me) ? {dice: m[1], type: cap(m[2].toLowerCase()), src: o.src} : null)); }}] : null)],
	[/^You (?:take|suffer) an? ([−-]\d) penalty to (.+)$/i, (m, w) => bonus(Number(m[1].replace("−", "-")), m[2], w)],
	[/^Your hit point maximum increases by 1 for each level you have attained$/i, (_m, w) => always(w, () => [{says: "hp+level", run: (b, o) => { b.hp.push({label: `${o.src.label}: 1 per level`, value: b.level, src: o.src}); }}])],
	[/^Your hit point maximum increases by an amount equal to (\d+) \+ your level$/i, (m, w) => always(w, () => [{says: `hp+${m[1]}+level`, run: (b, o) => { b.hp.push({label: `${o.src.label}: ${m[1]} + your level`, value: Number(m[1]) + b.level, src: o.src}); }}])],
	[/^When you cast a damage-dealing spell using this item as your spellcasting focus, you gain a \+(\d) bonus to one ([\w ]+) damage roll of the spell$/i, m => [{says: `spells: +${m[1]} ${m[2]}`, run: (b, o) => b.note("spells", `+${m[1]} to one ${m[2]} damage roll of a spell cast through it`, o.src)}]],
	[/^(?:Whenever|When) you (?:take the Study action and )?make an (Intelligence) check, you gain a bonus to the check equal to your (Charisma) modifier \(minimum of \+1\)$/i, (m, w) => [{says: "checks: +cha", run: (b, o) => b.onFinish(() => b.note("checks", `${signed(Math.max(1, b.mod("cha")))} to ${m[1]} checks when you take the Study action${w ? `, ${w}` : ""}`, o.src))}]],
	[/^You (?:also )?(?:have|gain|receive|get) an? (?:passive )?([+−-]\d+)(?: bonus| penalty)? (?:to|on) (.+)$/i, (m, w) => bonus(Number(m[1].replace("−", "-")), m[2], w)],
	[/^You (?:also )?(?:have|gain|make) (advantage|disadvantage) on (.+)$/i, (m, w) => rolls(cap(m[1].toLowerCase()) as "Advantage", m[2], w)],
	// The aura of a Holy Avenger: whoever holds it stands in the middle
	[/^You and all creatures friendly to you in the (?:aura|Emanation) have advantage on (.+)$/i, (m, w) => rolls("Advantage", m[1], w)],
	[/^(?:The )?(Strength|Dexterity|Constitution|Intelligence|Wisdom|Charisma) \((\w+)\) checks are made with advantage$/i, (m, w) => rolls("Advantage", `${m[1]} (${m[2]}) checks`, w)],
	[/^Your spell save DC and spell attack bonus each increase by (\d)$/i, (m, w) => always(w, () => spellBonus(Number(m[1]), "spell attack rolls and your spell save DC", ""))],
	[/^Your spell (?:save|saving throw) DC increases by (\d)$/i, (m, w) => always(w, () => spellBonus(Number(m[1]), "your spell save DC", ""))],
	[/^Your hit point maximum increases by (\d+)$/i, (m, w) => always(w, () => [{says: `hp+${m[1]}`, run: (b, o) => { b.hp.push({label: o.src.label, value: Number(m[1]), src: o.src}); }}])],
	[/^Your proficiency bonus increases by (\d)$/i, (m, w) => always(w, () => [{says: `pb+${m[1]}`, field: "bonusProficiencyBonus", run: (b, o) => { b.pbMore.push({label: o.src.label, value: Number(m[1]), src: o.src}); }}])],

	// ---- scores
	[new RegExp(`^Your (${AB})(?: score)? (?:increases|is increased) by (\\d), (?:to|up to) a maximum of (\\d+)$`, "i"), (m, w) => always(w, () => [{says: `${abilityOf(m[1])}+${m[2]} max ${m[3]}`, field: "ability", early: true, run: (b, o) => b.raise(abilityOf(m[1]), Number(m[2]), Number(m[3]), o.src)}])],
	[new RegExp(`^Your (${AB})(?: score)? (?:is|becomes|changes to) (\\d+)(?: \\(this has no effect if .+\\))?,?(?: (?:unless|if) (?:it is|it isn't|your ${AB} is) already .+)?$`, "i"), (m, w) => always(w, () => [{says: `${abilityOf(m[1])}=${m[2]}`, field: "ability", early: true, run: (b, o) => atLeast(b, o, abilityOf(m[1]), Number(m[2]))}])],

	// ---- what can't hurt
	[/^You (?:also )?(?:have|gain|are) resistan(?:ce|t) (?:to|against) (.+)$/i, (m, w) => resists("resist", m[1], w)],
	[/^You (?:also )?(?:have|gain|are) (?:immunity|immune) (?:to|against) (.+)$/i, (m, w) => {
		const spell = /^damage from the ([\w ']+) spell$/i.exec(m[1]);
		if (spell) return [{says: `immune:${spell[1]}`, run: (b, o) => b.addDefense("immune", `Damage from ${upper(spell[1])}`, o.src, w || undefined)}];
		return resists("immune", m[1], w) ?? conditions(m[1], w) ?? (/^(?:magic|effects?|any (?:spell|effect)|the harmful effects|the effects) \b(?!.*(?:, and| and you) )/i.test(m[1]) ? [{says: `immune:${m[1]}`, run: (b, o) => b.addDefense("immune", upper(m[1]), o.src, w || undefined)}] : null);
	}],
	[/^You (?:also )?(?:have|gain|are) (?:vulnerability|vulnerable) (?:to|against) (.+)$/i, (m, w) => resists("vulnerable", m[1], w)],
	[/^You (?:also )?(?:can't|cannot|can't be made) be ([\w, ]+)$/i, (m, w) => conditions(m[1], w)],
	[/^Magic can neither reduce (?:your speed|any of your Speeds) nor cause you to (?:be|have the) ([\w ]+?)(?: condition)?$/i, m => conditions(m[1], "by magic")],
	[/^Magic can't put you to sleep$/i, () => [{says: "text: no magical sleep", run: () => { /* on the card */ }}]],

	[/^Any critical hit against you becomes a normal hit$/i, (_m, w) => [{says: "ac: no critical hits", run: (b, o) => b.note("ac", `Critical Hits against you become normal hits${w ? `, ${w}` : ""}`, o.src)}]],
	[/^It (?:magically )?projects an illusion that makes you appear to be standing in a place near your actual location, causing any creature to have disadvantage on attack rolls against you$/i, (_m, w) => always(w, () => [{says: "ac: attacks against you have disadvantage", run: (b, o) => b.note("ac", "Attack rolls against you have Disadvantage", o.src)}])],
	[/^You(?: and any of your companions within \d+ feet of you)? can't be surprised(?:, except when incapacitated by .+| while this [\w ]+ orbits your head)?$/i, (_m, w) => always(w, () => [{says: "initiative: never surprised", run: (b, o) => b.note("initiative", "You can't be surprised", o.src)}])],
	[/^You and any of your friends within \d+ feet of you can't be ([\w, ]+?) while you're not incapacitated$/i, (m, w) => conditions(m[1], w)],

	// ---- senses
	[new RegExp(`^You have (Darkvision) and (Truesight), both with a range of ${FEET}$`, "i"), (m, w) => always(w, () => [m[1], m[2]].map((n): Effect => ({says: `sense:${n}=${m[3]}`, run: (b, o) => b.addSense(n, Number(m[3]), o.src)})))],
	[new RegExp(`^(?:If you already have darkvision, )?[\\w' ]+ (?:increases|extends) (?:the range of your darkvision|your darkvision's range) by ${FEET}(?: instead)?$`, "i"), m => [{says: `sense:Darkvision +${m[1]}`, run: (b, o) => b.widenSense("Darkvision", Number(m[1]), o.src)}]],
	[new RegExp(`^You (?:gain|have) telepathy with(?:in)? a range of ${FEET}$`, "i"), (m, w) => always(w, () => [{says: `sense:Telepathy=${m[1]}`, run: (b, o) => b.addSense("Telepathy", Number(m[1]), o.src)}])],
	[new RegExp(`^You (?:also )?(?:have|gain) (darkvision|blindsight|truesight|tremorsense)(?:,)? (?:with a (?:range|radius) of|out to a range of|to a range of|out to|to|that extends out to|within(?: a range of)?) ${FEET}(,? or (?:to )?an additional (\\d+) feet(?: of darkvision)? if you already have (?:that sense|it|darkvision))?$`, "i"), (m, w) => {
		const name = cap(m[1].toLowerCase());
		if (w) return [{says: `sense:${name}=${m[2]} ${w}`, run: (b, o) => b.note("checks", `${name} ${m[2]} feet ${w}`, o.src)}];
		return [{says: `sense:${name}=${m[2]}${m[4] ? ` or +${m[4]}` : ""}`, run: (b, o) => { b.addSense(name, Number(m[2]), o.src); if (m[4]) b.widenSense(name, Number(m[4]), o.src); }}];
	}],
	[new RegExp(`^(?:The range of your darkvision|Its range|Your darkvision(?: range)?|The orb increases its range|Wearing [\\w' ]+ increases its range|It increases its range) ?(?:increases|is increased)? ?by ${FEET}$`, "i"), m => [{says: `sense:Darkvision +${m[1]}`, run: (b, o) => b.widenSense("Darkvision", Number(m[1]), o.src)}]],

	// ---- moving
	[new RegExp(`^Your (?:walking )?speed is reduced by ${FEET}$`, "i"), (m, w) => always(w, () => [{says: `speed-${m[1]}`, field: "modifySpeed", run: (b, o) => b.moreSpeed(-Number(m[1]), o.src)}])],
	[new RegExp(`^You (?:also )?(?:have|gain) an? (climb|climbing|swim|swimming|fly|flying|burrow|burrowing) speed of ${FEET}(?: and can hover| and the ability to hover)?$`, "i"), (m, w) => always(w, () => [{says: `${WAY[m[1].toLowerCase()]}=${m[2]}`, field: "modifySpeed", run: (b, o) => b.moveFixed(WAY[m[1].toLowerCase()], Number(m[2]), o.src)}])],
	[/^You (?:also )?(?:have|gain) an? (climb|climbing|swim|swimming|fly|flying|burrow|burrowing) speed equal to your (?:walking )?speed(?: and can hover| and the ability to hover)?$/i, (m, w) => always(w, () => [{says: `${WAY[m[1].toLowerCase()]}=walk`, field: "modifySpeed", run: (b, o) => b.moveAs(WAY[m[1].toLowerCase()], 1, o.src)}])],
	[new RegExp(`^(?:(?:Your (?:walking )?speed|All your speeds) (?:increases?|is increased) by ${FEET}|You (?:have|gain) a (?:bonus to speed of ${FEET}|(\\d+)-foot bonus to (?:your )?(?:walking )?speed)|You gain a \\+?${FEET} bonus to (?:your )?(?:walking )?speed)$`, "i"), (m, w) => always(w, () => { const n = Number(m.slice(1).find(Boolean)); return [{says: `speed+${n}`, field: "modifySpeed", run: (b, o) => b.moreSpeed(n, o.src)}]; })],
	[new RegExp(`^Your (?:walking )?speed becomes ${FEET},? unless your (?:walking )?speed is higher$`, "i"), (m, w) => always(w, () => [{says: `speed=${m[1]}`, field: "modifySpeed", run: (b, o) => { const n = Number(m[1]), now = b.speed.reduce((t, p) => t + p.value, 0); if (n > now) b.speed.push({label: o.src.label, value: n - now, src: o.src}); }}])],
	[/^Your (?:walking )?speed isn't reduced (?:if you are encumbered or wearing heavy armor|by you carrying weight in excess of your carrying capacity or wearing heavy armor)$/i, () => [{says: "never slowed by heavy armor", run: (b, o) => b.flag("heavy armor never slows", o.src)}]],

	// ---- training and languages
	// "If you are proficient with shortswords or longswords, you are proficient with the Sunsword"
	[/^If you are proficient with ([\w ]+?),? (?:then )?you are (?:also )?proficient with (?:it|this \w+|the [\w ]+|[A-Z]\w+)$/i, (m, _w, b, i) => {
		const l = list(m[1]).map(x => b.db.get("item", `${x.toLowerCase().replace(/s$/, "")}|phb`));
		return isWeapon(i) && l.length && l.every(Boolean) ? [{says: `prof:${i.name} if ${m[1]}`, early: true, run: (x, o, me) => { if (l.some(w => x.knowsWeapon(w!))) x.trainWeapon(me.name.toLowerCase(), me.name, o.src); }}] : null;
	}],
	[/^(?:any creature|a creature) that is proficient with the (\w+) is also proficient with this weapon$/i, (m, _w, b, i) => { const l = b.db.get("item", `${m[1].toLowerCase()}|phb`); return l ? [{says: `prof:${i.name} if ${m[1]}`, early: true, run: (x, o, me) => { if (x.knowsWeapon(l)) x.trainWeapon(me.name.toLowerCase(), me.name, o.src); }}] : null; }],
	[/^You are fluent in one additional language$/i, (_m, w) => always(w, () => [{says: "language: one of your choice", run: (b, o) => b.askLanguage(`${o.id}:language`, ["standard", "rare", "exotic"], 1, o)}])],
	[/^You (?:also )?(?:gain|have) the ability to speak(?:, read, and write| and understand) (?:the )?([A-Z]\w+)(?: language)?$/, (m, w, b) => always(w, () => speaks(m[1], b))],
	[/^You (?:also )?(?:have|gain|are)(?: considered)? (?:proficiency|proficient) in the ([\w ]+?) skill, or a \+(\d) bonus to checks with that skill if already proficient$/i, (m, w) => always(w, () => { const s = m[1].toLowerCase(); return s in SKILLS ? [{says: `prof:${s} or +${m[2]}`, field: "grantsProficiency", run: (b, o) => { if (b.skills.has(s)) b.skillBonus.push({on: x => x === s, part: () => ({label: o.src.label, value: Number(m[2]), src: o.src})}); else b.trainSkill(s, o.src); }}] : null; })],
	[/^You (?:also )?(?:have|gain|are)(?: considered)? (?:proficiency|proficient) in (?:the )?([\w ,]+?)(?: skills?)?(?: if you don't already have it)?$/i, (m, w) => always(w, () => { const l = list(m[1]).map(x => x.toLowerCase()); return l.length && l.every(x => x in SKILLS) ? l.map((s): Effect => ({says: `prof:${s}`, field: "grantsProficiency", run: (b, o) => b.trainSkill(s, o.src)})) : null; })],
	[/^You (?:also )?(?:have|gain|are)(?: considered)? (?:proficiency|proficient|trained) (?:with|in) (.+?)(?: if you don't already have it| and can use them to .+)?$/i, (m, w, b, i) => always(w, () => {
		if (/^(?:it|this (?:weapon|sword)|the (?:weapon|sword|axe|bow|staff))$/i.test(m[1]) && isWeapon(i)) return [{says: `prof:${i.name}`, field: "grantsProficiency", early: true, run: (x, o, me) => x.trainWeapon(me.name.toLowerCase(), me.name, o.src)}];
		if (LACKS.test(m[1])) return [{says: "prof: this armor", field: "grantsProficiency", early: true, run: (x, o, me) => { x.armorAs.set(me._key ?? me._uid, o.src); }}];
		const all = list(m[1]).map(x => ({x, t: training(x, b)}));
		return all.length && all.every(x => x.t) ? all.map(({x, t}): Effect => ({says: `prof:${x}`, field: "grantsProficiency", run: (y, o) => t!(y, o)})) : null;
	})],
	[/^You (?:can |also can |can also )(?:speak, read,(?: and)?(?: write| understand)|speak and understand|understand and speak|speak, read, and write|speak, read, write, and understand|speak, understand, read, and write|read, speak, and write) (.+?)$/i, (m, w, b) => always(w, () => speaks(m[1], b))],
	[/^You (?:can speak ([\w ,]+?) fluently|(?:also )?know (?:how to speak, read, and write )?([\w ,]+))$/i, (m, w, b) => always(w, () => speaks(m[1] ?? m[2], b))],

	// ---- Armor Class of its own
	[new RegExp(`^You can add your (${AB}) (?:bonus|modifier) to your (?:AC|Armor Class)$`, "i"), (m, w) => {
		const a = abilityOf(m[1]), state = stateOf(w);
		return state ? [{says: `ac+${a} ${w}`, run: (b, o) => b.onFinish(() => { b.acBonus.push({value: b.mod(a), src: o.src, when: state}); })}] : null;
	}],
	[/^You can apply your full Dexterity modifier \(instead of a maximum of \+2\) when determining your Armor Class$/i, (_m, w) => always(w, () => [{says: "dex: full", field: "dexterityMax", run: () => { /* the data says that this armor has no maximum */ }}])],
	[new RegExp(`^(?:Your (?:base )?(?:AC|Armor Class) (?:is|equals|becomes)|You (?:have|gain) an? (?:base )?(?:AC|Armor Class) of) (\\d+)(?: (?:\\+|plus) your (${AB}) (?:modifier|bonus))?(?: \\(maximum of \\+(\\d)\\))?$`, "i"), (m, w) => {
		const state = /^(?:while|if|when) you(?:'re| are)?(?:n't| not)? wearing (?:any |no )?armor$/i.test(w) || /^you(?: are|'re)n't wearing armor$/i.test(w);
		return state ? [{says: `ac=${m[1]}${m[2] ? `+${abilityOf(m[2])}` : ""}${m[3] ? ` max ${m[3]}` : ""}`, run: (b, o) => { b.acFormulas.push({label: o.src.label, from: o.src, make: x => sum([{label: "Base", value: Number(m[1]), src: o.src}, ...(m[2] ? [m[3] ? {...x.modPart(abilityOf(m[2])), label: `${m[2]} modifier (at most ${m[3]})`, value: Math.min(Number(m[3]), x.mod(abilityOf(m[2])))} : x.modPart(abilityOf(m[2]))] : [])])}); }}] : null;
	}],
];
/** "Your Strength score is 19": only as many points as are missing. A higher score stays. */
export function atLeast (b: Build, o: Owner, a: Ability, n: number): void {
	const now = b.score(a);
	if (now < n) b.scores[a].push({label: `${o.src.label}: ${ABILITY_NAME[a]} is ${n}`, value: n - now, src: o.src});
}

/** True, and worth reading on the card, but there is no number, choice or training behind it. */
const HARMLESS = /^(?:Your unarmed strikes are considered magical for the purpose of overcoming (?:immunity and resistance|resistance and immunity) to nonmagical attacks(?: and damage)?|Wisdom \(Perception\) checks made to (?:see|perceive) you have disadvantage|You (?:also )?can't be caught in webs of any sort|You (?:can )?move through webs as if they were difficult terrain|Magical darkness doesn't impede your darkvision|You suffer no disadvantage (?:due to long range|when attacking at the weapon's long range)|You never know which way is north|You ignore Three-Quarters Cover when making a ranged attack roll|The maximum range of your ranged weapon attacks is doubled|Difficult terrain doesn't cost you extra movement)$/i;
const NOTHING_TO_COUNT = /^(?:This bonus is in addition to the shield's normal bonus to AC$|(?:The [\w' ]+|It) lets you see\b|Climbing and swimming don't cost you extra movement$|You remain aware\b|You (?:have|gain) the ability to breathe\b|It returns to your hand\b|You (?:also )?(?:can (?:breathe|hold your breath|see|hear|read|understand|communicate|move (?:up|across|through|along)|tolerate|stand on|walk|tunnel|use (?:it|the \w+|this \w+) as an? (?:arcane |druidic )?(?:focus|spellcasting focus)(?: for your (?:\w+ )?spells)?(?: while [\w ]+)?$|telepathically|hover|sense)|don't (?:need|suffer|leave|age)|needn't|leave no|are (?:weightless|unaffected by|comfortable|always)|always know|suffer no|ignore|age)|Your (?:footsteps|steps|voice|eyes|skin|hair)|It (?:sheds|glows|weighs|floats|resembles))\b/i;

// ---------------------------------------------------------------- taking a sentence apart

const HOLD = "(?:attuned to|attuned with|wear|wearing|worn|hold|holding|wield|wielding|carry|carrying|bear|bearing|touching|don|in possession of|grasping|keep)";
/** "While you are attuned to and wearing this ring": the item is in use, which it is once it counts at all. */
const WORN = new RegExp(`^(?:(?:you|you're|you are|you've|you have) )?(?:(?:also|both|either|actively) )?${HOLD}(?:,? (?:and|or|and are|and you are) ${HOLD})* (?:(?:it|them|him|both|(?:this|these|the|your|one of these|either|a|an|both) [\\w' -]+?|[A-Z][\\w'-]*(?: (?:of |the |and )*[A-Z][\\w'-]*)*)(?: on your (?:person|head|body|skin)| by its stem)?)(?: and (?:are )?(?:attuned to|wearing|holding) (?:it|them|this \\w+))?(?: in its \\w+ state)?(?: on your (?:person|head|body|skin))?$`);
const ON_YOU = /^(?:it|the|this|these|both|all|your|one)\b[\w' -]*? (?:is|are|remains?|stays?) (?:on|around|in|inside|within|attached to|attuned to|worn on|embedded in)? ?(?:your|you)\b ?(?:person|head|skin|body|possession|hand|hands|neck)?$/i;
const STRANGE = /\b(?:and (?!are attuned|attuned|wearing|holding)|if|unless|against|dim|bright|sphere|castle|water|flying|form|rage|raging)\b/i;
/** An Ioun stone does its work while it circles, however the book paints it. */
const ORBITS = /^(?:it|the|this)\b[\w', -]* orbits your head$/i;
export const inUse = (c: string): boolean => /^(?:cursed|you are cursed|using the key)$/i.test(c.trim()) || ORBITS.test(c.trim()) || /\bamulet of silver and turquoise$/i.test(c.trim()) || (WORN.test(c.trim()) || ON_YOU.test(c.trim())) && !STRANGE.test(c.trim());

const VERB = "(?:an? |resistance|immunity|vulnerability|advantage|disadvantage|darkvision|blindsight|truesight|tremorsense|proficiency)";
const GRANTS = new RegExp(`^(?!You\\b)([\\w'’,() -]+?) (?:also )?(?:grants?|gives?|provides?|bestows?|confers?)(?: upon| on)?(?: you| its wearer| the wearer| its wielder| the wielder| its owner| its bearer| your)? (?=${VERB})`, "i");
const BEARER = /^(?:The wearer|A creature wearing (?:it|this [\w ]+)|The bearer|The wielder|Its wearer|Whoever is attuned to [\w' ]+|The creature attuned to the [\w ]+|The creature holding the [\w ]+|A creature attuned to [\w' ]+|A creature with the [\w ]+ in its possession|You and any other creature wearing it) (has|gains|is|can't|can) /i;
/** The same sentence as if it spoke to the hero: "The ring grants resistance to..." becomes "You have resistance to...". */
function plainly (t: string): string {
	let s = t.replace(/^(?:Your|The) [\w ,]+?,? (?:and )?giving you (?=(?:advantage|disadvantage|resistance|immunity)\b)/i, "You have ").replace(/^The armor improves your combat readiness, granting you (?=an? )/i, "You have ").replace(/^You are also (?=\w)/, "You are ").replace(/^(?:In addition|Additionally|Moreover|Furthermore), (.)/, (_, c: string) => c.toUpperCase()).replace(/\bYou're\b/g, "You are").replace(/\byou're\b/g, "you are").replace(/\bYou've\b/g, "You have").replace(/^And /, "");
	const g = GRANTS.exec(s);
	if (g && !/\b(?:creature|ally|allies|target|spell|which)\b/i.test(g[1])) s = `You have ${s.slice(g[0].length)}`;
	s = s.replace(BEARER, (_, v: string) => `You ${({has: "have", gains: "gain", is: "are"} as Record<string, string>)[v.toLowerCase()] ?? v} `);
	return s;
}

/** Everything one sentence, or a part of it, does. `null` as soon as a part of it isn't understood. */
function parse (text: string, when: string, b: Reads, i: Ent, s: Said): Effect[] | null {
	let t = text.trim().replace(/\.$/, "").replace(/\. and (?=you\b)/, " and ").replace(/,? while this [\w, ]+ orbits your head$/, "").replace(/^(While (?:wearing|holding|carrying|in) [^,]{3,50}?) (?=you (?:gain|have|are)\b)/i, "$1, ").replace(/^While cursed (?=you\b)/i, "While cursed, ").replace(/; when you use this (?:Fly|Swim|Climb) Speed, .+$/i, ""), w = when;
	if (/^If you(?: are|'re) proficient with\b/i.test(t)) return whole(t.replace(/\byou're\b/gi, "you are"), w, b, i, s);
	for (;;) {
		const m = /^(While|As long as|When|If|Whenever|So long as) ([^,]+), (?=\S)/.exec(t);
		if (!m) break;
		if (!inUse(m[2])) w = [w, `${m[1].toLowerCase()} ${m[2]}`].filter(Boolean).join(", ");
		t = upper(t.slice(m[0].length));
	}
	t = plainly(t);
	// What only explains or repeats: "as the cloak's color shifts to camouflage you", "which has no string"
	const why = /^([^,]+(?:, [^,]+)*?)(?:, (?:which|as (?:these|the|though|if)|because|in addition to the Shield's normal bonus to AC)| as your movements| as long as you aren't incapacitated| if (?:the bearer|you) (?:isn't|aren't) incapacitated)\b(?:(?!, and you).)*$/i.exec(t);
	const short = why && !/\b(?:while|when|if|unless|on|in|to|against)$/i.test(why[1]) ? why[1] : t;
	if (short !== t && !/^(?:while|as long as|if)\b/i.test(t.slice(short.length).trim().replace(/^,? ?(?:as long as you aren't|if (?:the bearer|you) (?:isn't|aren't)) incapacitated$/i, ""))) t = short;
	const end = /^(.+?),? (while|as long as|when|so long as) ((?:you|it|the|this|these|both|wearing|holding|wielding|carrying|attuned)\b[^,]*)$/i.exec(t);
	if (end && inUse(end[3])) t = end[1];
	const r = whole(t, w, b, i, s);
	if (r) return r;
	// "You have resistance to fire damage and are immune to exhaustion": every part must be understood by itself
	const verb = /^(You (?:also )?(?:have|gain|are|know|can't be))\b/.exec(t)?.[1];
	const own = extraDamage(t, w, i);
	if (own) { const x = own.map((e): Effect => ({says: `extra:${e.dice} ${e.type}${e.when ? ` ${e.when}` : ""}${e.instead ? " (instead)" : ""}`, run: (b, o, me) => { hooksOf.get(b)!.extras.push(y => (y !== "unarmed" && keyOf(y) === keyOf(me) ? {...e, from: o.src} : null)); }})), front = /^(.+?),? and (?:it|on a hit|the \w+) /i.exec(t.slice(0, t.search(MORE)))?.[1], y = front ? parse(front, w, b, i, s) : []; if (isWeapon(i) && (y || !front)) return [...y ?? [], ...x]; if (front && !y) return null; }
	for (const m of [...t.matchAll(/(?:, (?:and |but )?|; (?:and )?| and | but )/g)].reverse()) {
		const left = t.slice(0, m.index), rest = t.slice(m.index! + m[0].length);
		if (!rest || !left) continue;
		const alone = /^(?:you|your|it|its|the(?! ability to\b)|this|if|while|when|wearing|attacks with|using a)\b/i.test(rest);
		const right = alone ? upper(rest) : /^(?:are|have|gain|can|can't|know|take|ignore|don't|leave|remain|gains?)\b/i.test(rest) ? `You ${rest}` : verb ? `${verb} ${rest}` : "";
		if (!right) continue;
		// A condition at the start holds for the whole sentence
		const y = parse(right, w, b, i, s), x = y && parse(left, w, b, i, s);
		if (x && y) return [...x, ...y];
	}
	// "You can fly, but only in dim light": a condition behind the rule
	const late = /^(You .+?),? ((?:while|when|if|as long as|unless|against|made) .+)$/i.exec(t);
	if (late && !/,| and you /.test(late[2])) { const x = whole(late[1], [w, late[2]].filter(Boolean).join(", "), b, i, s); if (x) return x; }
	return null;
}
function whole (t: string, w: string, b: Reads, i: Ent, s: Said): Effect[] | null {
	const own = weaponBonus(t, w, i, s.text);
	if (own) return own;
	for (const [re, read] of WORDINGS) { const m = re.exec(t); if (m) { const r = read(m, w, b, i); if (r) return r; } }
	if (HARMLESS.test(t)) return [{says: `text: ${t}`, run: () => { /* on the card */ }}];
	if (NOTHING_TO_COUNT.test(t) && !/\bbonus\b|\+\d|advantage|resistan|immun|proficien|(?:swim|fly|climb|burrow)\w* speed (?:of|equal)|darkvision|blindsight|truesight|, (?:and )?you (?:gain|have|are)\b/i.test(t)) return [{says: `text: ${t}`, run: () => { /* on the card */ }}];
	// The general readers may swallow a second rule as if it were a condition, and "increases to +2" is a number the data has
	if (w || /,? and (?:you|makes)\b|, you are\b/.test(t) || /\bincreases? (?:to|by)\b/i.test(t)) return null;
	const g = readOne({...s, text: `${t}.`, passing: false}, b);
	return g?.apply ? [{says: `reader: ${t}`, run: (x, o) => (g.when === "finish" ? x.onFinish(() => g.apply!(x, o)) : g.apply!(x, o))}] : null;
}

// ---------------------------------------------------------------- the whole item

/** Something the player does first, or that wears off: what follows it isn't always there. */
const FOR_A_WHILE = /\b(?:for|lasts?(?: for)?) (?:up to |the next )?(?:\d+|one|a|1?d\d+(?: \+ \d+)?|\d+d\d+(?: \+ \d+)?) ?(?:minutes?|hours?|rounds?|days?)\b|\bfor (?:the|that|its) duration\b|\buntil\b|\blasts? (?:for|until)\b/i;
const DOES = /\b(?:as an? (?:bonus )?action|as a reaction|use (?:an|your|a) (?:bonus action|reaction|action)|(?:magic|utilize|bonus|study) action|can expend|expending|command word|you can cast|when you cast|you can use(?! (?:it|the [\w ]+|this [\w ]+) as an? (?:Holy Symbol|(?:\w+ )?focus)))\b/i;
/** Casting a spell from an item changes nothing about whoever holds it. */
const ONLY_CASTS = /\bcast\b/i;
/** A curse goes on for as long as the item is somebody's. */
const lifted = (t: string): string => t.replace(/\buntil (?:the curse is broken|you are targeted by (?:a|the) remove curse)\b/gi, "");
const AFTER = /^(?:The (?:chosen|affected)|For (?:the|that) duration|During (?:this|that)|While (?:transformed|in this|active|the (?:armor|suit|rune) is))/;
/** A line before a list that only says the item is in use. */
const introFine = (t: string): boolean => {
	if (!t) return true;
	// "When the warhammer reaches an awakened state, it gains the following properties": the data has an item of its own for each state
	if (/^(?:When the [\w' -]+ reaches an? (?:awakened|exalted) state, it gains the following (?:additional )?properties:|In its Dormant State, the \w+ has the following properties:|The \w+ grants the following benefits in its dormant state:)$/i.test(t)) return true;
	if (/^(?:(?:While|When) (?:you are |you're )?attuned to the \w+, y|Y)our alignment (?:is|becomes|changes to) [\w ]+, and you gain the following (?:benefits|traits):$/.test(t)) return true;
	if (/^To attune to this item, you must first [\w ]+, unlocking the following properties\.$/.test(t)) return true;
	if (FOR_A_WHILE.test(t) || DOES.test(t)) return false;
	const m = /^(?:In addition, |Additionally, )?(?:(?:While|When|If|As long as|Once) ([^,]+), )?(?:you (?:also )?(?:gain|have|can access|get|receive|benefit from)|it (?:grants|gives|has|provides)|the [\w' -]+ (?:grants|gives|has)|this [\w' -]+ (?:grants|gives|has)|[\w' ]+ has)(?: you)? .*\b(?:benefits?|properties|property|effects?|abilities|traits?)\b.*[:.]?$/i.exec(t);
	if (!m) return /^(?:You gain (?:these|the following) benefits while (?:wearing|holding) [\w' ]+\.|The [\w' ]+ has the following (?:additional )?properties[.:]?)$/i.test(t);
	return !m[1] || inUse(m[1]);
};

/** "You gain resistance to fire damage and can, as an action, cast thunderwave": the first half holds, the second is something to do. */
function lasting (t: string, b: Reads, i: Ent, s: Said, passing: boolean): Effect[] | null {
	if (!passing && !DOES.test(t)) return parse(t, "", b, i, s);
	for (const m of t.matchAll(/,? and (?=(?:you can|can|it allows you to|each time|when|if|whenever)\b)/g)) {
		const left = t.slice(0, m.index), right = t.slice(m.index);
		if (DOES.test(left) || FOR_A_WHILE.test(left) || !(DOES.test(right) || FOR_A_WHILE.test(right) || /each time/.test(right))) continue;
		const x = parse(left, "", b, i, s);
		if (x) return x;
	}
	const extra = isWeapon(i) && !FOR_A_WHILE.test(t) && /\b(?:expend|you can)\b/.test(t) ? parse(t, "", b, i, s) : null;
	return extra?.every(e => e.says.startsWith("extra:")) ? extra : null;
}

const cache = new WeakMap<Ent, Map<string, ItemLine[]>>();
/** Every sentence of an item that is always true while it works, with what it does. `effects` is null for one that isn't understood. */
export function itemLines (i: Ent, b: Reads): ItemLine[] {
	const by = cache.get(i) ?? new Map<string, ItemLine[]>();
	cache.set(i, by);
	const had = by.get(b.coreSource);
	if (had) return had;
	const out: ItemLine[] = [];
	let at = -1, acting = false;
	for (const s of said(i.entries)) {
		if (s.at !== at) { at = s.at; acting = false; }
		const full = lifted(s.full), passing = FOR_A_WHILE.test(full) || AFTER.test(full), effects = lasting(lifted(s.text), b, i, s, passing);
		// More damage "while the sword is ablaze" is only ever offered, never counted by itself
		const doubt = (acting || !introFine(s.intro)) && !effects?.every(e => /^extra:.* while /.test(e.says) || e.says.startsWith(`prof:${i.name} if `));
		if (passing || DOES.test(full) && !ONLY_CASTS.test(full)) acting = true;
		out.push({s, effects, ...(doubt && {doubt})});
	}
	by.set(b.coreSource, out);
	return out;
}
