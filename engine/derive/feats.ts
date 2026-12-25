// Feats: who qualifies, and what taking one does.
import type {Ent} from "../loader/copy.ts";
import {ABILITY_NAME, cap, type Ability, type Option} from "../model.ts";
import {plain} from "../text.ts";
import type {Build, Owner} from "./build.ts";
import {askFeat, progressions} from "./classes.ts";
import {matches, parseSpellFilter} from "./spellfilter.ts";
import {darkGifts} from "./worlds.ts";

/** The book writes "Magic Initiate (Cleric)" where the data has "Magic Initiate; Cleric". */
export const printed = (e: Ent): string => String(e._called ?? e.name ?? e.entries?.[0]?.name ?? "").replace(/^(.+); (.+)$/, "$1 ($2)");

export const FEAT_CATEGORY: Record<string, string> = {O: "Origin feat", G: "General feat", FS: "Fighting Style feat", "FS:P": "Fighting Style feat", "FS:R": "Fighting Style feat", EB: "Epic Boon feat", D: "Dragonmark feat", DG: "Dark Gift feat"};

const FACT = new Set(["campaign", "item", "psionics", "alignment", "culture", "membership", "group", "note", "other", "otherSummary"]);
const isKind = (name: string, want: string): boolean => name.toLowerCase() === want || new RegExp(`^${want}(?= ?[(;,])`, "i").test(name);

/** What is missing from one set of requirements, in plain words. Empty when all are met. */
function unmet (b: Build, p: any, chosen: string[] = []): string[] {
	const why: string[] = [];
	for (const [k, v] of Object.entries<any>(p)) {
		switch (k) {
			case "level": {
				const lvl = typeof v === "number" ? v : v.level;
				if (typeof v === "object" && v.class) {
					const cls = [...b.classLevels].filter(([uid]) => { const e = b.db.need("class", uid); return e.name === v.class.name || (e.reskinOf ?? []).some((r: string) => r.split("|")[0] === v.class.name); });
					if (Math.max(0, ...cls.map(x => x[1])) < lvl) why.push(`${v.class.name} level ${lvl}`);
				} else if (b.now < lvl) why.push(`level ${lvl}`);
				break;
			}
			case "ability": {
				const ok = v.some((alt: Record<Ability, number>) => Object.entries(alt).every(([a, n]) => b.score(a as Ability) >= n));
				if (!ok) why.push(v.map((alt: any) => Object.entries(alt).map(([a, n]) => `${ABILITY_NAME[a as Ability]} ${n}`).join(" and ")).join(" or "));
				break;
			}
			case "proficiency": {
				const has = (alt: any) => Object.entries<any>(alt).every(([sort, what]) => (sort === "armor" ? b.armor.has(what) : sort === "weapon" || sort === "weaponGroup" ? b.weapons.has(what) : false));
				if (!v.some(has)) why.push(v.map((alt: any) => Object.entries<any>(alt).map(([sort, what]) => (what === "shield" ? "Shield training" : `${cap(String(what))} ${sort === "armor" ? "armor training" : "weapon proficiency"}`)).join(" and ")).join(" or "));
				break;
			}
			case "spellcasting2020": case "spellcastingFeature": case "spellcastingPrepared": if (!b.flags.has("spellcasting")) why.push("the Spellcasting or Pact Magic feature"); break;
			case "spellcasting": if (!b.flags.has("spellcasting") && !b.spells.length) why.push("the ability to cast at least one spell"); break;
			case "feature": for (const f of v) if (!b.features.some(x => x.kind === "classFeature" && x.name === f) && !b.flags.has(f.toLowerCase())) why.push(`the ${f} feature`); break;
			case "race": {
				// "You are also considered an elf for any prerequisite or effect that requires you to be an elf."
				const also = [...JSON.stringify(b.species?.entries ?? "").matchAll(/You are also considered an? ([\w ]+?) for any prerequisite/g)].map(m => cap(m[1]));
				const mine = [b.species?.name, b.species?._versionBase?.name, ...also].filter(Boolean) as string[];
				const ok = v.some((r: any) => (r.name === "small race" ? (b.species?.size ?? []).includes("S") : mine.some(m => isKind(m, r.name.toLowerCase()) && (!r.subrace || m.toLowerCase().includes(r.subrace.toLowerCase())))));
				if (!ok) why.push(`the species ${v.map((r: any) => cap([r.subrace, r.name].filter(Boolean).join(" "))).join(" or ")}`);
				break;
			}
			case "background": if (!v.some((x: any) => x.name === b.background?.name)) why.push(`the ${v.map((x: any) => x.name).join(" or ")} background`); break;
			case "feat": {
				const missing = v.map((u: string): string | null => {
					const [name, src, shown] = u.toLowerCase().split("|");
					const kind = /\(([^)]+)\)$/.exec(shown ?? "")?.[1];
					if (![...b.feats, ...chosen].includes(`${name}|${src}`)) return `the feat ${cap(shown ?? name)}`;
					return !kind || b.tookAs(`${name}|${src}`, kind) ? null : `${cap(kind)} as your choice for ${cap(name)}`;
				});
				if (!missing.includes(null)) why.push(missing.join(" or "));
				break;
			}
			case "optionalfeature": for (const u of v) if (!b.options.has(u.toLowerCase()) && !chosen.includes(u.toLowerCase())) why.push(cap(u.split("|")[0])); break;
			case "pact": if (![...b.options, ...chosen].some(u => u.startsWith(`pact of the ${v.toLowerCase()}|`))) why.push(`the Pact of the ${v}`); break;
			case "spell":
				for (const s of v) {
					if (typeof s === "string") {
						// "hex/curse" also counts a warlock feature that curses, which only the player can judge
						if (/#x$/.test(s)) continue;
						const name = s.replace(/#\w$/, "").split("|")[0].toLowerCase();
						if (!b.knownSpells().some(x => x.name.toLowerCase() === name)) why.push(`the ${cap(name)} ${/#c$/.test(s) ? "cantrip" : "spell"}`);
					} else {
						const f = parseSpellFilter(s.choose);
						const hurts = /Deals Damage/i.test(s.entry), hits = /Attack Roll/i.test(s.entry);
						if (!b.knownSpells().some(x => matches(x, f, b.edition) && (!hurts || x.damageInflict?.length) && (!hits || x.spellAttack?.length))) why.push(plain(s.entry).replace(/^A /, "a "));
					}
				}
				break;
			case "featCategory": if (!b.feats.some(u => v.includes(b.db.get("feat", u)?.category))) why.push(v.includes("D") ? "a Dragonmark feat" : "a feat of the right kind"); break;
			case "exclusiveFeatCategory": if (b.feats.some(u => v.includes(b.db.get("feat", u)?.category))) why.push(v.includes("D") ? "no other Dragonmark feat" : "no other feat of its kind"); break;
			default:
				if (!FACT.has(k)) why.push("something this app can't check yet");
				else if (k === "otherSummary") { const m = /Level \d+ (\w+) "Fighting Style"/.exec(plain(v.entry)); if (m && ![...b.classLevels.keys()].some(u => u.startsWith(`${m[1].toLowerCase()}|`))) why.push(`the ${m[1]}'s Fighting Style feature`); }
				else if (k === "other" && /No other dragonmark/i.test(v) && (/Mark of/i.test(b.species?.name ?? "") || b.feats.some(u => /dragonmark|^mark of/.test(u)))) why.push("no other dragonmark");
		}
	}
	return why;
}
/** The first reason something can't be taken, in plain words. */
export function needs (b: Build, e: Ent, chosen: string[] = []): string | undefined {
	if (!e.prerequisite) return undefined;
	const tries: string[][] = e.prerequisite.map((p: any) => unmet(b, p, chosen));
	if (tries.some(t => !t.length)) return undefined;
	// Alternatives usually differ in one part only: "level 4 and Strength 13" or "level 4 and Dexterity 13"
	const shared = tries[0].filter(w => tries.every(t => t.includes(w)));
	const rest = [...new Set(tries.map(t => t.filter(w => !shared.includes(w)).join(" and ")).filter(Boolean))];
	return `Needs ${[...shared, rest.join(" or ")].filter(Boolean).join(" and ")}`;
}

/** Why a feat can't be taken, or nothing if it can. */
export function featBlocked (b: Build, f: Ent): string | undefined {
	const base = f._versionBase ? `${f._versionBase.name}|${f._versionBase.source}`.toLowerCase() : f._uid;
	// Repeatable feats can be taken again, but Magic Initiate needs a different spell list each time
	if (b.feats.includes(f._uid) && (!f.repeatable || f._versionBase)) return f._versionBase ? "You already chose this spell list" : "You already have this feat";
	if (!f.repeatable && b.feats.includes(base)) return "You already have this feat";
	return needs(b, f);
}

/** What a species or background grants under "feats": named feats, any feat, or any of one kind. Alternatives become one choice. */
export function featField (b: Build, list: any[], o: Owner, id: string, recommended: string[]): void {
	const wants = (g: any) => (f: Ent): boolean => Object.entries<any>(g).some(([k, v]) => {
		const base = f._versionBase ? `${f._versionBase.name}|${f._versionBase.source}`.toLowerCase() : "";
		if (k === "any") return true;
		if (k === "anyFromCategory") return v.category.includes(f.category);
		if (k === "choose") return v.from.map((x: string) => x.toLowerCase()).some((x: string) => x === f._uid || x === base);
		const uid = b.newest("feat", k);
		return uid === f._uid || uid === base;
	});
	const ask = (n: string, wanted: (f: Ent) => boolean, line: string) => askFeat(b, {...o, id: n}, {title: `${o.src.label}: feat`, ask: line, wanted, recommended});
	if (list.length > 1) return ask(id, f => list.some(g => wants(g)(f)), "Choose one of these feats.");
	let i = 0;
	for (const [raw, v] of Object.entries<any>(list[0])) {
		const k = v === true ? b.newest("feat", raw) : raw;
		const versions = v === true && b.db.all("feat").some(f => f._versionBase && `${f._versionBase.name}|${f._versionBase.source}`.toLowerCase() === k.toLowerCase());
		const times = v === true ? 1 : typeof v === "number" ? v : v.count ?? 1;
		for (let n = 0; n < times; n++) {
			const at = i++ ? `${id}${i}` : id;
			const dark = v === true && !versions && b.db.get("feat", k)?.category === "O" ? darkGifts(b) : [];
			const instead = dark.length ? b.pick({id: `${at}:dark`, kind: "feat", title: `${o.src.label}: a Dark Gift instead`, ask: `With your DM's permission you may take one of these in place of ${printed(b.db.need("feat", k))}.`, count: 1, optional: true, options: featOptions(b, f => dark.includes(f)), owner: o})[0] : undefined;
			if (instead) gainFeat(b, instead, {id: `${at}:dark>${instead}`, step: o.step, level: o.level, from: o.from});
			else if (v === true && !versions) gainFeat(b, k.toLowerCase(), {id: at, step: o.step, level: o.level, from: o.from});
			else ask(at, wants({[k]: v}), k === "any" ? "Choose any feat you qualify for." : k === "anyFromCategory" && v.category.join() === "O" ? "Choose an Origin feat." : "Choose a feat.");
		}
	}
}

/** Feats that can be offered. A feat with versions, such as Magic Initiate, is offered as its versions. */
export function featOptions (b: Build, wanted: (f: Ent) => boolean, recommended: string[] = []): Option[] {
	const all = b.db.all("feat").filter(f => b.allowed(f));
	const split = new Set(all.filter(f => f._versionBase).map(f => `${f._versionBase.name}|${f._versionBase.source}`.toLowerCase()));
	return all.filter(f => (wanted(f) || f._mine) && !split.has(f._uid)).map(f => ({
		id: f._uid, label: printed(f), kind: "feat" as const, uid: f._uid, note: FEAT_CATEGORY[f.category] ?? "Feat", book: f.source === b.coreSource.toUpperCase() ? undefined : b.db.bookName(f.source),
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
	b.featAt.push({uid: base ?? f._uid, id: o.id, as: base ? f.name.split("; ")[1]?.toLowerCase() : undefined});
	const rule = b.rules.get(`feat:${f._uid}`) ?? (base ? b.rules.get(`feat:${base}`) : undefined);
	b.fields(f, owner, rule?.replaces);
	b.feature({uid: f._uid, kind: "feat", name: printed(f), ent: f, from: o.from, level: o.level, entries: f.entries || []});
	const read = b.read(owner, f, f.entries, rule);
	rule?.gain?.(b, owner);
	read.gain();
	progressions(b, f, owner);
	b.onFinish(() => b.finishOwner(owner, rule));
}
