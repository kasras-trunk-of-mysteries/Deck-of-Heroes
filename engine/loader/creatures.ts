// The parts of 5etools' copy rules that only stat blocks use: templates such as "Drow", spell lists, senses and skills.
// Follows the behaviour of 5etools' DataUtil.generic and DataUtil.monster (MIT licence, (c) TheGiddyLimit and contributors).
import {clone, mapStrings, type Ent} from "./copy.ts";

/** Fields a copied stat block only inherits when it asks for them. */
export const PRESERVE_ONLY_CREATURE = new Set(["legendaryGroup", "environment", "soundClip", "altArt", "variant", "dragonCastingColor", "familiar"]);
/** What an edit to "*" reaches. */
export const ALL_ENTRIES = ["action", "bonus", "reaction", "trait", "legendary", "mythic", "variant", "spellcasting", "actionHeader", "bonusHeader", "reactionHeader", "legendaryHeader", "mythicHeader"];

const list = (v: any): any[] => (Array.isArray(v) ? v : [v]);
const plus = (n: number): string => (n >= 0 ? `+${n}` : String(n));
const mod = (score: any): number => Math.floor((Number(score) - 10) / 2);
export const crNumber = (cr: any): number => {
	const v = String(cr?.cr ?? cr ?? "").trim();
	const f = /^(\d+)\/(\d+)$/.exec(v);
	return f ? Number(f[1]) / Number(f[2]) : /^\d+$/.test(v) ? Number(v) : NaN;
};
/** Proficiency Bonus by challenge rating. */
export const crPb = (cr: any): number => { const n = crNumber(cr); return Number.isNaN(n) ? 0 : n < 5 ? 2 : Math.ceil(n / 4) + 1; };

const SKILL: Record<string, string> = {
	"acrobatics": "dex", "animal handling": "wis", "arcana": "int", "athletics": "str", "deception": "cha", "history": "int", "insight": "wis", "intimidation": "cha", "investigation": "int",
	"medicine": "wis", "nature": "int", "perception": "wis", "performance": "cha", "persuasion": "cha", "religion": "int", "sleight of hand": "dex", "stealth": "dex", "survival": "wis",
};
const XP: Record<string, number> = {"0": 10, "1/8": 25, "1/4": 50, "1/2": 100, "1": 200, "2": 450, "3": 700, "4": 1100, "5": 1800, "6": 2300, "7": 2900, "8": 3900, "9": 5000, "10": 5900, "11": 7200, "12": 8400, "13": 10000, "14": 11500, "15": 13000, "16": 15000, "17": 18000, "18": 20000, "19": 22000, "20": 25000};
const USES = ["recharge", "legendary", "charges", "rest", "restLong", "daily", "weekly", "monthly", "yearly"];
const byName = (a: string, b: string): number => { const x = a.toLowerCase(), y = b.toLowerCase(); return x < y ? -1 : x > y ? 1 : 0; };

/** "the drow" or "The drow", as a template's text calls the creature it is laid over. */
function shortName (m: Ent, title: boolean): string {
	const the = m.isNamedCreature ? "" : title ? "The " : "the ";
	if (m.shortName === true) return `${the}${m.name}`;
	if (m.shortName) return `${the}${m.isNamedCreature ? m.shortName : m.shortName.toLowerCase()}`;
	const base = m.name.split(",")[0].replace(/(?:adult|ancient|young) \w+ (dragon|dracolich)/gi, "$1");
	return `${the}${m.isNamedCreature ? base.split(" ")[0] : base.toLowerCase()}`;
}
/** Sums and products such as "2 + 2.5*3". */
const reckon = (s: string): number => s.replace(/[^-+*0-9.]+/g, "").replace(/-/g, "+-").split("+").filter(Boolean).reduce((t, x) => t + x.split("*").reduce((p, y) => p * Number(y), 1), 0);
const SIZE_TIMES: Record<string, number> = {L: 2, H: 3, G: 4};
/** Fills blanks such as <$spell_dc__cha$> with the creature's own numbers. */
export function fillBlanks (v: any, m: Ent): any {
	return mapStrings(v, s => s.replace(/<\$([^$]+)\$>/g, (all, name: string) => {
		const [what, a] = name.split("__");
		switch (what) {
			case "name": return m.name;
			case "short_name": return shortName(m, false);
			case "title_short_name": return shortName(m, true);
			case "dc": case "spell_dc": return String(8 + mod(m[a]) + crPb(m.cr));
			case "damage_avg": return String(Math.floor(reckon(a.replace(/\b(str|dex|con|int|wis|cha)\b/gi, x => String(mod(m[x.toLowerCase()]))).replace(/\bsize_mult\b/g, String(SIZE_TIMES[m.size?.[0]] ?? 1)))));
			case "size_mult": return String(Math.floor((SIZE_TIMES[m.size?.[0]] ?? 1) * (a ? reckon(a) : 1)));
			case "to_hit": return plus(crPb(m.cr) + mod(m[a]));
			case "damage_mod": { const n = mod(m[a]); return n === 0 ? "" : n > 0 ? ` + ${n}` : ` - ${-n}`; }
			default: return all;
		}
	}));
}

/** The templates a copy names, joined into its own edits. Returns the fields they set outright. */
export function useTemplates (to: Ent, templates: Ent[]): Ent[] {
	const meta = to._copy;
	const found = (meta._templates as Ent[]).map(t => {
		const e = templates.find(x => x.name.toLowerCase() === t.name.toLowerCase() && x.source.toLowerCase() === t.source.toLowerCase());
		if (!e) throw new Error(`${to.name} (${to.source}): template "${t.name}" not found`);
		return clone(e);
	});
	for (const t of found) for (const [k, v] of Object.entries(t.apply._mod ?? {})) (meta._mod ??= {})[k] = meta._mod[k] ? [...list(meta._mod[k]), ...list(v)] : v;
	delete meta._templates;
	return found.map(t => t.apply._root).filter(Boolean);
}

/** Edits only stat blocks know. Returns false when the edit isn't one of them. */
export function creatureMod (to: Ent, path: string[] | null, m: any, where: string): boolean {
	const get = (): any => path?.reduce((a, k) => a?.[k], to as any);
	const set = (v: any): void => { let c = to; for (const k of path!.slice(0, -1)) c = c[k] ??= {}; c[path!.at(-1)!] = v; };
	const raise = (into: "save" | "skill", key: string, times: number, ability: string): void => {
		const total = times * crPb(to.cr) + mod(to[ability]);
		const had = (to[into] ??= {})[key];
		if (!had || Number(had) < total) to[into][key] = total >= 0 ? `+${total}` : total;
	};
	const block = (): Ent => {
		const s = m.name ? to.spellcasting?.find((x: any) => x.name === m.name) : to.spellcasting?.[0];
		if (!s) throw new Error(`${where}: no spells to edit`);
		return s;
	};
	switch (m.mode) {
		case "addSenses":
			for (const s of list(m.senses)) {
				const at = (to.senses ??= []).findIndex((x: string) => new RegExp(`${s.type} (\\d+)`, "i").test(x));
				if (at < 0) to.senses.push(`${s.type} ${s.range} ft.`);
				else if (Number(/(\d+)/.exec(to.senses[at])![1]) < s.range) to.senses[at] = `${s.type} ${s.range} ft.`;
			}
			return true;
		case "addSaves": to.save ??= {}; for (const [a, n] of Object.entries<number>(m.saves)) raise("save", a, n, a); return true;
		case "addSkills": to.skill ??= {}; for (const [s, n] of Object.entries<number>(m.skills)) raise("skill", s, n, SKILL[s]); return true;
		case "addSpells": {
			const s = block();
			for (const [k, nu] of Object.entries<any>(m.spells ?? {})) {
				const old = (s.spells ??= {})[k];
				if (!old) { s.spells[k] = nu; continue; }
				for (const [f, v] of Object.entries<any>(nu)) old[f] = Array.isArray(old[f]) ? old[f].concat(v).sort(byName) : v;
			}
			for (const k of ["constant", "will", "ritual"]) if (m[k]) (s[k] ??= []).push(...m[k]);
			for (const k of USES) for (const [n, l] of Object.entries<any>(m[k] ?? {})) ((s[k] ??= {})[n] ??= []).push(...l);
			return true;
		}
		case "replaceSpells": {
			const s = block();
			const swap = (from: any, key: string, r: any): void => {
				const at = from[key].indexOf(r.replace);
				if (at < 0) throw new Error(`${where}: spell "${r.replace}" not found`);
				from[key].splice(at, 1, ...list(r.with));
				from[key].sort(byName);
			};
			for (const [k, l] of Object.entries<any>(m.spells ?? {})) if (s.spells[k]) for (const r of l) swap(s.spells[k], "spells", r);
			for (const [k, l] of Object.entries<any>(m.daily ?? {})) for (const r of l) swap(s.daily, k, r);
			return true;
		}
		case "removeSpells": {
			const s = block();
			for (const [k, l] of Object.entries<any>(m.spells ?? {})) if (s.spells?.[k]?.spells) s.spells[k].spells = s.spells[k].spells.filter((x: string) => !l.includes(x));
			for (const k of USES) for (const [n, l] of Object.entries<any>(m[k] ?? {})) s[k][n] = s[k][n].filter((x: string) => !l.includes(x));
			return true;
		}
		case "scalarAddHit": if (get()) set(mapStrings(get(), s => s.replace(/{@hit ([-+]?\d+)}/g, (_, n) => `{@hit ${Number(n) + m.scalar}}`))); return true;
		case "scalarAddDc": if (get()) set(mapStrings(get(), s => s.replace(/{@dc (\d+)(?:\|[^}]+)?}/g, (_, n) => `{@dc ${Number(n) + m.scalar}}`))); return true;
		case "maxSize": {
			const ALL = ["F", "D", "T", "S", "M", "L", "H", "G", "C", "V"], top = ALL.indexOf(m.max);
			const fit = [...to.size].map(s => ALL.indexOf(s)).sort((a, b) => a - b).filter(i => i <= top);
			to.size = (fit.length ? fit : [top]).map(i => ALL[i]);
			return true;
		}
		case "scalarMultXp": {
			if (!to.cr.cr) to.cr = {cr: to.cr};
			const xp = (to.cr.xp ?? XP[to.cr.cr]) * m.scalar;
			to.cr.xp = m.floor ? Math.floor(xp) : xp;
			return true;
		}
		case "prefixSuffixStringProp": {
			const at = [...(path ?? []), ...m.prop.split(".")], end = at.pop()!;
			const o = at.reduce((a, k) => a?.[k], to as any);
			if (typeof o?.[end] === "string") o[end] = `${m.prefix ?? ""}${o[end]}${m.suffix ?? ""}`;
			return true;
		}
		default: return false;
	}
}

/** Printed variants that change the stat block, such as a beast's special breed, become versions of their own. */
export function withVariantVersions (m: Ent): Ent {
	const more = (m.variant ?? []).filter((v: any) => v._version).flatMap((v: any): Ent[] => {
		const name = v._version.name || v.name, source = v._version.source || v.source || m.source;
		const {_version, type: _t, source: _s, page: _p, ...own} = clone(v);
		if (_version.addAs) return [{name, source, variant: null, _mod: {[_version.addAs]: {mode: "appendArr", items: own}}}];
		if (_version.addHeadersAs) return [{name, source, variant: null, _mod: {[_version.addHeadersAs]: {mode: "appendArr", items: own.entries.filter((x: any) => x.name && x.entries).map(({type: _a, source: _b, ...x}: any) => x)}}}];
		return [];
	});
	return more.length ? {...m, _versions: [...(m._versions ?? []), ...more]} : m;
}
