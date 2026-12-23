// Recognises sentences that a structured field already implements, and checks that the field says the same thing.
// A sentence only counts as covered if its own numbers and names agree with the field.
import type {Ent} from "../loader/copy.ts";
import {ABILITIES, ABILITY_NAME} from "../model.ts";

const lower = (x: any): string => JSON.stringify(x ?? "").toLowerCase();
const NUMBER: Record<string, number> = {one: 1, two: 2, three: 3, a: 1, an: 1};

const spellNames = (e: Ent): string[] => [...lower(e.additionalSpells).matchAll(/"([^"|]+)\|xphb/g)].map(m => m[1]);

/** Spells named in the sentence are all in the entry's spell field. */
function spellsAgree (e: Ent, named: string[]): boolean {
	const have = spellNames(e);
	return named.length > 0 && named.every(n => have.includes(n.toLowerCase()));
}

const TESTS: ((e: Ent, s: string) => boolean)[] = [
	// Senses, resistances, speed
	(e, s) => { const m = /^You have (Darkvision|Blindsight|Truesight) with a range of (\d+) feet\.$/.exec(s); return !!m && (m[1] === "Darkvision" ? e.darkvision === Number(m[2]) : e.senses?.some((x: any) => x[m[1].toLowerCase()] === Number(m[2]))); },
	(e, s) => { const m = /The range of your Darkvision increases to (\d+) feet\./.exec(s); return !!m && e.darkvision === Number(m[1]); },
	(e, s) => { const m = /^(?:You are part of a lineage that grants you supernatural abilities\. )?You have Resistance to (.+?)(?: damage)?\.$/.exec(s); return !!m && !!e.resist && m[1].replace(/ damage/g, "").split(/ and |, /).every(t => lower(e.resist).includes(t.toLowerCase())); },
	(e, s) => /^You have Resistance to the damage type determined by your Draconic Ancestry trait\.$/.test(s) && !!e.resist,
	(e, s) => { const m = /^You gain Resistance to two of the following damage types of your choice: (.+)\.$/.exec(s); return !!m && e.resist?.[0]?.choose?.count === 2 && m[1].replace(" or ", " ").split(/, ?/).every(t => e.resist[0].choose.from.includes(t.trim().toLowerCase())) && e.resist[0].choose.from.length === 9; },
	(e, s) => { const m = /^Your Speed increases to (\d+) feet\.$/.exec(s); return !!m && e.speed === Number(m[1]); },

	// Proficiencies
	(e, s) => { const m = /^You gain training with (.+?)\.$/.exec(s); return !!m && Object.keys(e.armorProficiencies?.[0] || {}).every(k => m[1].toLowerCase().includes(k)) && !!e.armorProficiencies; },
	(e, s) => /^You gain proficiency with Martial weapons\.$/.test(s) && !!e.weaponProficiencies?.[0]?.martial,
	(e, s) => /^You have proficiency with improvised weapons\.$/.test(s) && !!e.weaponProficiencies?.[0]?.improvised,
	(e, s) => /^You gain proficiency in all skills\.$/.test(s) && Object.keys(e.skillProficiencies?.[0] || {}).length === 18,
	(e, s) => /^You gain proficiency in one skill of your choice\.$/.test(s) && e.skillProficiencies?.[0]?.any === 1,
	(e, s) => { const m = /^You have proficiency in the (.+) skill\.$/.exec(s); return !!m && m[1].toLowerCase().replace(" or ", " ").split(/, ?/).every(k => lower(e.skillProficiencies).includes(k.trim())); },
	(e, s) => { const m = /^You gain proficiency with (?:the )?(.+?)(?: if you don't already have it)?\.$/.exec(s); return !!m && !!e.toolProficiencies?.[0]?.[m[1].toLowerCase()]; },
	(e, s) => /^You gain proficiency with three Musical Instruments of your choice\.$/.test(s) && e.toolProficiencies?.[0]?.anyMusicalInstrument === 3,
	(e, s) => /^You gain proficiency with three different Artisan's Tools of your choice from the Fast Crafting table\.$/.test(s) && e.toolProficiencies?.[0]?.choose?.count === 3,
	(e, s) => /^You gain proficiency in any combination of three skills or tools of your choice\.$/.test(s) && e.skillToolLanguageProficiencies?.[0]?.choose?.[0]?.count === 3,
	(e, s) => /^Choose one skill in which you (?:lack Expertise|have proficiency but lack Expertise)\.$|^You gain Expertise (?:in|with) that skill\.$/.test(s) && !!e.expertise,
	(e, s) => /^You gain an Origin feat of your choice /.test(s) && lower(e.feats).includes('"o"'),
	(e, s) => /^Your training with weapons allows you to use the mastery properties of three kinds of Simple or Martial weapons of your choice\.$/.test(s) || /^When you reach certain Fighter levels, you gain the ability to use the mastery properties of more kinds of weapons/.test(s),

	(e, s) => /^Choose one kind of (?:Artisan's Tools|Musical Instrument|Gaming Set)$/.test(s) && /any(?:ArtisansTool|MusicalInstrument|GamingSet)/.test(JSON.stringify(e.toolProficiencies)),

	// Lineages: the versions of a species are offered as one choice
	(e, s) => /^Choose (?:a lineage from|the kind of dragon from|a legacy from|one of the following (?:options|benefits))|^Your choice affects your Breath Weapon and Damage Resistance|^When you reach character levels 3 and 5, you learn a higher-level spell/.test(s) && !!e._versions,

	// Ability scores
	(e, s) => /^Increase one ability score of your choice by 2, or increase two ability scores of your choice by 1\.$|^This feat can't increase an ability score above 20\.$/.test(s) && e.ability?.length === 2,
	(e, s) => /^You can take this feat more than once\.$/.test(s) && !!e.repeatable,

	// Spells
	(e, s) => { const m = [...s.matchAll(/You (?:also )?know the (.+?) cantrips?\./g)]; return m.length > 0 && spellsAgree(e, m.flatMap(x => x[1].split(" and "))); },
	(e, s) => { const m = /^When you reach character level (3|5), you (?:also )?learn the (.+?) spell\.$/.exec(s); return !!m && lower(e.additionalSpells?.[0]?.innate?.[m[1]]).includes(m[2].toLowerCase()); },
	(e, s) => { const m = /^You (?:also )?always have the (.+?) spell prepared\.$/.exec(s); return !!m && spellsAgree(e, [m[1]]); },
	(e, s) => { const m = /^You learn the (.+?) spell\.$/.exec(s); return !!m && spellsAgree(e, [m[1]]); },
	(e, s) => { const m = /^You always have that spell and the (.+?) spell prepared\.$/.exec(s); return !!m && spellsAgree(e, [m[1]]) && lower(e.additionalSpells).includes("choose"); },
	(e, s) => { const m = /^Choose one level 1 spell from the (\w+) or (\w+) school of magic\.$/.exec(s); return !!m && lower(e.additionalSpells).includes(`school=${m[1][0] === "D" ? "e;d" : "i;n"}`); },
	(e, s) => { const m = /^You learn (two) (?:(Cleric|Druid) )?cantrips of your choice(?: from the (.+?) spell list)?\.$/.exec(s); return !!m && lower(e.additionalSpells).includes(`"count":${NUMBER[m[1]]}`) && [...(m[3] ?? m[2]).matchAll(/Cleric|Druid|Wizard/g)].every(c => lower(e.additionalSpells).includes(`class=${c[0].toLowerCase()}`)); },
	(e, s) => { const m = /^Choose a level 1 spell from (?:the (\w+) spell list|the same list you selected for this feat's cantrips)\.$/.exec(s); return !!m && lower(e.additionalSpells).includes(`level=1|class=${(m[1] ?? "").toLowerCase()}`); },
	(e, s) => /^Intelligence, Wisdom, or Charisma is your spellcasting ability for /.test(s) && lower(e.additionalSpells?.[0]?.ability).includes('["int","wis","cha"]'),
	(e, s) => { const m = /^(Intelligence|Wisdom|Charisma) is your spellcasting ability for it\.$/.exec(s); return !!m && e.additionalSpells?.[0]?.ability === ABILITIES.find(a => ABILITY_NAME[a] === m[1]); },
	(e, s) => /^(?:You always have (?:that|these) spells? prepared|You can cast it once without a spell slot, and you regain the ability to cast it in that way when you finish a Long Rest|You always have these spells prepared, and you can cast each spell once without a spell slot)/.test(s) && lower(e.additionalSpells).includes('"daily"'),
	(e, s) => /^You can cast it without a spell slot a number of times equal to your Proficiency Bonus, and you regain all expended uses when you finish a Long Rest\.$/.test(s) && lower(e.additionalSpells).includes('"pb"'),
	(e, s) => /^Once you cast either (?:spell in this way|of these spells with this trait), you can't cast that spell (?:in this way|with it) again until you finish a Long Rest\.$/.test(s) && lower(e.additionalSpells).includes('"daily"'),
	(e, s) => /^You can cast it without a spell slot or spell components, and you must finish a Long Rest before you can cast it in this way again\.$/.test(s) && lower(e.additionalSpells).includes('"daily"'),
	(e, s) => /spellcasting ability (?:for the spell )?is the ability increased by this feat\.$/.test(s) && e.additionalSpells?.[0]?.ability === "inherit",

	// Uses and save DCs the engine reads from these exact wordings
	(_e, s) => /number of times equal to your Proficiency Bonus.*regain all (?:expended uses|of them) when you finish a (?:Short or Long|Short|Long) Rest/.test(s),
	(_e, s) => /^Once you [^.]*?, you can't (?!cast|do so in this way)[^.]*? again until you (?:roll Initiative or )?finish a (?:Short or Long|Short|Long) Rest/.test(s),
];

export const fieldSentence = (e: Ent, s: string): boolean => TESTS.some(t => { try { return t(e, s); } catch { return false; } });
