// Classes: what each level gives, subclasses, class tables and spellcasting.
import {classFeatureUid, subclassFeatureUid, type Kind} from "../loader/load.ts";
import type {Ent} from "../loader/copy.ts";
import {cap, num, type Ability, type Caster, type Option} from "../model.ts";
import {plain} from "../text.ts";
import type {Build, Owner} from "./build.ts";
import {featOptions, gainFeat} from "./feats.ts";
import {parseSpellFilter, spellsFor, type SpellFilter} from "./spellfilter.ts";

/** The value in a named column of the class table at a class level, or nothing if there is no such column. */
export function tableValue (groups: any[] | undefined, column: RegExp, level: number): any {
	for (const g of groups || []) {
		const i = (g.colLabels || []).findIndex((l: string) => column.test(plain(l)));
		if (i >= 0) return (g.rows || g.rowsSpellProgression)[level - 1][i];
	}
	return undefined;
}

export const progression = (p: Record<string, number> | number[], level: number): number =>
	Array.isArray(p) ? p[level - 1] ?? 0 : Object.entries(p).filter(([l]) => Number(l) <= level).reduce((best, [, n]) => Math.max(best, n), 0);

export interface ClassState { uid: string; ent: Ent; level: number; subclass?: Ent; first: boolean }

export function classOwner (c: ClassState, b: Build, ent: Ent, kind: Kind, label: string, level: number, id: string): Owner {
	return {id, src: {label, kind, uid: ent._uid}, ent, step: "features", level, cls: c.uid, from: `${c.ent.name} ${c.level}`};
}

/** The first level in a class: saves, armor, weapons, skills, and gear for a character's very first class. */
function startClass (b: Build, c: ClassState): void {
	const o = classOwner(c, b, c.ent, "class", c.ent.name, b.now, c.uid);
	o.step = "class";
	const p = c.first ? c.ent.startingProficiencies : c.ent.multiclassing?.proficienciesGained;
	if (c.first) for (const a of c.ent.proficiency as Ability[]) b.saves.set(a, o.src);
	if (!p) return;
	for (const g of p.armorProficiencies || []) for (const k of Object.keys(g)) b.trainArmor(k, o.src);
	for (const w of p.weapons || []) {
		if (w === "simple" || w === "martial") b.trainWeapon(w, `${cap(w)} weapons`, o.src);
		else throw new Error(`${c.ent.name}: weapon proficiency "${w}" needs a hand-written rule`);
	}
	if (p.skills) b.profField(p.skills, o, "skill");
	if (p.toolProficiencies) b.profField(p.toolProficiencies, o, "tool");
}

/** Everything one more level in a class brings. */
export function gainClassLevel (b: Build, c: ClassState): void {
	const n = c.level;
	if (n === 1) startClass(b, c);

	const refs: any[] = (c.ent.classFeatures as any[]).filter(r => Number(classFeatureUid(typeof r === "string" ? r : r.classFeature).split("|")[3]) === n);
	for (const r of refs) {
		const uid = classFeatureUid(typeof r === "string" ? r : r.classFeature);
		const f = b.db.need("classFeature", uid);
		if (r.gainSubclassFeature && !c.subclass) {
			const o = classOwner(c, b, f, "classFeature", c.ent.subclassTitle, b.now, `${c.uid}:subclass`);
			const [cls, src] = c.uid.split("|");
			const options = b.db.all("subclass").filter(s => s.className.toLowerCase() === cls && s.classSource.toLowerCase() === src && b.allowed(s))
				.map(s => ({id: s._uid, label: s.name, kind: "subclass" as const, uid: s._uid, note: b.db.bookName(s.source)}));
			const got = b.pick({id: o.id, kind: "subclass", title: c.ent.subclassTitle, ask: `Choose your ${c.ent.name}'s path.`, count: 1, options, owner: o});
			if (got[0]) c.subclass = b.db.need("subclass", got[0]);
		}
		// "You gain a feature from your subclass" only points at the subclass, so it isn't shown
		if (!r.gainSubclassFeature) gainFeature(b, c, f, "classFeature");
		if (r.gainSubclassFeature && c.subclass) gainSubclassLevel(b, c, n);
	}
	featSlots(b, c, c.ent, c.uid, n);
	if (c.subclass) featSlots(b, c, c.subclass, `${c.uid}:${c.subclass._uid}`, n);
}

function gainSubclassLevel (b: Build, c: ClassState, n: number): void {
	for (const r of c.subclass!.subclassFeatures as string[]) {
		const uid = subclassFeatureUid(r);
		if (Number(uid.split("|")[5]) === n) gainFeature(b, c, b.db.need("subclassFeature", uid), "subclassFeature");
	}
}

/** Adds a feature and every feature its text refers to. */
export function gainFeature (b: Build, c: ClassState, f: Ent, kind: "classFeature" | "subclassFeature", parent?: string): void {
	const id = kind === "classFeature" ? `${c.uid}:L${f.level}:${f.name.toLowerCase()}` : `${c.uid}:${c.subclass!._uid}:L${f.level}:${f.name.toLowerCase()}`;
	const o = classOwner(c, b, f, kind, f.name, b.now, id);
	const rule = b.rules.get(`${kind}:${f._uid}`);
	const refs: [string, "classFeature" | "subclassFeature"][] = [];
	const find = (x: any) => {
		if (Array.isArray(x)) x.forEach(find);
		else if (x && typeof x === "object") {
			if (x.type === "refClassFeature") refs.push([classFeatureUid(x.classFeature), "classFeature"]);
			else if (x.type === "refSubclassFeature") refs.push([subclassFeatureUid(x.subclassFeature), "subclassFeature"]);
			// Lists of options are handled by the class's own progression (maneuvers and the like)
			else if (x.type !== "options") Object.values(x).forEach(find);
		}
	};
	find(f.entries);
	// A subclass's opening entry only introduces it and points at its features
	const wrapper = refs.length > 0 && f.name === c.subclass?.name;
	// "Indomitable" is listed again at the levels where it improves. It stays one feature, with one set of uses.
	const again = kind === "classFeature" && b.features.some(x => x.kind === kind && x.name === f.name && x.ent.className === f.className && x.ent.classSource === f.classSource);
	if (!again) {
		b.feature({uid: f._uid, kind, name: f.name, ent: f, from: `${kind === "subclassFeature" ? c.subclass!.name : c.ent.name} ${f.level}`, level: b.now, entries: f.entries || [], parent, quiet: wrapper || rule?.quiet});
		b.onFinish(() => b.finishOwner(o, rule));
	}
	// From this level on the hero counts as having the feature, for feats that need it
	if (f.name === "Spellcasting" || f.name === "Pact Magic") b.flag("spellcasting", o.src);
	rule?.gain?.(b, o);
	for (const [uid, k] of refs) gainFeature(b, c, b.db.need(k, uid), k, f._uid);
}

/** Feat slots written as a progression, such as Fighting Style. */
function featSlots (b: Build, c: ClassState, e: Ent, id: string, n: number): void {
	for (const p of e.featProgression || []) {
		if (p.name === "Epic Boon" && b.edition === "2024") continue; // the class feature's text allows any feat, so its own rule asks
		if (Array.isArray(p.progression) || !p.progression[n]) continue;
		if (p.progression[n] !== 1) throw new Error(`${e.name}: more than one ${p.name} at once needs a hand-written rule`);
		const o = classOwner(c, b, e, e._kind, p.name, b.now, `${id}:L${n}:${p.name.toLowerCase()}`);
		askFeat(b, o, {title: p.name, ask: `Choose a ${p.name} feat.`, wanted: f => p.category.includes(f.category), swap: b.swap(e, p.name)});
	}
}

export function askFeat (b: Build, o: Owner, r: {title: string; ask: string; wanted: (f: Ent) => boolean; recommended?: string[]; swap?: any}): void {
	const got = b.pick({id: o.id, kind: "feat", title: r.title, ask: r.ask, count: 1, options: featOptions(b, r.wanted, r.recommended), owner: o, swap: r.swap});
	if (got[0]) gainFeat(b, got[0], {id: `${o.id}>${got[0]}`, step: o.step, level: o.level, cls: undefined, from: o.from});
}

/** Choices that grow with the class level: maneuvers, weapon masteries, spells. Asked once, at the current level. */
export function finishClass (b: Build, c: ClassState): void {
	const own: [Ent, string, Kind][] = [[c.ent, c.uid, "class"]];
	if (c.subclass) own.push([c.subclass, `${c.uid}:${c.subclass._uid}`, "subclass"]);
	for (const [e, id, kind] of own) {
		for (const p of e.optionalfeatureProgression || []) {
			const n = progression(p.progression, c.level);
			if (!n) continue;
			const o = classOwner(c, b, e, kind, p.name, b.now, `${id}:${p.name.toLowerCase()}`);
			const options: Option[] = b.db.all("optionalfeature").filter(f => f.featureType.some((t: string) => p.featureType.includes(t)) && b.allowed(f)).map(f => {
				if (f.prerequisite) throw new Error(`${f.name}: prerequisites on ${p.name} need a hand-written rule`);
				return {id: f._uid, label: f.name, kind: "optionalfeature" as const, uid: f._uid};
			});
			const last = progression(p.progression, c.level - 1);
			for (const uid of b.pick({id: o.id, kind: "option", title: p.name, ask: `Choose ${n} ${p.name.toLowerCase()}.`, count: n, options, owner: o, swap: last && n > last ? b.swap(e, p.name) : undefined})) {
				const f = b.db.need("optionalfeature", uid);
				const fo = classOwner(c, b, f, "optionalfeature", f.name, b.now, `${o.id}>${uid}`);
				const rule = b.rules.get(`optionalfeature:${uid}`);
				b.fields(f, fo, rule?.replaces);
				b.feature({uid, kind: "optionalfeature", name: f.name, ent: f, from: p.name, level: b.now, entries: f.entries, parent: p.name});
				rule?.gain?.(b, fo);
				b.onFinish(() => b.finishOwner(fo, rule));
			}
		}
		if (e.itemMasteriesProgression) {
			const o = classOwner(c, b, e, kind, "Weapon Mastery", b.now, `${id}:mastery`);
			b.askMastery(o.id, progression(e.itemMasteriesProgression, c.level), o, b.swap(e, "Weapon Mastery"));
		}
		if (e.casterProgression && e.spellcastingAbility) addCaster(b, c, e, id, kind);
	}
	if (c.subclass) {
		const o = classOwner(c, b, c.subclass, "subclass", c.subclass.name, b.now, `${c.uid}:${c.subclass._uid}`);
		const rule = b.rules.get(`subclass:${c.subclass._uid}`);
		const grants = c.subclass.additionalSpells?.some((g: any) => Object.keys(g).some(k => k !== "expanded" && k !== "name" && k !== "ability"));
		if (grants && !rule?.replaces?.includes("additionalSpells")) b.fields({additionalSpells: c.subclass.additionalSpells}, o);
	}
}

/** Entries the text itself names as recommended, e.g. "{@spell Shield|XPHB} are recommended". */
export function recommendedIn (entries: any): Set<string> {
	const out = new Set<string>();
	const walk = (x: any): void => {
		if (typeof x === "string") {
			for (const s of x.split(/(?<=\.)\s+/)) if (/recommended/.test(s)) for (const m of s.matchAll(/\{@(?:spell|feat) ([^|}]+)\|([^|}]+)/g)) out.add(`${m[1]}|${m[2]}`.toLowerCase());
		} else if (x && typeof x === "object") Object.values(x).forEach(walk);
	};
	walk(entries);
	return out;
}

/** Highest spell level with a slot. */
export const topSlot = (slots: number[]): number => slots.reduce((t, n, i) => (n ? i + 1 : t), 0);

function addCaster (b: Build, c: ClassState, e: Ent, id: string, kind: Kind): void {
	const slots: number[] = (e.subclassTableGroups || e.classTableGroups || []).find((g: any) => g.rowsSpellProgression)?.rowsSpellProgression[c.level - 1] || [];
	const cantrips = e.cantripProgression ? progression(e.cantripProgression, c.level) : 0;
	const prepared = e.preparedSpellsProgression ? progression(e.preparedSpellsProgression, c.level) : 0;
	if (!topSlot(slots) && !cantrips) return;
	const o = classOwner(c, b, e, kind, e.name, b.now, id);
	const ability = e.spellcastingAbility as Ability;
	const features = b.features.filter(f => f.name === "Spellcasting" || f.name === "Pact Magic").map(f => f.entries);
	const filters: SpellFilter[] = kind === "class" ? [{classes: [c.ent.name.toLowerCase()]}]
		: (e.additionalSpells || []).flatMap((g: any) => Object.values<any>(g.expanded || {}).flat()).filter((x: any) => x.all).map((x: any) => parseSpellFilter(x.all));
	const top = topSlot(slots);
	const caster: Caster = {id, name: e.name, ability, dc: num(0, ""), attack: num(0, ""), cantrips, prepared, slots, maxSpellLevel: top, from: o.src};
	b.casters.push(caster);
	const taken = (uid: string) => { const s = b.spells.find(x => x.uid === uid); return s ? `You already have this from ${s.from.label}` : undefined; };
	const ask = (what: "cantrips" | "spells", count: number, ok: (s: Ent) => boolean) => b.defer(what === "cantrips" ? 41 : 42, () => {
		const list = spellsFor(b.db, filters.map(f => ({...f, levels: undefined})), b.edition, s => b.allowed(s) && ok(s));
		const got = b.pick({
			id: `${id}:${what}`, kind: what === "cantrips" ? "cantrip" : "spell", title: `${e.name}: ${what === "cantrips" ? "cantrips" : "spells"}`,
			ask: what === "cantrips" ? `Choose ${count} cantrips.` : `Prepare ${count} spells of level ${top === 1 ? "1" : `1 to ${top}`}.`,
			count, options: b.spellOptions(list, taken, recommendedIn(features)), owner: o, step: "spells", swap: b.swap(e, what),
		});
		for (const uid of got) b.addSpell({uid, how: what === "cantrips" ? "cantrip" : "prepared", ability, from: o.src, caster: id});
	});
	if (cantrips) ask("cantrips", cantrips, s => s.level === 0);
	if (prepared) ask("spells", prepared, s => s.level > 0 && s.level <= top);
	b.onFinish(() => {
		caster.dc = b.dc(ability);
		caster.attack = {value: b.mod(ability) + b.pb, parts: [b.modPart(ability), {label: "Proficiency Bonus", value: b.pb}]};
	});
}

/** Average of a Hit Die, rounded up, as the fixed Hit Points table lists. */
export const fixedHp = (faces: number): number => faces / 2 + 1;
