// What the smart search looks at beyond a name: an entry's own text, its book, its school or damage type. Prepared once per entry.
import {plain, speciesName, wearing, type Character, type Db, type Ent, type Kind, type Sheet} from "../../../engine/index.ts";
import {SCHOOL} from "./facts.ts";
import {tidy} from "./search.ts";

/** What the hero is: a species, or the creature a sidekick was before. */
export const kin = (s: Sheet): string => (s.species ? speciesName(s.species) : s.sidekick?.name ?? "");

/** A saved hero in a few words: "Hill Dwarf Cleric 3". */
export const heroLine = (db: Db, c: Character): string => wearing(db, c, () => {
	const e = c.species && db.get("species", c.picks["sp:lineage"]?.[0] ?? c.species), beast = db.get("creature", c.picks[`${c.levels[0]?.cls}:creature`]?.[0] ?? "");
	const classes = [...Map.groupBy(c.levels, l => l.cls)].map(([cls, l]) => `${db.get("class", cls)?.name ?? ""} ${l.length}`).join(", ");
	return [beast?.name ?? (e && speciesName(e)), classes].filter(Boolean).join(" ") || "Just begun";
});

/** What sets an earlier version apart from the hero as they are now, in plain words. */
export function apart (then: Character, now: Character): string {
	const out: string[] = [], by = now.levels.length - then.levels.length;
	if (by) out.push(`${Math.abs(by)} ${Math.abs(by) === 1 ? "level" : "levels"} ${by > 0 ? "lower" : "higher"}`);
	if (then.name !== now.name) out.push(then.name ? `called ${then.name}` : "without a name");
	if (then.species !== now.species) out.push("another species");
	if (then.background !== now.background) out.push("another background");
	if (then.levels[0]?.cls !== now.levels[0]?.cls) out.push("another class");
	if (JSON.stringify(then.abilities.scores) !== JSON.stringify(now.abilities.scores)) out.push("other ability scores");
	const picks = [...new Set([...Object.keys(then.picks), ...Object.keys(now.picks)])].filter(k => JSON.stringify([...then.picks[k] ?? []].sort()) !== JSON.stringify([...now.picks[k] ?? []].sort())).length;
	if (picks) out.push(`${picks} ${picks === 1 ? "choice" : "choices"} different`);
	if (JSON.stringify([then.gear, then.made, then.dropped ?? [], then.used ?? {}, then.coins, then.purse ?? 0, then.worn, then.attuned ?? []]) !== JSON.stringify([now.gear, now.made, now.dropped ?? [], now.used ?? {}, now.coins, now.purse ?? 0, now.worn, now.attuned ?? []])) out.push("other gear");
	if (JSON.stringify([then.dm, then.extras ?? []]) !== JSON.stringify([now.dm, now.extras ?? []])) out.push("other DM changes");
	if (JSON.stringify(then.groups ?? []) !== JSON.stringify(now.groups ?? [])) out.push("other groups or renown");
	if (JSON.stringify(then.bastion ?? {}) !== JSON.stringify(now.bastion ?? {})) out.push("another Bastion");
	if (JSON.stringify(then.own ?? []) !== JSON.stringify(now.own ?? [])) out.push("other homemade things");
	const {portrait: a, ...was} = then.details, {portrait: b, ...is} = now.details;
	if (a !== b) out.push("another picture");
	if (JSON.stringify(was) !== JSON.stringify(is)) out.push("other notes or story");
	return out.join(", ") || "The same as now";
}

const seen = new WeakMap<Ent, string>();
export function about (db: Db, kind?: Kind, uid?: string): string {
	const e = kind && uid ? db.get(kind, uid) : undefined;
	if (!e) return "";
	const had = seen.get(e);
	if (had != null) return had;
	const words = [db.bookName(e.source), SCHOOL[e.school] ?? "", ...(e.damageInflict ?? []), ...(e.conditionInflict ?? []), e.rarity ?? "", e.weaponCategory ?? "", e.typicalSpeakers ?? ""].flat().join(" ");
	const text: string[] = [];
	const walk = (x: any): void => { if (typeof x === "string") text.push(x); else if (Array.isArray(x)) x.forEach(walk); else if (x && typeof x === "object") for (const [k, v] of Object.entries(x)) if (k !== "type" && k !== "source" && !k.startsWith("_")) walk(v); };
	if (e._lore) walk(e._lore);
	walk(e.entries ?? [e.trait, e.action, e.bonus, e.reaction]);
	const out = tidy(`${words} ${plain(text.join(" "))}`);
	seen.set(e, out);
	return out;
}
