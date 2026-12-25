// Reads the data's spell filters, e.g. "level=1|school=E;D" or "level=0|class=Wizard".
import type {Db} from "../loader/load.ts";
import type {Ent} from "../loader/copy.ts";
import type {Edition} from "../model.ts";

export interface SpellFilter { levels?: number[]; classes?: string[]; schools?: string[]; ritual?: boolean; attack?: string[]; subclasses?: string[]; sources?: string[]; notSources?: string[]; damage?: string[]; saves?: string[]; /** Which printing of the class is meant, for classes whose list differs by book. */ own?: string }

export function parseSpellFilter (s: string): SpellFilter {
	const f: SpellFilter = {};
	// No filter at all means any spell
	for (const part of s.split("|").filter(Boolean)) {
		const [key, raw] = part.split("=").map(x => x.trim());
		const vals = (raw || "").split(";").map(x => x.trim()).filter(Boolean);
		switch (key.toLowerCase()) {
			case "level": f.levels = vals.map(Number); break;
			case "class": f.classes = vals.map(v => v.toLowerCase()); break;
			case "school": f.schools = vals.map(v => v.toUpperCase()); break;
			case "components & miscellaneous": case "components": case "miscellaneous":
				if (vals.some(v => v.toLowerCase() !== "ritual")) throw new Error(`Unknown spell filter "${s}"`);
				f.ritual = true;
				break;
			case "damage type": f.damage = vals.map(v => v.toLowerCase()); break;
			case "saving throw": f.saves = vals.map(v => v.toLowerCase()); break;
			case "spell attack": f.attack = vals.map(v => v.toUpperCase()); break;
			case "subclass": f.subclasses = vals.map(v => v.toLowerCase()); break;
			case "source":
				f.sources = vals.filter(v => !v.startsWith("!")).map(v => v.toLowerCase());
				f.notSources = vals.filter(v => v.startsWith("!")).map(v => v.slice(1).toLowerCase());
				break;
			default: throw new Error(`Unknown spell filter "${s}"`);
		}
	}
	return f;
}

const CLASS_SOURCE: Record<Edition, string> = {"2014": "PHB", "2024": "XPHB"};

/** Whether a spell is on a class's list in this edition. */
export function onClassList (spell: Ent, cls: string, edition: Edition, own?: string): boolean {
	// Made at this table without naming a class: every class may learn it
	if (spell._mine && !Object.keys(spell._lists?.class?.own ?? {a: 1}).length) return true;
	const wanted = cls.toLowerCase();
	// Books after the Player's Handbook add spells to its classes; the data keeps those apart as "classVariant"
	return [spell._lists?.class, spell._lists?.classVariant].some(lists => lists && Object.keys(lists)
		.filter(s => s === own || s === CLASS_SOURCE[edition] || (s !== "PHB" && s !== "XPHB" && s !== "WoW"))
		.some(src => Object.keys(lists[src]).some(c => c.toLowerCase() === wanted)));
}

export function matches (spell: Ent, f: SpellFilter, edition: Edition): boolean {
	if (f.levels && !f.levels.includes(spell.level)) return false;
	if (f.schools && !f.schools.includes(spell.school)) return false;
	if (f.ritual && !spell.meta?.ritual) return false;
	if (f.attack && !(spell.spellAttack || []).some((a: string) => f.attack!.includes(a))) return false;
	if (f.sources?.length && !f.sources.includes(spell.source.toLowerCase())) return false;
	if (f.notSources?.includes(spell.source.toLowerCase())) return false;
	if (f.classes && !f.classes.some(c => onClassList(spell, c, edition, f.own))) return false;
	if (f.damage && !(spell.damageInflict || []).some((d: string) => f.damage!.includes(d))) return false;
	if (f.saves && !(spell.savingThrow || []).some((d: string) => f.saves!.includes(d))) return false;
	if (f.subclasses && !f.subclasses.some(sc => Object.values<any>(spell._lists?.subclass || {}).some(byClass => Object.values<any>(byClass).some(bySrc => Object.values<any>(bySrc).some(subs => Object.keys(subs).some(k => sc.includes(k.toLowerCase()))))))) return false;
	return true;
}

export const spellsFor = (db: Db, filters: SpellFilter[], edition: Edition, allowed: (e: Ent) => boolean): Ent[] =>
	db.all("spell").filter(s => allowed(s) && filters.some(f => matches(s, f, edition)));
