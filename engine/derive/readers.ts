// Reads rules straight out of the book's own sentences. The books repeat the same wordings hundreds of times, and each reader
// understands one of them completely, from the first word to the full stop. A sentence that isn't matched to its end is never
// half-applied: it is reported as open, and shown to the player as something the numbers don't include yet.
import type {Ent} from "../loader/copy.ts";
import {ABILITIES, ABILITY_NAME, cap, num, signed, sum, type Ability, type Part} from "../model.ts";
import {said, type Said} from "../text.ts";
import {SKILLS, type Build, type Owner} from "./build.ts";
import {askFeat, askImprovement, recommendedIn} from "./classes.ts";
import {hooksOf} from "./derive.ts";

type When = "gain" | "finish";
interface Reader {
	re: RegExp;
	/** Works out what the sentence says, or nothing if some word in it isn't understood. */
	read (m: RegExpExecArray, b: Pick<Build, "db" | "coreSource">, s: Said): ((b: Build, o: Owner) => void) | null;
	when?: When;
	/** Data fields that already carry this out, so the sentence only confirms them. */
	fields?: string[];
	/** Applies even though something else under the heading is temporary. */
	always?: boolean;
}

const AB = "(Strength|Dexterity|Constitution|Intelligence|Wisdom|Charisma)";
const abilityOf = (name: string): Ability => ABILITIES.find(a => ABILITY_NAME[a] === name)!;
const N: Record<string, number> = {a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, any: 1, another: 1};
const count = (w: string): number => N[w.toLowerCase()] ?? Number(w);
/** "A, B, and C" as a list. */
export const list = (s: string): string[] => s.replace(/,? (?:and|or|and\/or) /g, ", ").split(/, ?/).map(x => x.trim().replace(/^(?:the|a|an|your|with|in|to) /i, "")).filter(Boolean);
const skillsIn = (s: string): string[] | null => { const l = list(s).map(x => x.toLowerCase()); return l.length && l.every(x => x in SKILLS) ? l : null; };
export const DAMAGE_TYPES = ["acid", "bludgeoning", "cold", "fire", "force", "lightning", "necrotic", "piercing", "poison", "psychic", "radiant", "slashing", "thunder"];
const CONDITIONS = ["blinded", "charmed", "deafened", "exhaustion", "frightened", "grappled", "incapacitated", "invisible", "paralyzed", "petrified", "poisoned", "prone", "restrained", "stunned", "unconscious"];
export const damageIn = (s: string): string[] | null => { const l = list(s.replace(/ damage/g, "")).map(x => x.toLowerCase()); return l.length && l.every(x => DAMAGE_TYPES.includes(x)) ? l : null; };
export const conditionsIn = (s: string): string[] | null => { const l = list(s.replace(/ conditions?/g, "")).map(x => x.toLowerCase()); return l.length && l.every(x => CONDITIONS.includes(x)) ? l : null; };

const ARMOR: Record<string, string> = {"light armor": "light", "medium armor": "medium", "heavy armor": "heavy", "shields": "shield", "shield": "shield", "all armor": "all", "light": "light", "medium": "medium", "heavy": "heavy"};
type Train = (b: Build, o: Owner) => void;
/** One thing a character can be proficient with: a kind of armor, weapons, a named weapon or a tool. */
export function training (word: string, b: Pick<Build, "db" | "coreSource">): Train | null {
	const w = word.toLowerCase().replace(/^(?:training|proficiency) with /, "").replace(/^(?:the|all) (?!armor)/, "").replace(/’/g, "'");
	if (ARMOR[w]) return (x, o) => { for (const k of ARMOR[w] === "all" ? ["light", "medium", "heavy"] : [ARMOR[w]]) x.trainArmor(k, o.src); };
	const kind = /^(simple|martial) (?:melee |ranged )?weapons?$/.exec(w);
	if (kind && !/melee|ranged/.test(w)) return (x, o) => x.trainWeapon(kind[1], `${cap(kind[1])} weapons`, o.src);
	if (w === "improvised weapons") return (x, o) => x.trainWeapon("improvised", "Improvised weapons", o.src);
	if (w === "firearms") return (x, o) => x.trainWeapon("firearms", "Firearms", o.src);
	const any = /^(one|two|three|an?) (?:types? of |kinds? of |other )?(artisan's tools?|musical instruments?|gaming sets?|tools?)(?: of your choice)?$/.exec(w);
	if (any) {
		const type = /artisan/.test(any[2]) ? "AT" : /musical/.test(any[2]) ? "INS" : /gaming/.test(any[2]) ? "GS" : undefined;
		return (x, o) => x.askProf(`${o.id}:tool`, "tool", x.toolList(type).map(i => i.name.toLowerCase()), count(any[1]), o);
	}
	for (const name of [w, w.replace(/s$/, ""), w.replace(/ves$/, "f")]) {
		const i = b.db.get("item", `${name}|${b.coreSource}`) ?? b.db.get("item", `${name}|phb`) ?? b.db.get("item", `${name}|xphb`);
		if (!i) continue;
		if (i.weapon) return (x, o) => x.trainWeapon(i.name.toLowerCase(), i.name, o.src);
		if (/^(AT|INS|GS|T)(\||$)/.test(i.type || "")) return (x, o) => x.trainTool(i._uid, o.src);
	}
	return null;
}
const trainAll = (words: string[], b: Pick<Build, "db" | "coreSource">): Train | null => {
	const got = words.map(w => training(w, b));
	return got.length && got.every(Boolean) ? (x, o) => { for (const g of got) g!(x, o); } : null;
};

/** Whether the data already carries a sentence as a field. A plain walking speed says nothing about climbing. */
export function inField (e: Ent, field: string, sentence: string): boolean {
	if (e[field] == null) return false;
	const way = field === "speed" && /\b(climb|swim|fly|burrow)\w* speed/i.exec(sentence)?.[1].toLowerCase();
	return !way || e.speed[way] != null;
}
const SPEED: Record<string, string> = {climb: "Climb", climbing: "Climb", swim: "Swim", swimming: "Swim", fly: "Fly", flying: "Fly", burrow: "Burrow", burrowing: "Burrow"};
const SPELLS = String.raw`((?:the )?[\w' ,/-]+?)`;

export const READERS: Reader[] = [
	// ---- class milestones, the same for every class
	{
		re: /^You can increase one ability score of your choice by 2, or you can increase two ability scores of your choice by 1\.$/,
		read: () => (b, o) => askImprovement(b, o),
	},
	{
		re: /^You gain (the Ability Score Improvement feat|an Epic Boon feat) or another feat of your choice for which you qualify\.$/,
		read: m => (b, o) => askFeat(b, o, m[1].startsWith("the")
			? {title: `Level ${b.now}: a feat`, ask: "Take Ability Score Improvement, or any other feat you qualify for.", wanted: () => true}
			: {title: "Epic Boon", ask: "Take an Epic Boon, or any other feat you qualify for.", wanted: () => true, recommended: [...recommendedIn(o.ent.entries)]}),
	},
	{
		re: /^You gain (?:one|a) feat of your choice(?: for which you qualify)?\.$/, fields: ["feats"],
		read: () => (b, o) => askFeat(b, {...o, id: `${o.id}:feat`}, {title: `${o.src.label}: feat`, ask: "Choose any feat you qualify for.", wanted: () => true}),
	},
	{
		re: /^You (?:gain|learn) (?:a|one|another) Fighting Style (?:feat|option) of your choice(?: from the fighter class)?\.$/, fields: ["featProgression", "optionalfeatureProgression"],
		read: () => () => { /* asked by the class's own progression */ },
	},

	// ---- expertise, in all its wordings
	{
		re: /^You gain Expertise in (two|one)(?: more)? of your skill proficiencies of your choice\.$/, fields: ["expertise"],
		read: (m, _b, s) => (b, o) => b.askExpertise(`${o.id}:expertise${s.from || ""}`, Object.keys(SKILLS), count(m[1]), o),
	},
	{
		re: /^Choose (one|two)(?: more)? of your (?:other )?(?:skill proficiencies|proficiencies)(?: with which you lack Expertise)?(, or one of your skill proficiencies and your proficiency with (.+))?\.$/, fields: ["expertise"],
		read: (m, _b, s) => (b, o) => b.askExpertise(`${o.id}:expertise${s.from || ""}`, Object.keys(SKILLS), count(m[1]), o, m[3] ? [m[3].toLowerCase()] : []),
	},
	{
		re: /^You can choose (?:another )?two (?:more )?(?:of your (?:skill )?proficiencies|skill proficiencies)( \(in skills or with thieves' tools\))? to gain this benefit\.$/,
		read: (m, _b, s) => (b, o) => b.askExpertise(`${o.id}:expertise${s.from || ""}`, Object.keys(SKILLS), 2, o, m[1] ? ["thieves' tools"] : []),
	},
	{re: /^You (?:also )?(?:gain|have) Expertise (?:in|with) (?:that skill|those skills|the chosen skill)(?:, which means .+)?\.$/i, read: () => () => { /* the sentence before it asks which */ }},
	{
		re: /^Choose one of the following skills in which you have proficiency: ([\w ,]+)\.$/,
		read: m => { const s = skillsIn(m[1]); return s && ((b, o) => b.askExpertise(`${o.id}:expertise`, s, 1, o)); },
	},

	// ---- more ways to say proficiency
	{
		re: /^You (?:also |therefore )?(?:gain|have|are|become)(?: proficiency| proficient)(?: in| with) (?:your choice of )?(one|two|three)(?: of your choice)? of (?:the following|these) skills?(?: of your choice)?: ([\w ,]+)\.$/, fields: ["skillProficiencies"],
		read: m => { const s = skillsIn(m[2]); return s && ((b, o) => b.askProf(`${o.id}:skill`, "skill", s, count(m[1]), o)); },
	},
	{
		re: /^You (?:also )?gain proficiency in (another|one|two) skills? of your choice from (?:the skill list|the list of skills|the skills) available to (\w+)s at (?:level 1|1st level)\.$/,
		read: m => (b, o) => { const from = b.classSkills(m[2], o); if (from) b.askProf(`${o.id}:skill${b.now}`, "skill", from, count(m[1]), o); },
	},
	{
		re: /^You gain one skill proficiency(?: of your choice)? and one tool proficiency of your choice\.$/, fields: ["skillProficiencies", "toolProficiencies"],
		read: () => (b, o) => { b.askProf(`${o.id}:skill`, "skill", Object.keys(SKILLS), 1, o); b.askProf(`${o.id}:tool`, "tool", b.toolList().map(i => i.name.toLowerCase()), 1, o); },
	},
	{
		re: /^You (?:also )?(?:know|learn|can (?:also )?speak, read, and write) (one|two|three)(?: additional)? languages? of your choice(?:,? (?:which you choose |chosen )?from the language tables.*)?\.$/, fields: ["languageProficiencies"],
		read: m => (b, o) => b.askLanguage(`${o.id}:language`, ["standard", "rare", "exotic"], count(m[1]), o),
	},
	{re: /^You know Druidic, the secret language of druids\.$/i, read: () => (b, o) => b.addLanguage("Druidic", o.src)},

	// ---- natural weapons
	{
		re: /^(?:When|If) you hit with (?:them|it|your \w+), (?:the strike deals|the target takes|you (?:can )?deal) (?:(\w+) damage equal to )?(1d\d+) \+ your Strength modifier(?: (\w+) damage)?(?:, instead of .+| instead of .+|, and .+)?\.$/i, always: true,
		read: m => { const t = cap((m[1] ?? m[3] ?? "").toLowerCase()); return DAMAGE_TYPES.includes(t.toLowerCase()) ? (b, o) => hooksOf.get(b)!.unarmed.push({dice: m[2], src: o.src, type: t, when: `with your ${o.src.label.toLowerCase()}`}) : null; },
	},
	{
		re: /^You are proficient with your unarmed strikes, which deal (1d\d+) (\w+) damage on a hit\.$/i,
		read: m => (b, o) => hooksOf.get(b)!.unarmed.push({dice: m[1], src: o.src, type: cap(m[2])}),
	},
	{re: /^Your Unarmed Strikes deal (\w+) damage instead of Bludgeoning damage\.$/, read: m => (b, o) => b.note("attack", `Unarmed Strikes deal ${m[1]} damage`, o.src)},
	{re: /^Your (?:walking )?speed is(?:n't| not) reduced by wearing heavy armor\.$/i, read: () => (b, o) => b.flag("heavy armor never slows", o.src)},
	{
		// "This damage increases by 1d10 when you reach 5th level (2d10), 11th level (3d10), and 17th level (4d10)."
		re: /^.*\b(?:damage|dice|die|points?|healing)\b.*\bincreas(?:e|es|ing)\b.*\b(?:levels? \d+|\d+\w\w level)\b.*\.$/i, when: "finish", always: true,
		read: (_m, _b, s) => {
			const by = [...s.full.matchAll(/(\d+)(?:st|nd|rd|th)? ?(?:level )?\((\d+d\d+)\)/g)].map(x => [Number(x[1]), x[2]] as const);
			for (const x of s.full.matchAll(/(?:to )?(\d+d\d+) at (\d+)\w\w level/g)) by.push([Number(x[2]), x[1]] as const);
			if (by.length < 2) return null;
			return (b, o) => { const l = o.cls ? b.clsLevel(o) : b.level; const now = by.filter(x => x[0] <= l).sort((x, y) => x[0] - y[0]).at(-1); if (now) b.show(o, {label: "Now", num: num(Number(now[1].split("d")[0]), `Level ${now[0]}`), unit: `d${now[1].split("d")[1]}`}); };
		},
	},

	// ---- body
	{re: /^You count as one size larger when determining (?:your|the weight you can).+\.$/, read: () => b => { b.carrySize = Math.max(b.carrySize, 1); }},
	{
		re: /^Your hit point maximum increases by (\d+),? and (?:it )?increases by \1(?: again)? (?:every time|whenever|each time) you gain a level\.$/i, when: "finish",
		read: m => (b, o) => { b.hp.push({label: `${o.src.label}: ${m[1]} per level`, value: Number(m[1]) * b.level, src: o.src}); },
	},
	{
		re: /^You (?:gain|have) a \+(\d) bonus to (?:your )?(?:AC|Armor Class)( when you're not wearing heavy armor| while you aren't wearing heavy armor)?\.$/i,
		read: m => (b, o) => { b.acBonus.push({value: Number(m[1]), src: o.src, when: s => !m[2] || !s.armor || !/^HA/.test(String(s.armor.type))}); },
	},
	{
		re: /^(?:Your|You|While you aren't wearing armor, your) .*?(?:gives? you|have) a base (?:AC|Armor Class) of (\d+) \+ your (Dexterity|Constitution) modifier\.$/i, fields: [],
		read: m => (b, o) => b.addArmorFormula(o, Number(m[1]), [abilityOf(cap(m[2]))]),
	},
	{
		re: /^You have a flying speed (?:of (\d+) feet|equal to your walking speed)(?: while you aren't wearing (?:medium or )?heavy armor| while you aren't wearing (?:medium or heavy )?armor)?\.$/i, fields: ["speed"],
		read: (m, _b, s) => (b, o) => {
			m[1] ? b.moveFixed("Fly", Number(m[1]), o.src) : b.moveAs("Fly", 1, o.src);
			const but = /wearing (medium or heavy |heavy )?armor/.exec(s.text);
			if (but) b.noSpeedIn.set("Fly", {armor: !but[1] ? ["LA", "MA", "HA"] : /medium/.test(but[1]) ? ["MA", "HA"] : ["HA"], from: o.src});
		},
	},
	{
		re: /^(?:To use this speed, you can't be wearing|You can't use (?:this|your) (?:flying|climbing) speed (?:while you wear|if you're wearing|while wearing)) medium or heavy armor\.$/i, always: true,
		read: () => (b, o) => b.noSpeedIn.set(/climbing speed/.test(JSON.stringify(o.ent.entries)) && !/flying speed/.test(JSON.stringify(o.ent.entries)) ? "Climb" : "Fly", {armor: ["MA", "HA"], from: o.src}),
	},
	{re: /^You also have a climbing speed of (\d+) feet as long as you are not encumbered or wearing heavy armor\.$/i, fields: ["speed"], read: m => (b, o) => { b.moveFixed("Climb", Number(m[1]), o.src); b.noSpeedIn.set("Climb", {armor: ["HA"], from: o.src}); }},
	{
		re: /^You have resistance to one of the following damage types(?: of your choice| \(choose when you (?:gain|select) this feat\))?: ([\w ,]+?)(?: \(choose when you (?:gain|select) this feat\))?\.$/i, fields: ["resist"],
		read: m => { const t = damageIn(m[1]); return t && ((b, o) => b.resistField([{choose: {from: t}}], o)); },
	},
	{
		re: /^Your (?:base )?(?:walking |ground )?speed increases to (\d+) feet\.$/i, fields: ["speed"],
		read: m => (b, o) => { const now = b.speed.reduce((t, p) => t + p.value, 0); if (Number(m[1]) > now) b.speed.push({label: o.src.label, value: Number(m[1]) - now, src: o.src}); },
	},

	// ---- dice that grow with level, shown once they have grown
	{
		re: /^(The|Your|This) ([\w' ]*?(?:damage|dice|die|hit points gained[\w ]*|bonus)[\w' ]*?) (?:both )?(?:increases?|becomes?)(?: to)? (?:an? )?(\+?\d*d?\d+)(?: when you reach (\d+)\w* level(?: in this class)?)?\.$/i, when: "finish", always: true,
		read: (m, _b, s) => (b, o) => {
			if (b.clsLevel(o) < Math.max(Number(m[4] ?? 0), s.from)) return;
			const d = /^(\d+)(d\d+)$/.exec(m[3]) ?? /^()(d\d+)$/.exec(m[3]);
			b.show(o, {label: cap(m[2].charAt(0)) + m[2].slice(1), num: num(d ? Number(d[1] || 1) : Number(m[3].replace("+", "")), `Level ${Math.max(Number(m[4] ?? 0), s.from)}`), unit: d?.[2], plus: m[3].startsWith("+")});
		},
	},

	// ---- proficiency
	{
		re: /^You (?:also )?(?:gain|have|are) (?:proficiency|proficient) in (?:the )?([\w ,]+?) skills?(?: if you don't already have it)?\.$/, fields: ["skillProficiencies"],
		read: m => { const s = skillsIn(m[1]); if (!s) return null; return / or /.test(m[1]) ? (b, o) => b.askProf(`${o.id}:skill`, "skill", s, 1, o) : (b, o) => { for (const x of s) b.trainSkill(x, o.src); }; },
	},
	{
		re: /^You (?:also )?(?:gain|have) proficiency in (one|two|three|four) (?:of the following )?skills?(?: of your choice)?(?: from the following list)?: ([\w ,]+)\.$/, fields: ["skillProficiencies"],
		read: m => { const s = skillsIn(m[2]); return s && ((b, o) => b.askProf(`${o.id}:skill`, "skill", s, count(m[1]), o)); },
	},
	{
		re: /^You (?:also )?(?:gain|have) proficiency in (one|two|three|four)(?: additional)? skills?(?: of your choice)\.$/, fields: ["skillProficiencies", "skillToolLanguageProficiencies"],
		read: m => (b, o) => b.askProf(`${o.id}:skill`, "skill", Object.keys(SKILLS), count(m[1]), o),
	},
	{
		re: /^You (?:also )?(?:gain|have) (?:proficiency|training) with (.+?)(?: if you don't already have it)?\.$/, fields: ["toolProficiencies", "weaponProficiencies", "armorProficiencies"],
		read: (m, b) => trainAll(list(m[1].replace(/ of your choice$/, "")), b),
	},
	{
		re: new RegExp(`^You (?:also )?gain proficiency (?:in|with) (?:${AB}(?:,? and ${AB})?) saving throws\\.$`), fields: ["savingThrowProficiencies"],
		read: m => (b, o) => { for (const a of m.slice(1).filter(Boolean)) if (!b.saves.has(abilityOf(a))) b.saves.set(abilityOf(a), o.src); },
	},
	{re: /^You (?:also )?(?:gain|have) proficiency in all saving throws\.$/, read: () => (b, o) => { for (const a of ABILITIES) if (!b.saves.has(a)) b.saves.set(a, o.src); }},
	{
		re: /^You (?:also )?(?:can speak, read, and write|learn to speak, read, and write|know|learn) (Common|Abyssal|Celestial|Deep Speech|Draconic|Dwarvish|Elvish|Giant|Gnomish|Goblin|Halfling|Infernal|Orc|Primordial|Sylvan|Undercommon|Druidic|Thieves' Cant)\.$/, fields: ["languageProficiencies"],
		read: m => (b, o) => b.addLanguage(m[1], o.src),
	},
	{
		re: /^You (?:also )?learn (?:to speak, read, and write )?(one|two|three)(?: additional)? languages?(?: of your choice)?(?:, (?:which you choose )?(?:chosen )?from the (?:standard )?language tables.*)?\.$/, fields: ["languageProficiencies"],
		read: m => (b, o) => b.askLanguage(`${o.id}:language`, ["standard", "rare"], count(m[1]), o),
	},

	// ---- defenses
	{
		re: /^You (?:also )?(?:have|gain) resistance (?:to|against) ([\w, ]+? damage)( from (?:nonmagical attacks|falling))?\.$/i, fields: ["resist"],
		read: m => { const t = damageIn(m[1]); return t && ((b, o) => { for (const x of t) b.addResist(cap(x), o.src, m[2]?.trim()); }); },
	},
	{
		re: /^You (?:also )?(?:have|gain|are) (?:immunity|immune) to ([\w, ]+? damage)(?: and(?: to)? (?:the |being )?([\w]+)(?: condition)?)?\.$/i, fields: ["immune"],
		read: m => { const t = damageIn(m[1]), c = m[2] ? conditionsIn(m[2]) : []; return t && c && ((b, o) => { for (const x of t) b.addDefense("immune", cap(x), o.src); for (const x of c) b.addDefense("condition", cap(x), o.src); }); },
	},
	{
		re: /^You (?:also )?(?:have|gain|are) (?:immunity|immune) to (?:the |being )?([\w, ]+?) conditions?\.$/i, fields: ["conditionImmune"],
		read: m => { const c = conditionsIn(m[1]); return c && ((b, o) => { for (const x of c) b.addDefense("condition", cap(x), o.src); }); },
	},
	{
		re: /^You (?:also )?can't be ([\w, ]+?)\.$/, fields: ["conditionImmune"],
		read: m => { const c = conditionsIn(m[1]); return c && ((b, o) => { for (const x of c) b.addDefense("condition", cap(x), o.src); }); },
	},

	// ---- senses and speed
	{
		re: /^You (?:also )?(?:have|gain) (darkvision|blindsight|truesight|tremorsense)(?: with a range of| out to a range of| to a range of|,? with a radius of) (\d+) feet\.$/i, fields: ["darkvision", "senses", "blindsight", "bonusSenses"],
		read: m => (b, o) => b.addSense(cap(m[1].toLowerCase()), Number(m[2]), o.src),
	},
	{
		re: /^If you already have Darkvision(?: from another source| when you gain this feature)?, its range increases by (\d+) feet\.$/i, fields: ["darkvision", "senses", "bonusSenses"],
		read: m => (b, o) => b.widenSense("Darkvision", Number(m[1]), o.src),
	},
	{
		re: /^You (?:also )?(?:have|gain) a (climb|climbing|swim|swimming|fly|flying|burrow|burrowing) speed equal to your (?:walking )?speed\.$/i, fields: ["speed"],
		read: m => (b, o) => b.moveAs(SPEED[m[1].toLowerCase()], 1, o.src),
	},
	{
		re: /^You (?:also )?(?:have|gain) a (climb|climbing|swim|swimming) speed and a (climb|climbing|swim|swimming) speed(?:,? each)? equal to your (?:walking )?speed\.$/i, fields: ["speed"],
		read: m => (b, o) => { for (const x of [m[1], m[2]]) b.moveAs(SPEED[x.toLowerCase()], 1, o.src); },
	},
	{
		re: /^You (?:also )?(?:have|gain) a (climb|climbing|swim|swimming|fly|flying|burrow|burrowing) speed of (\d+) (?:feet|ft)\.$/i, fields: ["speed"],
		read: m => (b, o) => b.moveFixed(SPEED[m[1].toLowerCase()], Number(m[2]), o.src),
	},
	{
		re: /^Your (?:walking )?speed increases by (\d+) feet(?: while you aren't wearing (heavy armor|armor))?\.$/i, fields: ["speed"],
		read: m => (b, o) => b.moreSpeed(Number(m[1]), o.src, m[2] ? (m[2].toLowerCase() === "armor" ? "none" : "notHeavy") : undefined),
	},

	// ---- numbers that only need the finished scores
	{
		re: /^Your Hit Point maximum increases by (\d+)(?:,? and (?:it )?(?:increases by 1 again whenever you gain a level in this class|increases by 1 whenever you gain a (\w+) level|it increases by 1 again whenever you gain a (\w+) level))\.$/i,
		read: m => (b, o) => { const at = b.clsLevel(o); b.hp.push({label: o.src.label, value: Number(m[1]) + Math.max(0, at - (o.ent.level ?? 1)), src: o.src}); }, when: "finish",
	},
	{
		re: new RegExp(`^You (?:can (?:add|give yourself a bonus)|gain a bonus|add)(?: to your initiative rolls equal to)? ?(?:your ${AB} modifier)(?: to your initiative rolls)?\\.$`, "i"), when: "finish",
		read: (m, _b, s) => (/initiative/i.test(s.text) ? (b, o) => { b.initiative.push({...b.modPart(abilityOf(cap(m[1]))), src: o.src}); } : null),
	},
	{
		re: new RegExp(`^(?:While|If|When) you (?:aren't|are not) wearing (?:any )?armor(?: (?:or|and aren't) (?:wielding|using) a shield)?, your (?:base )?(?:AC|Armor Class) (?:equals|is|equals to) (\\d+) (?:\\+|plus) your ${AB}(?: modifier)?(?: (?:\\+|plus|and) your ${AB} modifiers?| and ${AB} modifiers?)?\\.$`, "i"),
		read: (m, _b, s) => {
			const base = Number(m[1]), abs = m.slice(2).filter(Boolean).map(x => abilityOf(cap(x)));
			const noShield = /or (?:wielding|using) a shield|aren't (?:wielding|using) a shield/i.test(s.text);
			return (b, o) => b.addArmorFormula(o, base, abs, noShield);
		},
	},

	// ---- fighting
	{
		re: /^You can attack (twice|three times|four times),? (?:rather than|instead of) once,? (?:whenever|when) you take the Attack action on your turn\.$/i,
		read: m => (b, o) => { const n = {twice: 2, "three times": 3, "four times": 4}[m[1].toLowerCase()]!; if (n > b.attackCount.value) b.attackCount = num(n, o.src.label, o.src); },
	},
	{
		re: /^Your weapon attacks score a critical hit on a roll of (?:19 or 20|18[–-]20)(?: on the d20)?\.$/i,
		read: (_m, _b, s) => (b, o) => { const n = /18/.test(s.text) ? 18 : 19; if (n < b.critOn.value) b.critOn = num(n, o.src.label, o.src); },
	},

	{
		re: /^(?:You add|Add) your (\w+) modifier (?:\(minimum of \+1\) )?to the damage you deal with any (\w+) cantrip\.$/i, when: "finish",
		read: m => (b, o) => b.show(o, {label: `Added to ${m[2]} cantrip damage`, num: sum([b.modPart(abilityOf(cap(m[1])))]), plus: true}),
	},
	{
		re: new RegExp(`^(?:When|Whenever) you roll Initiative, you can (?:add your ${AB} modifier to the roll|give yourself a bonus to the roll equal to your ${AB} modifier)\\.$`, "i"), when: "finish",
		read: m => (b, o) => { b.initiative.push({...b.modPart(abilityOf(cap(m[1] ?? m[2]))), src: o.src}); },
	},
	{
		re: /^(?!You\b)[\w' ]+ (?:grants|gives) you (Darkvision|Blindsight|Truesight|Tremorsense) with a range of (\d+) feet\.$/i, fields: ["darkvision", "senses", "blindsight", "bonusSenses"],
		read: m => (b, o) => b.addSense(cap(m[1].toLowerCase()), Number(m[2]), o.src),
	},
	{
		// Dragonmarks: a die on top of certain skills and tools, every time
		re: /^(?:.*, )?you can roll (?:a |1)d4 and add the number rolled to the ability check\.$/i, always: true,
		read: (_m, _b, s) => {
			const m = /^When(?:ever)? you make (.+? check)((?: or (?:an|any) ability check .+?)?), you can roll/i.exec(s.full);
			if (!m) return null;
			const skills = Object.keys(SKILLS).filter(k => new RegExp(`\\b${k}\\b`, "i").test(m[1]));
			const tools = /ability check (.+)$/i.exec(m[2])?.[1];
			return skills.length ? (b, o) => {
				for (const k of skills) b.note(`skill:${k}`, "You can roll 1d4 and add it", o.src);
				if (tools) b.note("checks", `You can roll 1d4 and add it to checks ${tools}`, o.src);
			} : null;
		},
	},
	{
		re: /^When you use the .+ benefit of your (.+) feat, you can roll 1d6 instead of 1d4\.$/i, when: "finish", always: true,
		read: m => (b, o) => { for (const n of b.notes) if (n.from.label.toLowerCase() === m[1].toLowerCase() && n.text.includes("1d4")) { n.text = n.text.replace("1d4", "1d6"); n.from = o.src; } },
	},
	{
		// Stonecunning, Artificer's Lore: a skill that is better about one subject
		re: new RegExp(`^Whenever you make an? ${AB} \\((\\w[\\w ]*)\\) check related to (.+?), you (?:are considered proficient in the [\\w ]+ skill and add double your proficiency bonus to the check, instead of your normal proficiency bonus|can add twice your proficiency bonus, instead of any proficiency bonus you normally apply)\\.$`, "i"), when: "finish", always: true,
		read: m => (b, o) => b.note(`skill:${m[2].toLowerCase()}`, `${signed(b.mod(abilityOf(cap(m[1]))) + 2 * b.pb)} in all when it is about ${m[3]}`, o.src),
	},
	{re: /^You can add your proficiency bonus to your initiative rolls\.$/i, when: "finish", read: () => (b, o) => { b.initiative.push({label: o.src.label, value: b.pb, src: o.src}); b.flag("proficient initiative", o.src); }},
	{
		re: new RegExp(`^Whenever you make an? (${AB}|\\w+ \\((\\w[\\w ]*)\\)) check, you gain a bonus to the check equal to your ${AB} modifier(?: \\(minimum of \\+1\\))?\\.$`, "i"),
		read: (m, _b, s) => {
			const skill = m[3]?.toLowerCase(), a = m[2] ? abilityOf(cap(m[2])) : undefined, by = abilityOf(cap(m[4])), least = /minimum of \+1/.test(s.text);
			return (b, o) => { b.skillBonus.push({on: (n, x) => (skill ? n === skill : x === a), part: () => ({label: `${ABILITY_NAME[by]} modifier`, value: least ? Math.max(1, b.mod(by)) : b.mod(by), src: o.src})}); };
		},
	},
	{
		re: new RegExp(`^You (?:can add your ${AB} modifier to your ${AB} saving throws|gain a bonus to ${AB} saving throws equal to your ${AB} modifier \\(minimum of \\+1\\))\\.$`, "i"),
		read: m => { const on = abilityOf(cap(m[2] ?? m[3])), by = abilityOf(cap(m[1] ?? m[4])), least = !!m[3]; return (b, o) => { b.saveBonus.push({on: [on], part: () => ({label: `${ABILITY_NAME[by]} modifier`, value: least ? Math.max(1, b.mod(by)) : b.mod(by), src: o.src})}); }; },
	},
	{
		re: /^When you aren't wearing armor, your base AC is (\d+) \+ (?:your )?(Dexterity|Constitution) modifier\.$/i,
		read: m => (b, o) => b.addArmorFormula(o, Number(m[1]), [abilityOf(cap(m[2]))]),
	},
	{
		re: /^(?:In addition, )?(?:when|while) you are wearing no armor(?: and not wielding a shield)?, your AC (?:is equal to|equals) (\d+) \+ your (Dexterity|Constitution) modifier(?: \+ your (Wisdom|Charisma|Constitution) modifier)?\.$/i,
		read: (m, _b, s) => (b, o) => b.addArmorFormula(o, Number(m[1]), [m[2], m[3]].filter(Boolean).map(x => abilityOf(cap(x))), /not wielding a shield/i.test(s.text)),
	},
	{
		re: /^Your base Armor Class equals (\d+) plus your (\w+) and (\w+) modifiers\.$/, always: true,
		read: m => (b, o) => b.addArmorFormula(o, Number(m[1]), [abilityOf(m[2]), abilityOf(m[3])]),
	},
	{
		re: /^(?:Your shell provides ample protection, however; it gives you|Your shell provides you|You have) a base AC of (\d+) \(your Dexterity modifier doesn't affect this number\)\.$/i,
		read: m => (b, o) => { b.addArmorFormula(o, Number(m[1]), []); b.flag("no armor", o.src); },
	},
	{re: /^Your speed increases by (\d+) feet while you (?:are not|aren't) wearing armor or wielding a shield\.$/i, read: m => (b, o) => b.moreSpeed(Number(m[1]), o.src, "none")},
	{re: /^You (?:also )?gain proficiency in the ([\w ]+) or ([\w ]+) skill \(your choice\)\.$/, fields: ["skillProficiencies"], read: m => { const s = skillsIn(`${m[1]}, ${m[2]}`); return s && ((b, o) => b.askProf(`${o.id}:skill`, "skill", s, 1, o)); }},
	{re: /^You gain proficiency in the ([\w ]+), ([\w ]+), or ([\w ]+) skill \(your choice\)\.$/, fields: ["skillProficiencies"], read: m => { const s = skillsIn([m[1], m[2], m[3]].join(", ")); return s && ((b, o) => b.askProf(`${o.id}:skill`, "skill", s, 1, o)); }},
	{re: /^You gain proficiency with (one|two|three) skills of your choice\.$/, fields: ["skillProficiencies"], read: m => (b, o) => b.askProf(`${o.id}:skill`, "skill", Object.keys(SKILLS), count(m[1]), o)},
	{
		re: /^If you already have (?:this|one of these)(?: tool)? proficienc(?:y|ies), you gain proficiency with one other type of artisan's tools of your choice(?: \(or with two other types if you have both\))?\.$/i,
		read: () => (b, o) => b.replaceKnown(o, "tool"),
	},

	// ---- advantage that always applies
	{
		re: new RegExp(`^(?:You always know which direction is north, and )?you (?:also )?have advantage on (?:an? |any |all )?(${AB} \\([\\w ]+\\)(?:,? (?:and|or|,) (?:an? |any )?(?:${AB} )?\\([\\w ]+\\))*) checks?(?: (you make|that|to|made|if you).+)?\\.$`, "i"),
		read: (m, _b, s) => {
			const names = [...m[1].matchAll(/\(([\w ]+)\)/g)].map(x => x[1].toLowerCase());
			if (!names.every(n => n in SKILLS)) return null;
			const when = / checks? (.+)\.$/.exec(s.text)?.[1];
			return (b, o) => { for (const n of names) b.note(`skill:${n}`, when ? (/^if /.test(when) ? `Advantage ${when}` : `Advantage on checks ${when}`) : "Advantage", o.src); };
		},
	},
	{
		re: /^(?:Your instincts are so honed that y|Y)ou (?:and allies within 10 feet of you )?(?:also )?have advantage on (?:(?:all )?saving throws|death saving throws|initiative rolls)(.*)\.$/i, always: false,
		read: (m, _b, s) => {
			if (/death saving/i.test(s.text)) return m[1] ? null : (b, o) => b.note("death", "Advantage on Death Saving Throws", o.src);
			if (/initiative rolls/i.test(s.text)) return m[1] ? null : (b, o) => b.note("initiative", "Advantage", o.src);
			// A second rule in the same sentence is read on its own
			if (/, and you /.test(m[1]) || !/^ (?:against|you make to|that you make|to avoid|made to avoid)/.test(m[1])) return null;
			return (b, o) => b.note("saves", `Advantage${m[1]}`, o.src);
		},
	},
	{
		re: new RegExp(`^You (?:also )?have advantage on (all )?((?:${AB}(?:, |,? and |,? or )?)+) saving throws(.*)\\.$`, "i"),
		read: m => { const abs = list(m[2]); return abs.every(a => Object.values(ABILITY_NAME).includes(a)) ? (b, o) => { for (const a of abs) b.note(`save:${abilityOf(a)}`, `Advantage${m.at(-1) ? ` on saving throws${m.at(-1)}` : ""}`, o.src); } : null; },
	},

	{re: /^You and (?:your )?allies (?:in the aura |within 10 feet of you )have Advantage on (saving throws made to avoid or end .+)\.$/, read: m => (b, o) => b.note("saves", `Advantage on ${m[1]}`, o.src)},
	{
		re: /^You and your allies have Resistance to ([\w, ]+? damage) while in your Aura of Protection\.$/,
		read: m => { const t = damageIn(m[1]); return t && ((b, o) => { for (const x of t) b.addResist(cap(x), o.src, "in your Aura of Protection"); }); },
	},

	// ---- telepathy, listed with the senses
	{
		re: /^You (?:gain|have) telepathy (?:out to|with a range of) (\d+) feet\.$/i,
		read: m => (b, o) => b.addSense("Telepathy", Number(m[1]), o.src),
	},
	{
		re: /^You (?:can (?:telepathically speak|speak telepathically|send telepathic messages) to any creature|have the magical ability to transmit your thoughts mentally to willing creatures) (?:you can see )?within (\d+) feet of you(?:rself)?(?: in this manner)?\.$/i,
		read: m => (b, o) => b.addSense("Telepathy", Number(m[1]), o.src),
	},
	{
		re: /^You (?:have telepathy with a range in feet equal to|can speak telepathically to any creature you can see, provided the creature is within a number of feet of you equal to) 10 times your level\.$/i, when: "finish", always: true,
		read: () => (b, o) => b.addSense("Telepathy", 10 * b.level, o.src),
	},
	{
		re: /^While you have this Charm, you know (?:the )?([A-Z][\w']+)(?: and ([A-Z][\w']+))?(?: language)?\.$/, always: true,
		read: m => (b, o) => { for (const l of m.slice(1).filter(Boolean)) b.addLanguage(l, o.src); },
	},

	{re: /^Your innate psychic defenses grant you advantage on (saving throws you make to avoid or end .+)\.$/i, read: m => (b, o) => b.note("saves", `Advantage on ${m[1].toLowerCase()}`, o.src)},

	// ---- spells named in a class feature
	{
		re: /^(?:You can also cast the spell|You can (?:also )?cast it) (once|twice|three times) without expending a spell slot(?:,? and you regain (?:the ability to do so|the ability to cast it in this way|all expended uses(?: of this ability)?) when you finish a (Short or Long|Long) Rest| or preparing the spell, and you regain .+)?\.$/i, when: "finish", always: true,
		read: m => (b, o) => { for (const n of namedSpells(b, o)) b.freeCast(o, n, num({once: 1, twice: 2, "three times": 3}[m[1].toLowerCase()]!, "Uses", o.src), `${m[2] ?? "Long"} Rest`); },
	},
	{
		re: /^You can cast (?:it|this spell|either spell|the spell) without expending a spell slot(?: and without (?:Material|spell) components)?, but you must finish a (Short or Long|Long) Rest before you can (?:cast it in this way|do so) again\.$/i, when: "finish", always: true,
		read: m => (b, o) => { for (const n of namedSpells(b, o)) b.freeCast(o, n, num(1, "Uses", o.src), `${m[1]} Rest`); },
	},
	{
		re: new RegExp(`^You (?:also )?always have the ${SPELLS} spells? prepared\\.$`), fields: ["additionalSpells"], always: true,
		read: (m, b) => { const u = spellUids(list(m[1]), b); return u && ((x, o) => { for (const s of u) x.addSpell({uid: s, how: "always", ability: x.castingAbility(o), from: o.src}); }); },
	},
	{
		re: new RegExp(`^You (?:also )?(?:know|learn) the ${SPELLS} cantrips?(?: if you don't already know it)?\\.$`), fields: ["additionalSpells"], always: true,
		read: (m, b) => { const u = spellUids(list(m[1]), b); return u && ((x, o) => { for (const s of u) x.addSpell({uid: s, how: "cantrip", ability: x.castingAbility(o), from: o.src}); }); },
	},
];

/** Spells this feature's own text says the hero always has. */
function namedSpells (b: Build, o: Owner): string[] {
	return said(o.ent.entries).flatMap(s => { const m = /always have (?:the )?([\w' ,/-]+?)(?: spells?)? prepared/.exec(s.full); return m ? spellUids(list(m[1]), b) ?? [] : []; });
}

export function spellUids (names: string[], b: Pick<Build, "db" | "coreSource">): string[] | null {
	const out = names.map(n => [b.coreSource, "xphb", "phb"].map(s => `${n.toLowerCase()}|${s}`).find(u => b.db.get("spell", u)) ?? b.db.all("spell").find(s => s.name.toLowerCase() === n.toLowerCase())?._uid);
	return out.length && out.every(Boolean) ? out as string[] : null;
}

/** Halves of a sentence that give something to do or notice in play, but no number. */
const HARMLESS = /^(?:Your hit point maximum can't be reduced|You don't (?:suffer|provoke|gain|require)|Magic can't put you to sleep|You (?:no longer|cease|can't be aged))|^You (?:can (?:breathe|hold your breath|see|speak|understand|communicate|move|cast|sense|hear|read)|don't need|always know|instinctively)\b/;

export function readOne (s: Said, b: Pick<Build, "db" | "coreSource">): Read | null {
	for (const r of READERS) {
		const m = r.re.exec(s.text);
		if (!m) continue;
		if (s.passing && !r.always) return null;
		const apply = r.read(m, b, s);
		if (apply) return {s, apply, when: r.when ?? "gain", fields: r.fields ?? []};
	}
	return null;
}

export interface Read { s: Said; apply: ((b: Build, o: Owner) => void) | null; when: When; fields: string[] }
const cache = new WeakMap<Ent, Map<string, Read[]>>();
/** The sentences of an entry this app understands, each with what it does. Worked out once per entry. */
export function readable (e: Ent, entries: any, b: Pick<Build, "db" | "coreSource">): Read[] {
	const by = cache.get(e) ?? new Map<string, Read[]>();
	cache.set(e, by);
	const key = `${b.coreSource}:${e._uid}`;
	const had = by.get(key);
	if (had) return had;
	const out: Read[] = [];
	for (const s of said(entries)) {
		const whole = readOne(s, b);
		if (whole) { out.push(whole); continue; }
		// "You can breathe air and water, and you have resistance to cold damage." Every half must be understood, or plainly change no number.
		const halves = s.text.replace(/\.$/, "").split(/,? and (?=you(?:r)? |it (?:has|increases))/).map(x => `${x[0].toUpperCase()}${x.slice(1)}.`);
		if (halves.length < 2) continue;
		const got = halves.map(text => readOne({...s, text}, b) ?? (HARMLESS.test(text) ? "nothing" as const : null));
		if (got.every(Boolean)) for (const g of got) if (g && g !== "nothing") out.push({...g, s});
	}
	by.set(key, out);
	return out;
}
export type {Part};
export {sum};
