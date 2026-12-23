// What the smart search looks at beyond a name: an entry's own text, its book, its school or damage type. Prepared once per entry.
import {plain, speciesName, type Db, type Ent, type Kind, type Sheet} from "../../../engine/index.ts";
import {SCHOOL} from "./facts.ts";
import {tidy} from "./search.ts";

/** What the hero is: a species, or the creature a sidekick was before. */
export const kin = (s: Sheet): string => (s.species ? speciesName(s.species) : s.sidekick?.name ?? "");

const seen = new WeakMap<Ent, string>();
export function about (db: Db, kind?: Kind, uid?: string): string {
	const e = kind && uid ? db.get(kind, uid) : undefined;
	if (!e) return "";
	const had = seen.get(e);
	if (had != null) return had;
	const words = [db.bookName(e.source), SCHOOL[e.school] ?? "", ...(e.damageInflict ?? []), ...(e.conditionInflict ?? []), e.rarity ?? "", e.weaponCategory ?? "", e.typicalSpeakers ?? ""].flat().join(" ");
	const text: string[] = [];
	const walk = (x: any): void => { if (typeof x === "string") text.push(x); else if (Array.isArray(x)) x.forEach(walk); else if (x && typeof x === "object") for (const [k, v] of Object.entries(x)) if (k !== "type" && k !== "source" && !k.startsWith("_")) walk(v); };
	walk(e.entries ?? [e.trait, e.action, e.bonus, e.reaction]);
	const out = tidy(`${words} ${plain(text.join(" "))}`);
	seen.set(e, out);
	return out;
}
