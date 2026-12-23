// Feats: who qualifies, and what taking one does.
import type {Ent} from "../loader/copy.ts";
import {ABILITY_NAME, cap, type Ability, type Option} from "../model.ts";
import {plain} from "../text.ts";
import type {Build, Owner} from "./build.ts";

/** The book writes "Magic Initiate (Cleric)" where the data has "Magic Initiate; Cleric". */
export const printed = (e: Ent): string => String(e.name ?? e.entries?.[0]?.name ?? "").replace(/^(.+); (.+)$/, "$1 ($2)");

export const FEAT_CATEGORY: Record<string, string> = {O: "Origin feat", G: "General feat", FS: "Fighting Style feat", "FS:P": "Fighting Style feat", "FS:R": "Fighting Style feat", EB: "Epic Boon feat"};

/** Why one prerequisite isn't met, or nothing if it is. */
function unmet (b: Build, p: any): string[] {
	const why: string[] = [];
	for (const [k, v] of Object.entries<any>(p)) {
		switch (k) {
			case "level": {
				const lvl = typeof v === "number" ? v : v.level;
				if (typeof v === "object" && v.class) {
					const cls = [...b.classLevels].find(([uid]) => uid.split("|")[0] === v.class.name.toLowerCase());
					if ((cls?.[1] || 0) < lvl) why.push(`${v.class.name} level ${lvl}`);
				} else if (b.now < lvl) why.push(`level ${lvl}`);
				break;
			}
			case "ability": {
				const ok = v.some((alt: Record<Ability, number>) => Object.entries(alt).every(([a, n]) => b.score(a as Ability) >= n));
				if (!ok) why.push(v.map((alt: any) => Object.entries(alt).map(([a, n]) => `${ABILITY_NAME[a as Ability]} ${n}`).join(" and ")).join(" or "));
				break;
			}
			case "proficiency":
				for (const alt of v) for (const [sort, what] of Object.entries<any>(alt)) {
					const ok = sort === "armor" ? b.armor.has(what) : sort === "weapon" ? b.weapons.has(what) : false;
					if (!ok) why.push(what === "shield" ? "Shield training" : `${cap(String(what))} ${sort === "armor" ? "armor training" : sort}`);
				}
				break;
			case "spellcasting2020": if (!b.flags.has("spellcasting")) why.push("the Spellcasting or Pact Magic feature"); break;
			case "feature": for (const f of v) if (!b.features.some(x => x.kind === "classFeature" && x.name === f)) why.push(`the ${f} feature`); break;
			case "otherSummary": why.push(plain(v.entry).replace(/^When/, "only when")); break;
			default: why.push("something this app can't check yet");
		}
	}
	return why;
}

/** The first reason a feat can't be taken, in plain words. */
export function featBlocked (b: Build, f: Ent): string | undefined {
	const base = f._versionBase ? `${f._versionBase.name}|${f._versionBase.source}`.toLowerCase() : f._uid;
	// Repeatable feats can be taken again, but Magic Initiate needs a different spell list each time
	if (b.feats.includes(f._uid) && (!f.repeatable || f._versionBase)) return f._versionBase ? "You already chose this spell list" : "You already have this feat";
	if (!f.repeatable && b.feats.includes(base)) return "You already have this feat";
	if (!f.prerequisite) return undefined;
	const tries = f.prerequisite.map((p: any) => unmet(b, p));
	if (tries.some((t: string[]) => !t.length)) return undefined;
	// Alternatives usually differ in one part only: "level 4 and Strength 13" or "level 4 and Dexterity 13"
	const shared = tries[0].filter((w: string) => tries.every((t: string[]) => t.includes(w)));
	const rest = [...new Set(tries.map((t: string[]) => t.filter(w => !shared.includes(w)).join(" and ")).filter(Boolean))];
	return `Needs ${[...shared, rest.join(" or ")].filter(Boolean).join(" and ")}`;
}

/** Feats that can be offered. A feat with versions, such as Magic Initiate, is offered as its versions. */
export function featOptions (b: Build, wanted: (f: Ent) => boolean, recommended: string[] = []): Option[] {
	const all = b.db.all("feat").filter(f => b.allowed(f));
	const split = new Set(all.filter(f => f._versionBase).map(f => `${f._versionBase.name}|${f._versionBase.source}`.toLowerCase()));
	return all.filter(f => wanted(f) && !split.has(f._uid)).map(f => ({
		id: f._uid, label: printed(f), kind: "feat" as const, uid: f._uid, note: FEAT_CATEGORY[f.category] ?? "Feat",
		blocked: featBlocked(b, f), recommended: recommended.includes(f._uid) || undefined,
	})).sort((x, y) => x.label.localeCompare(y.label));
}

/** Takes a feat: applies its fields and any hand-written rule, and adds it to the sheet. */
export function gainFeat (b: Build, uid: string, o: Omit<Owner, "ent" | "src">): void {
	const f = b.db.need("feat", uid);
	const owner: Owner = {...o, ent: f, src: {label: printed(f), kind: "feat", uid: f._uid}};
	const base = f._versionBase ? `${f._versionBase.name}|${f._versionBase.source}`.toLowerCase() : null;
	b.feats.push(f._uid);
	if (base) b.feats.push(base);
	const rule = b.rules.get(`feat:${f._uid}`) ?? (base ? b.rules.get(`feat:${base}`) : undefined);
	b.fields(f, owner, rule?.replaces);
	b.feature({uid: f._uid, kind: "feat", name: printed(f), ent: f, from: o.from, level: o.level, entries: f.entries || []});
	rule?.gain?.(b, owner);
	b.onFinish(() => b.finishOwner(owner, rule));
}
