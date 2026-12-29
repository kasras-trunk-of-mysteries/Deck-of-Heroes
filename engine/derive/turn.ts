// One turn at a glance: everything the hero can do, sorted by what it costs. The sorting comes from the text (see when.ts) and from
// the casting times and action times in the data. What isn't sorted is named, so nothing is missing without a word.
import type {Ent} from "../loader/copy.ts";
import type {Db, Kind} from "../loader/load.ts";
import type {Attack, Edition, Feature, FeatureNumber, GrantedSpell, Num, Resource, Sheet} from "../model.ts";
import {plain} from "../text.ts";
import {isWeapon} from "./combat.ts";
import {spellstrike} from "./spelldice.ts";
import {readWhen, type When} from "./when.ts";

export type {When} from "./when.ts";
export const WHENS: When[] = ["action", "bonus", "reaction", "free", "check"];

export interface Move {
	id: string;
	when: When;
	name: string;
	/** Which feature or item it belongs to, when its own name doesn't say so. */
	of?: string;
	kind: Kind;
	uid: string;
	/** The sentence that says when, as printed. */
	text: string;
	numbers: FeatureNumber[];
	uses?: Resource;
	item?: boolean;
}
export interface SpellMove { id: string; spell: GrantedSpell; when: When; hit?: Num; dc?: number; save?: string; /** The attack is made with a weapon, with that weapon's numbers. */ weapon?: boolean; /** Damage or healing without a higher spell slot. */ roll?: string }
export interface Turn {
	attacks: Attack[];
	moves: Move[];
	spells: SpellMove[];
	/** Spells that take longer than a turn. */
	slow: GrantedSpell[];
	/** What anyone can do. */
	common: {when: When; ent: Ent}[];
	/** Features and items that offer nothing for a turn, or whose text names no moment. */
	rest: {name: string; kind: Kind; uid: string; why?: string}[];
}

const cap = (s: string): string => s[0].toUpperCase() + s.slice(1);
/** Shown elsewhere on the same page: spells one by one, masteries and extra attacks with the weapons. */
const SHOWN = /^(?:spellcasting|pact magic|ability score improvement|weapon mastery|extra attack.*|(?:two|three) extra attacks|fighting style|cantrips|ritual (?:casting|adept)|spellbook)$/i;

/** The pool a sentence draws on: "expend one Superiority Die", "expend a use of your Channel Divinity". */
const spent = (text: string, pools: Resource[]): Resource | undefined => pools.find(r => {
	const name = r.name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/Dice$/, "Di(?:c)?e").replace(/s$/, "s?");
	return new RegExp(`\\b(?:expend|spend)\\w*\\b[^.]{0,60}\\b${name}\\b`, "i").test(text);
});

/** The number that is rolled for a spell, as its text first gives it. */
export function spellRoll (e: Ent, level: number, mod: number | null): string | undefined {
	const scale = [e.scalingLevelDice].flat().filter(Boolean);
	// Some of it only begins later: Booming Blade hits no harder before level 5
	if (scale.length) return scale.flatMap((x: any) => {
		const now = Object.entries<string>(x.scaling).filter(([l]) => Number(l) <= Math.max(level, 1)).at(-1)?.[1];
		return now ? [`${now.replace(/\s*\+\s*\{\{spellcasting_mod\}\}/, mod == null ? " + your spellcasting ability modifier" : mod < 0 ? ` − ${-mod}` : ` + ${mod}`).replace("{{spellcasting_mod}}", mod == null ? "your spellcasting ability modifier" : String(mod))} ${cap(x.label ?? "damage")}`] : [];
	}).join(", ") || undefined;
	const lines: string[] = [];
	const walk = (x: any): void => { if (typeof x === "string") lines.push(...x.split(/(?<=\.)\s+/)); else if (Array.isArray(x)) x.forEach(walk); else if (x && typeof x === "object" && x.type !== "table") { walk(x.entries); walk(x.items); } };
	walk(e.entries);
	for (const l of lines) {
		const flat = plain(l);
		const heal = /regains? (?:a number of )?hit points equal to (\d+d\d+)( (?:\+|plus) your spellcasting ability modifier)?/i.exec(flat);
		if (heal) return `${heal[1]}${heal[2] && mod != null ? (mod < 0 ? ` − ${-mod}` : ` + ${mod}`) : ""} Hit Points`;
		const equal = /([A-Z][a-z]+) damage equal to (\d+d\d+)( (?:\+|plus) your spellcasting ability modifier)?/.exec(flat);
		if (equal) return `${equal[2]}${equal[3] && mod != null ? (mod < 0 ? ` − ${-mod}` : ` + ${mod}`) : ""} ${equal[1]} damage`;
		// "8d6 Fire damage", "2d10 Bludgeoning damage and 4d6 Cold damage", "3d8 damage of the type you chose"
		const hits = [...l.matchAll(/\{@damage ([^}|]+)[^}]*\}((?: (?:\+|plus) your spellcasting ability modifier)?) ((?:[A-Za-z]+(?:,? or |, | ))*?)damage\b/g)];
		if (hits.length) return hits.map(m => `${m[1]}${m[2] && mod != null ? ` + ${mod}` : ""} ${m[3].split(/(\W+)/).map(w => (/^(?:or)$|^\W*$/.test(w) ? w : cap(w))).join("")}damage`).join(", ");
	}
	return undefined;
}

export function turnOf (s: Sheet, db: Db, edition: Edition): Turn {
	const moves: Move[] = [], spells: SpellMove[] = [], slow: GrantedSpell[] = [], rest: Turn["rest"] = [];
	const used = new Set<string>();
	const add = (name: string, kind: Kind, uid: string, entries: any, more: {when?: When; numbers?: FeatureNumber[]; uses?: Resource[]; item?: boolean; /** Its options are listed one by one. */ parent?: boolean; level?: number}): void => {
		const found = more.when ? [{when: more.when, head: name, text: firstText(entries)}] : readWhen(entries, more.level).filter(p => !more.parent || p.when !== "check");
		if (!found.length) { if (!more.parent) rest.push({name, kind, uid}); return; }
		for (const p of found) {
			const own = p.head && !name.includes(p.head) ? p.head : name;
			const id = `${uid}|${p.head}|${p.when}`;
			if (used.has(id)) continue;
			used.add(id);
			moves.push({
				id, when: p.when, name: own, of: own === name ? undefined : name, kind, uid, text: p.text,
				numbers: (more.numbers ?? []).filter(n => !n.note || !p.head || n.note === p.head || !found.some(f => f.head === n.note)),
				uses: more.uses?.find(r => r.name === own) ?? (more.uses?.length === 1 ? more.uses[0] : undefined) ?? spent(p.text, s.resources), item: more.item,
			});
		}
	};

	for (const f of s.features as Feature[]) {
		if (f.quiet || SHOWN.test(f.name)) continue;
		// A background's feature is about people and places, not about a turn
		if (f.kind === "background") { rest.push({name: f.name, kind: f.kind, uid: f.uid.split("#")[0]}); continue; }
		// An option without uses of its own spends those of the feature it belongs to
		const uses = (x: Feature): Resource[] => { const own = s.resources.filter(r => r.from.uid === x.uid || r.name === x.name), up = s.features.find(y => y.uid === x.parent && y !== x); return own.length || !up ? own : uses(up); };
		add(f.name, f.kind, f.uid.split("#")[0], f.entries, {numbers: f.numbers.filter(n => n.label !== "Uses"), uses: uses(f), when: f.when, level: s.classes.find(c => c.name === f.ent.className)?.level ?? s.level, parent: s.features.some(x => x.parent === f.uid && x !== f)});
	}
	for (const g of s.gear) {
		if (!g.ent?.entries) continue;
		const a = s.attunement.items.find(x => x.uid === g.key);
		if (a && !a.on) { rest.push({name: g.name, kind: "item", uid: g.key, why: "not attuned"}); continue; }
		const before = moves.length;
		add(g.name, "item", g.key, g.ent.entries, {item: true, uses: s.resources.filter(r => r.from.uid === g.key)});
		// Plain gear that says nothing about a turn needn't be named
		if (moves.length === before && rest.at(-1)?.uid === g.key && !g.made && (!g.ent.rarity || g.ent.rarity === "none")) rest.pop();
	}

	// A second weapon in the other hand
	const light = s.gear.filter(g => isWeapon(g.ent) && (g.ent!.property ?? []).some((p: any) => /^L\b/.test(String(p.uid ?? p))) && (edition === "2024" || !/^R/.test(String(g.ent!.type))));
	if (light.reduce((n, g) => n + g.qty, 0) > 1) {
		const rule = edition === "2024" ? db.get("itemProperty", "l|xphb") : db.get("action", "two-weapon fighting|phb");
		if (rule) {
			const text = plain(edition === "2024" ? firstText(rule.entries) : firstText(rule.entries));
			moves.push({id: "light", when: "bonus", name: edition === "2024" ? "Extra attack with a Light weapon" : "Two-Weapon Fighting", kind: rule._kind, uid: rule._uid, text, numbers: []});
		}
	}

	for (const p of s.spells) {
		if (p.how === "book") { if (p.ent.meta?.ritual && !s.spells.some(x => x.uid === p.uid && x.how !== "book")) slow.push(p); continue; }
		const units = (p.ent.time as any[]).map(t => t.unit), when: When | undefined = units.includes("action") && p.how !== "ritual" ? "action" : units.includes("bonus") ? "bonus" : units.includes("reaction") ? "reaction" : undefined;
		if (!when) { slow.push(p); continue; }
		const by = s.casters.find(c => c.id === p.caster) ?? s.casting.find(c => c.ability === p.ability) ?? s.casters.find(c => c.ability === p.ability);
		const mod = p.ability ? s.abilities[p.ability].mod : null;
		spells.push({
			id: `${p.uid}|${p.from.uid ?? p.from.label}`, spell: p, when,
			// Booming Blade and its like are tagged as attacks too, but they are made with the weapon
			hit: p.ent.spellAttack && by && p.dc == null && /spell attack/i.test(plain(JSON.stringify(p.ent.entries))) ? by.attack : undefined,
			weapon: !!p.ent.spellAttack && !/spell attack/i.test(plain(JSON.stringify(p.ent.entries))),
			dc: p.ent.savingThrow ? p.dc ?? by?.dc.value : undefined,
			save: p.ent.savingThrow?.map((x: string) => cap(x)).join(" or "),
			roll: p.at && p.at > p.ent.level ? spellstrike(s, p, p.at)?.attack.damage[0].label : spellRoll(p.ent, s.level, mod),
		});
	}
	spells.sort((a, b) => a.spell.ent.level - b.spell.ent.level || a.spell.ent.name.localeCompare(b.spell.ent.name));

	const common = db.all("action").filter(a => a.source === (edition === "2024" ? "XPHB" : "PHB")).flatMap(ent => {
		const t = ent.time?.[0], when: When | undefined = t?.unit === "action" ? "action" : t?.unit === "bonus" ? "bonus" : t?.unit === "reaction" ? "reaction" : t === "Free" ? "free" : undefined;
		return when ? [{when, ent}] : [];
	});
	return {attacks: s.attacks, moves, spells, slow, common, rest};
}

function firstText (entries: any): string {
	for (const e of [entries].flat()) { if (typeof e === "string") return e; const t = e?.entries && firstText(e.entries); if (t) return t; }
	return "";
}
