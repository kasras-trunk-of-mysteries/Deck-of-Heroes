// Classes: what each level gives, subclasses, class tables and spellcasting.
import {classFeatureUid, subclassFeatureUid, type Db, type Kind} from "../loader/load.ts";
import type {Ent} from "../loader/copy.ts";
import {ABILITIES, cap, num, type Ability, type Caster, type Choice, type Num, type Option, type Src} from "../model.ts";
import {plain, said} from "../text.ts";
import type {Build, Owner} from "./build.ts";
import {featOptions, gainFeat, needs} from "./feats.ts";
import {darkGifts} from "./worlds.ts";
import {matches, parseSpellFilter, type SpellFilter} from "./spellfilter.ts";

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

export interface ClassState { uid: string; ent: Ent; level: number; subclass?: Ent; /** The subclass is asked for once, even if it is left open and later levels bring its features. */ asked?: boolean; first: boolean; /** Features given up for an optional one. */ dropped: Set<string>; variants: Set<string> }

export function classOwner (c: ClassState, b: Build, ent: Ent, kind: Kind, label: string, level: number, id: string): Owner {
	return {id, src: {label, kind, uid: ent._uid}, ent, step: "features", level, cls: c.uid, from: `${c.ent.name} ${c.level}`};
}

/** The first level in a class: saves, armor, weapons, skills, and gear for a character's very first class. */
function startClass (b: Build, c: ClassState): void {
	const o = classOwner(c, b, c.ent, "class", c.ent.name, b.now, c.uid);
	o.step = "class";
	const p = c.first ? c.ent.startingProficiencies : c.ent.multiclassing?.proficienciesGained;
	if (c.first) for (const a of (c.ent.proficiency ?? []) as Ability[]) b.saves.set(a, o.src);
	if (!p) return;
	for (const g of p.armorProficiencies || []) for (const k of Object.keys(g)) b.trainArmor(k, o.src);
	if (p.weaponProficiencies) b.weaponField(p.weaponProficiencies, o);
	else for (const w of p.weapons || []) {
		const name = typeof w === "string" ? w : w.proficiency;
		const uid = /^\{@item ([^|}]+)\|([^|}]*)/.exec(name);
		if (name === "simple" || name === "martial") b.trainWeapon(name, `${cap(name)} weapons`, o.src);
		else if (name === "firearms") b.trainWeapon("firearms", "Firearms (if your table uses them)", o.src);
		else if (uid) b.trainWeapon(`${uid[1]}|${uid[2] || "phb"}`.toLowerCase(), cap(plain(name)), o.src);
		else b.byHand(o, `Weapon proficiency: ${plain(name)}`);
	}
	if (p.skills) b.profField(p.skills, o, "skill");
	if (p.toolProficiencies) b.profField(p.toolProficiencies, o, "tool");
}

/** Everything one more level in a class brings. */
export function gainClassLevel (b: Build, c: ClassState): void {
	const n = c.level;
	if (n === 1) { startClass(b, c); askVariants(b, c); }

	const refs: any[] = (c.ent.classFeatures as any[]).filter(r => Number(classFeatureUid(typeof r === "string" ? r : r.classFeature).split("|")[3]) === n);
	for (const r of refs) {
		const uid = classFeatureUid(typeof r === "string" ? r : r.classFeature);
		const f = b.db.need("classFeature", uid);
		if (f.isClassFeatureVariant && !c.variants.has(uid)) continue;
		if (c.dropped.has(f.name.toLowerCase())) continue;
		if (r.gainSubclassFeature && !c.subclass && !c.asked) {
			c.asked = true;
			const o = classOwner(c, b, f, "classFeature", c.ent.subclassTitle, b.now, `${c.uid}:subclass`);
			// Some classes are another class in different dress, and take its subclasses as well
			const from = [c.uid, ...(c.ent.includeSubclassesFrom ?? []).map((u: string) => u.toLowerCase())];
			const own = b.db.all("subclass").filter(s => from.includes(s._cls ?? `${s.className}|${s.classSource}`.toLowerCase()) && b.allowed(s));
			// The rulebook's own come first
			const rank = (s: Ent) => (s.source.toLowerCase() === b.coreSource ? 0 : 1);
			own.sort((x, y) => rank(x) - rank(y) || x.name.localeCompare(y.name));
			const twice = new Set(own.map(s => s.name).filter((x, i, all) => all.indexOf(x) !== i));
			const options = own.map(s => ({id: s._uid, label: twice.has(s.name) ? `${s.name} (${b.db.bookName(s.source)})` : s.name, kind: "subclass" as const, uid: s._uid, note: b.db.bookName(s.source)}));
			const got = b.pick({id: o.id, kind: "subclass", title: c.ent.subclassTitle, ask: `Choose your ${c.ent.name}'s path.`, count: 1, options, owner: o});
			if (got[0]) c.subclass = b.db.need("subclass", got[0]);
		}
		// "You gain a feature from your subclass" only points at the subclass, so it isn't shown
		if (!r.gainSubclassFeature) gainFeature(b, c, f, "classFeature");
		// But a Paladin's Sacred Oath also holds features every Paladin gets
		else for (const x of featuresInside(b, f)) if ((!x.isClassFeatureVariant || c.variants.has(x._uid)) && !c.dropped.has(x.name.toLowerCase())) gainFeature(b, c, x, "classFeature");
		if (r.gainSubclassFeature && c.subclass) gainSubclassLevel(b, c, n);
	}
	featSlots(b, c, c.ent, c.uid, n);
	if (c.subclass) featSlots(b, c, c.subclass, `${c.uid}:${c.subclass._uid}`, n);
}

/** Tasha's Cauldron and the World of Warcraft book offer optional class features. The player and the table decide which ones to use, and some replace another feature. */
function askVariants (b: Build, c: ClassState): void {
	const last = b.finalLevel(c.uid);
	const all = (c.ent.classFeatures as any[]).map(r => classFeatureUid(typeof r === "string" ? r : r.classFeature)).filter(u => Number(u.split("|")[3]) <= last)
		.flatMap(u => { const f = b.db.need("classFeature", u); return [f, ...featuresInside(b, f)].filter(x => x.isClassFeatureVariant && b.allowed(x)); });
	if (!all.length) return;
	const o = classOwner(c, b, c.ent, "class", c.ent.name, b.now, `${c.uid}:variants`);
	const path = b.db.get("subclass", b.char.picks[`${c.uid}:subclass`]?.[0] ?? "")?.name;
	const options: Option[] = all.map(f => {
		const old = swaps(b.db, f), only = meantFor(f);
		return {id: f._uid, label: f.name, kind: "classFeature" as const, uid: f._uid, note: old ? `Level ${f.level}, instead of ${old}` : `Level ${f.level}`, blocked: only && only !== path ? `Only for the ${only} subclass` : undefined};
	});
	// A question without a single possible answer isn't worth a stop, unless an earlier answer has to be handed back
	if (options.every(x => x.blocked) && !b.char.picks[o.id]?.length) return;
	const got = b.pick({id: o.id, kind: "option", title: `${c.ent.name}: optional features`, ask: `Extra features from ${[...new Set(all.map(f => b.db.bookName(f.source)))].join(" and ")}. Take any your Dungeon Master agrees to, or none.`, count: options.length, options, owner: o, optional: true});
	for (const uid of got) {
		c.variants.add(uid);
		const old = swaps(b.db, b.db.need("classFeature", uid));
		if (old) c.dropped.add(old.toLowerCase());
	}
}

/** Class features printed inside another one. */
const featuresInside = (b: Build, f: Ent): Ent[] => (f.entries as any[] ?? []).filter(x => x?.type === "refClassFeature").map(x => b.db.need("classFeature", classFeatureUid(x.classFeature)));

/** The feature an optional one stands in for. */
export function swaps (db: Db, f: Ent): string | undefined {
	const old = f.isClassFeatureVariant ? /replaces the ([\w' ]+?) feature/i.exec(plain(JSON.stringify(f.entries)))?.[1] : undefined;
	// "The Barbarian's Primal Knowledge" is called Primal Knowledge, but "the Ranger's Companion" is called just that
	const bare = old?.replace(`${f.className}'s `, "");
	return bare !== old && db.all("classFeature").some(x => x.className === f.className && x.name === bare) ? bare : old;
}
/** "This feature replaces the Roving feature for a Hunter with the Beast Master subclass": the subclass an optional feature is meant for. */
const meantFor = (f: Ent): string | undefined => /for an? [\w ]+? with the ([\w' ]+?) subclass/.exec(plain(JSON.stringify(f.entries)))?.[1];
/** Some subclasses have such a feature as well: a primal beast instead of a trained one, Blessed Strikes instead of Divine Strike. */
function askSubVariants (b: Build, c: ClassState, n: number): void {
	const here = (c.subclass!.subclassFeatures as string[]).map(subclassFeatureUid).filter(u => Number(u.split("|")[5]) === n).map(u => b.db.need("subclassFeature", u));
	const all = [...here, ...here.flatMap(f => (f.entries as any[]).filter(x => x?.type === "refSubclassFeature").map(x => b.db.need("subclassFeature", subclassFeatureUid(x.subclassFeature))))];
	for (const f of all.filter(x => swaps(b.db, x) && b.allowed(x))) {
		const old = swaps(b.db, f)!;
		const o = classOwner(c, b, f, "subclassFeature", c.subclass!.name, b.now, `${c.uid}:${c.subclass!._uid}:L${n}:instead`);
		const got = b.pick({id: o.id, kind: "option", title: `${f.name} instead of ${old}`, ask: `${b.db.bookName(f.source)} offers ${f.name} in place of ${old}, if your Dungeon Master agrees. Leave it unmarked to keep ${old}.`, count: 1, options: [{id: f._uid, label: f.name, kind: "subclassFeature", uid: f._uid, note: `Instead of ${old}`}], owner: o, optional: true});
		if (got[0]) { c.variants.add(f._uid); c.dropped.add(`sub:${old.toLowerCase()}`); }
	}
}
const leftOut = (b: Build, c: ClassState, f: Ent): boolean => (!!swaps(b.db, f) && !c.variants.has(f._uid)) || c.dropped.has(`sub:${f.name.toLowerCase()}`);
function gainSubclassLevel (b: Build, c: ClassState, n: number): void {
	askSubVariants(b, c, n);
	for (const r of c.subclass!.subclassFeatures as string[]) {
		const uid = subclassFeatureUid(r);
		if (Number(uid.split("|")[5]) !== n) continue;
		const f = b.db.need("subclassFeature", uid);
		if (!leftOut(b, c, f)) gainFeature(b, c, f, "subclassFeature");
	}
}

/** Features that only hand out something else, which then shows on the sheet itself. */
const MILESTONE = /^(?:Ability Score Improvement|Epic Boon|[\w ]+ Subclass|Subclass Feature)$/;

/** Adds a feature and every feature its text refers to. */
export function gainFeature (b: Build, c: ClassState, f: Ent, kind: "classFeature" | "subclassFeature", parent?: string): void {
	const id = `${c.uid}:${kind === "classFeature" ? "" : `${c.subclass!._uid}:`}L${f.level}:${f._tag ?? f.name.toLowerCase()}`;
	const o = classOwner(c, b, f, kind, f.name, b.now, id);
	const rule = b.rules.get(`${kind}:${f._uid}`);
	const read = b.read(o, f, f.entries, rule);
	const refs: [string, "classFeature" | "subclassFeature"][] = [];
	const groups: {count: number; from: any[]}[] = [];
	const find = (x: any) => {
		if (Array.isArray(x)) x.forEach(find);
		else if (x && typeof x === "object") {
			if (x.type === "refClassFeature") refs.push([classFeatureUid(x.classFeature), "classFeature"]);
			else if (x.type === "refSubclassFeature") refs.push([subclassFeatureUid(x.subclassFeature), "subclassFeature"]);
			else if (x.type === "options") {
				// Maneuvers and the like are handled by the class's own progression. A list without a number is simply a list of powers.
				if ((x.entries as any[]).some(y => y.type === "refOptionalfeature")) return;
				x.count == null ? Object.values(x).forEach(find) : groups.push({count: x.count, from: x.entries});
			} else Object.values(x).forEach(find);
		}
	};
	if (rule?.choose) groups.push({count: rule.choose.count ?? 1, from: namedParts(f.entries, rule.choose.under)});
	else find(f.entries);
	// A subclass's opening entry only introduces it and points at its features
	const wrapper = refs.length > 0 && f.name === c.subclass?.name;
	// "Indomitable" is listed again at the levels where it improves. It stays one feature, with one set of uses.
	const again = kind === "classFeature" ? b.features.find(x => x.kind === kind && x.name === f.name && x.ent.className === f.className && x.ent.classSource === f.classSource) : undefined;
	if (again) {
		// What it says at the later level is kept beside the first text
		const words = (x: any) => plain(JSON.stringify(x));
		if (!MILESTONE.test(f.name) && f.entries?.length && !words(again.entries).includes(words(f.entries).slice(1, -1))) again.entries = [...again.entries, {type: "entries", name: `At level ${f.level}`, entries: f.entries}];
	} else {
		b.feature({uid: f._uid, kind, name: f.name, ent: f, from: `${kind === "subclassFeature" ? c.subclass!.name : c.ent.name} ${f.level}`, level: b.now, entries: f.entries || [], parent, root: kind === "subclassFeature" ? c.subclass!._uid : c.uid, quiet: wrapper || rule?.quiet || MILESTONE.test(f.name)});
		b.onFinish(() => b.finishOwner(o, rule));
	}
	// From this level on the hero counts as having the feature, for feats that need it
	if (f.name === "Spellcasting" || f.name === "Pact Magic") b.flag("spellcasting", o.src);
	rule?.gain?.(b, o);
	read.gain();
	for (const [uid, k] of refs) { const x = b.db.need(k, uid); if (k !== "subclassFeature" || !leftOut(b, c, x)) gainFeature(b, c, x, k, f._uid); }
	for (const g of groups) chooseParts(b, c, f, kind, o, g);
}

/** Named blocks inside a feature's text, for features that offer them as alternatives. */
export function namedParts (entries: any[], under?: string): any[] {
	const out: any[] = [];
	const go = (x: any): void => {
		if (Array.isArray(x)) return x.forEach(go);
		if (!x || typeof x !== "object") return;
		if (x.name && (x.entries || x.entry) && x.name !== under) out.push(x);
		else if (String(x.type).startsWith("ref")) out.push(x);
		else for (const k of ["entries", "items"]) go(x[k]);
	};
	go(entries);
	return out;
}

/** "You gain one of the following features of your choice." */
function chooseParts (b: Build, c: ClassState, f: Ent, kind: "classFeature" | "subclassFeature", o: Owner, g: {count: number; from: any[]}): void {
	const parts = g.from.map(x => {
		const uid = x.classFeature ? classFeatureUid(x.classFeature) : x.subclassFeature ? subclassFeatureUid(x.subclassFeature) : undefined;
		const k = x.classFeature ? "classFeature" as const : "subclassFeature" as const;
		return {id: String(x.name ?? uid!.split("|")[0]).toLowerCase(), label: x.name ?? b.db.need(k, uid!).name, uid, k, entries: x.entries ?? [x.entry]};
	});
	const text = plain(JSON.stringify(f.entries));
	// "The benefits are based on the environment you chose for your Storm Aura."
	const earlier = /based on the \w+ you chose for your/.test(text) ? b.choices.find(x => x.id.endsWith(":option") && parts.every(p => x.options.some(y => y.id === p.id))) : undefined;
	const swap = /((?:Whenever you finish a (?:Short or )?Long Rest, you can (?:change your choice|replace the chosen option)|You can change the armor's model whenever)[^.]*\.)/i.exec(text)?.[1];
	const got = earlier ? earlier.picked : b.pick({
		id: `${o.id}:option`, kind: "option", title: f.name, ask: `Choose ${g.count === 1 ? "one of these" : g.count}.`, count: g.count, owner: o, swap: swap ? {count: 1, when: "rest", quote: swap} : undefined,
		options: parts.map(p => ({id: p.id, label: p.label, ...(p.uid ? {kind: p.k, uid: p.uid} : {kind, uid: f._uid, part: p.label})})),
	});
	for (const p of parts) {
		if (!got.includes(p.id)) continue;
		if (p.uid) { gainFeature(b, c, b.db.need(p.k, p.uid), p.k, f._uid); continue; }
		const ent = {...f, _uid: `${f._uid}#${p.id}`, name: p.label, entries: p.entries};
		const po: Owner = {...o, id: `${o.id}:${p.id}`, src: {label: p.label, kind, uid: f._uid}, ent};
		const rule = b.rules.get(`${kind}:${ent._uid}`);
		b.feature({uid: ent._uid, kind, name: p.label, ent, from: o.from, level: b.now, entries: p.entries, parent: f._uid});
		const read = b.read(po, ent, p.entries, rule);
		rule?.gain?.(b, po);
		read.gain();
		b.onFinish(() => b.finishOwner(po, rule));
	}
}

/** Feat slots written as a progression, such as Fighting Style. */
function featSlots (b: Build, c: ClassState, e: Ent, id: string, n: number): void {
	for (const p of e.featProgression || []) {
		// The feature's own text allows any feat, not only the boons in this list, so it does the asking
		if ((e.classFeatures as any[] | undefined)?.some(r => classFeatureUid(typeof r === "string" ? r : r.classFeature).startsWith(`${p.name.toLowerCase()}|`) && /another .*feat.* of your choice/.test(JSON.stringify(b.db.need("classFeature", classFeatureUid(typeof r === "string" ? r : r.classFeature)).entries)))) continue;
		if (Array.isArray(p.progression) || !p.progression[n]) continue;
		for (let i = 0; i < p.progression[n]; i++) {
			const o = classOwner(c, b, e, e._kind, p.name, b.now, `${id}:L${n}:${p.name.toLowerCase()}${i || ""}`);
			askFeat(b, o, {title: p.name, ask: `Choose a ${p.name} feat.`, wanted: f => p.category.includes(f.category), swap: b.swap(e, p.name)});
		}
	}
}

/** The 2014 Ability Score Improvement: two points to spread, or a feat if the table uses them. */
export function askImprovement (b: Build, o: Owner): void {
	const got = b.pick({
		id: o.id, kind: "feat", title: `Level ${b.now}: improve yourself`, ask: "Raise your ability scores, or take a feat if your Dungeon Master uses them.", count: 1, owner: o,
		options: [{id: "scores", label: "Raise ability scores", note: "One by 2, or two by 1", recommended: true}, ...featOptions(b, () => true)],
	})[0];
	if (got === "scores") b.abilityField([{choose: {from: ABILITIES, amount: 2}}, {choose: {from: ABILITIES, count: 2}}], {...o, src: {...o.src, label: `Level ${b.now}`}});
	else if (got) gainFeat(b, got, {id: `${o.id}>${got}`, step: o.step, level: o.level, cls: undefined, from: o.from});
}

export function askFeat (b: Build, o: Owner, r: {title: string; ask: string; wanted: (f: Ent) => boolean; recommended?: string[]; swap?: any}): void {
	// "Whenever you would gain a feat from the Origin category, you can instead gain a Dark Gift feat"
	const dark = darkGifts(b), swap = dark.length && b.db.all("feat").some(f => f.category === "O" && b.allowed(f) && r.wanted(f));
	const wanted = swap ? (f: Ent) => r.wanted(f) || dark.includes(f) : r.wanted;
	const got = b.pick({id: o.id, kind: "feat", title: r.title, ask: r.ask, count: 1, options: featOptions(b, wanted, r.recommended), owner: o, swap: r.swap});
	if (got[0]) gainFeat(b, got[0], {id: `${o.id}>${got[0]}`, step: o.step, level: o.level, cls: undefined, from: o.from});
}

/** Maneuvers, invocations, metamagic, runes: picks from a named group of options, each with its own requirements. */
export function askOptions (b: Build, o: Owner, p: {name: string; featureType: string[]; required?: Record<string, string[]>}, n: number, step: "grown" | "same" = "same"): void {
	const type = (f: Ent) => f.featureType.some((t: string) => p.featureType.includes(t));
	const all = b.db.all("optionalfeature").filter(type);
	// An older subclass keeps the options printed with it, even where a newer book has its own version of them
	const home = all.filter(f => f.source === o.ent.source);
	const newer = new Set(home.flatMap(f => (f.reprintedAs ?? []).map((r: any) => String(r.uid ?? r).toLowerCase())));
	const pool = [...new Set([...home, ...all.filter(f => b.allowed(f) && !newer.has(f._uid))])];
	// Named in the text as always known, on top of the number to choose
	const given = Object.entries(p.required ?? {}).filter(([l]) => Number(l) <= b.clsLevel(o)).flatMap(([, l]) => l.map(u => u.toLowerCase()));
	const swap = b.swap(o.ent, p.name) ?? optionSwap(b, o.ent, p.name);
	// Invocations can require a cantrip, so they wait until those are chosen
	const late = p.featureType.includes("EI");
	b.defer(late ? 45 : 26, () => {
		const seen = (b.char.picks[o.id] ?? []);
		const options: Option[] = pool.filter(f => !given.includes(f._uid)).flatMap(f => several(b, f, seen, o)).map(({f, id, label}) => ({id, label, kind: "optionalfeature" as const, uid: f._uid, note: f.source === o.ent.source || f.source === b.coreSource.toUpperCase() ? undefined : b.db.bookName(f.source), blocked: optionBlocked(b, f, seen)}))
			.sort((x, y) => x.label.localeCompare(y.label));
		const count = Math.min(n, options.length);
		const got = b.pick({id: o.id, kind: "option", title: p.name, ask: `Choose ${n} ${p.name.toLowerCase()}.`, count, options, owner: o, step: late ? "spells" : undefined, swap: swap && (step === "grown" || !/^Each time you learn/.test(swap.quote)) ? swap : undefined});
		for (const uid of [...given, ...got]) gainOption(b, uid, {...o, id: `${o.id}>${uid}`}, p.name);
	});
}
/** When the book lets a class change one of these picks, read from its own features. */
export function optionSwap (b: Build, e: Ent, name: string): Choice["swap"] {
	const noun = name.toLowerCase().replace(/^eldritch |^elemental |^arcane /, "").replace(/s$/, "");
	const own = b.features.filter(f => (e._kind === "subclass" ? f.ent.subclassShortName === e.shortName : f.ent.className === e.name));
	for (const s of own.flatMap(f => said(f.entries))) {
		const m = /\b(?:when(?:ever)?|each time) you gain an? (?:level|[\w ]+ level)(?: in this class)?, you can (?:choose|replace) one (?:of )?(?:the|your)?/i.exec(s.full);
		if (m && s.full.toLowerCase().includes(noun)) return {count: 1, when: "level", quote: s.full};
	}
	return undefined;
}
function optionBlocked (b: Build, f: Ent, chosen: string[]): string | undefined {
	return b.options.has(f._uid) && !chosen.includes(f._uid) ? "You already have this" : needs(b, f, chosen);
}
/** Options that can be taken more than once, each time for something else: a cantrip, a magic item, another feat. */
function several (b: Build, f: Ent, seen: string[], o: Owner): {f: Ent; id: string; label: string}[] {
	const one = [{f, id: f._uid, label: f.name}];
	if (f._uid === "replicate magic item|tce") {
		const out: {f: Ent; id: string; label: string}[] = [];
		JSON.stringify(f.entries, (_k, v) => {
			const need = v?.type === "table" ? Number(/\((\d+)/.exec(v.caption ?? "")?.[1]) : 0;
			if (need && need <= b.clsLevel(o)) for (const r of v.rows) { const m = /^\{@item ([^|}]+)(?:\|([^|}]+))?/.exec(r[0]); const i = m && b.db.get("item", `${m[1]}|${m[2] ?? "dmg"}`); if (i) out.push({f, id: `${f._uid}>${i._uid}`, label: `Replicate: ${i.name}`}); }
			return v;
		});
		for (const i of b.db.all("item")) if (i.rarity === "common" && !i._isBase && !/^(P|SC)(\||$)/.test(i.type ?? "") && b.allowed(i)) out.push({f, id: `${f._uid}>${i._uid}`, label: `Replicate: ${i.name} (common)`});
		return out;
	}
	const again = JSON.stringify(f.entries).match(/choose a different (eligible cantrip|Origin feat)/)?.[1];
	if (again === "eligible cantrip") {
		const attack = f.name === "Repelling Blast", far = f.name === "Eldritch Spear";
		const known = [...new Map(b.knownSpells().filter(s => s.level === 0 && matches(s, {classes: ["warlock"]}, b.edition) && (attack ? s.spellAttack?.length : s.damageInflict?.length) && (!far || s.range?.distance?.amount >= 10)).map(s => [s._uid, s])).values()];
		return known.length ? known.map(s => ({f, id: `${f._uid}>${s._uid}`, label: `${f.name}: ${s.name}`})) : one;
	}
	if (again === "Origin feat") return [one[0], ...[2, 3].filter(n => seen.includes(n === 2 ? f._uid : `${f._uid}>2`)).map(n => ({f, id: `${f._uid}>${n}`, label: `${f.name} (${n === 2 ? "second" : "third"} time)`}))];
	return one;
}
export function gainOption (b: Build, picked: string, o: Omit<Owner, "ent" | "src">, group: string): void {
	const [uid, what] = picked.split(">");
	const f = b.db.need("optionalfeature", uid);
	const thing = what && (b.db.get("spell", what) ?? b.db.get("item", what));
	const title = thing ? `${f.name}: ${thing.name}` : f.name;
	const fo: Owner = {...o, ent: f, src: {label: title, kind: "optionalfeature", uid: f._uid}};
	const rule = b.rules.get(`optionalfeature:${uid}`);
	b.options.add(uid);
	b.fields(f, fo, rule?.replaces);
	b.feature({uid, kind: "optionalfeature", name: title, ent: f, from: group, level: b.now, entries: f.entries, parent: group});
	const read = b.read(fo, f, f.entries, rule);
	rule?.gain?.(b, fo);
	read.gain();
	progressions(b, f, fo);
	b.onFinish(() => b.finishOwner(fo, rule));
}
/** Feats and options that hand out picks of their own, such as Martial Adept or Superior Technique. */
export function progressions (b: Build, e: Ent, o: Owner): void {
	for (const p of e.optionalfeatureProgression || []) askOptions(b, {...o, id: `${o.id}:${p.name.toLowerCase()}`}, p, p.progression["*"] ?? progression(p.progression, b.level));
	for (const p of e.featProgression || []) {
		const n = p.progression["*"] ?? 0;
		for (let i = 0; i < n; i++) askFeat(b, {...o, id: `${o.id}:${p.name.toLowerCase()}${i || ""}`}, {title: `${o.src.label}: ${p.name}`, ask: `Choose a ${p.name} feat.`, wanted: f => p.category.includes(f.category)});
	}
}

/** Choices that grow with the class level: maneuvers, weapon masteries, spells. Asked once, at the current level. */
export function finishClass (b: Build, c: ClassState): void {
	const own: [Ent, string, Kind][] = [[c.ent, c.uid, "class"]];
	if (c.subclass) own.push([c.subclass, `${c.uid}:${c.subclass._uid}`, "subclass"]);
	for (const [e, id, kind] of own) {
		for (const p of e.optionalfeatureProgression || []) {
			const n = progression(p.progression, c.level);
			if (!n) continue;
			askOptions(b, classOwner(c, b, e, kind, p.name, b.now, `${id}:${p.name.toLowerCase()}`), p, n, c.level > 1 && n > progression(p.progression, c.level - 1) ? "grown" : "same");
		}
		if (e.itemMasteriesProgression) {
			const o = classOwner(c, b, e, kind, "Weapon Mastery", b.now, `${id}:mastery`);
			const text = b.features.find(f => f.name === "Weapon Mastery" && f.ent.className === c.ent.name);
			const quote = said(text?.entries).map(s => s.full).find(s => /^Whenever you finish a Long Rest, you can (?:practice weapon drills and )?change/.test(s));
			b.askMastery(o.id, progression(e.itemMasteriesProgression, c.level), o, b.swap(e, "Weapon Mastery") ?? (quote ? {count: /change one/.test(quote) ? 1 : 99, when: "rest", quote} : undefined));
		}
		if (e.casterProgression && e.spellcastingAbility) addCaster(b, c, e, id, kind);
		else if (e.casterProgression && e.isSidekick && b.sideCasts) addCaster(b, c, {...e, spellcastingAbility: b.sideCasts.ability}, id, kind);
	}
	for (const [e, id, kind] of own) {
		const rule = b.rules.get(`${kind}:${e._uid}`);
		if (!e.additionalSpells || rule?.replaces?.includes("additionalSpells")) continue;
		// A subclass with a spell table of its own reads "expanded" as its whole list
		const list = e.casterProgression && kind === "subclass" ? e.additionalSpells.map((g: any) => ({...g, expanded: undefined})) : e.additionalSpells;
		if (list.some((g: any) => Object.keys(g).some(k => g[k] && k !== "name" && k !== "ability"))) b.spellField(list, classOwner(c, b, e, kind, e.name, b.now, id));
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

/** The spell list a class chooses from. Its own table names it, because a Hunter uses the Ranger's list. */
function spellList (e: Ent): string {
	const label = (e.classTableGroups || []).flatMap((g: any) => g.colLabels || []).map((l: any) => /class=([\w ]+)/i.exec(String(l))?.[1]).find(Boolean);
	return (label ?? e.name).toLowerCase();
}

/** "<$level$> / 2 + <$wis_mod$>", the way the data writes how many spells can be prepared. Never fewer than one. */
function preparedBy (formula: string, level: number, b: Build): Num {
	const m = /^<\$level\$>( \/ 2)? \+ <\$(\w+)_mod\$>$/.exec(formula);
	if (!m) throw new Error(`Unknown formula for prepared spells: ${formula}`);
	const parts = [{label: m[1] ? "Half your class level" : "Class level", value: m[1] ? Math.floor(level / 2) : level}, b.modPart(m[2] as Ability)];
	const n = parts[0].value + parts[1].value;
	return n < 1 ? num(1, "At least one") : {value: n, parts};
}

const WEIGHT: Record<string, Caster["weight"]> = {full: "full", artificer: "half up", "1/2": "half down", "1/3": "third", pact: "pact"};

/** When the book lets this caster change its spells or cantrips, read from its Spellcasting text. */
export function spellSwap (features: any[], what: "cantrips" | "spells"): Choice["swap"] {
	for (const s of said(features)) {
		const t = s.full;
		if (what === "cantrips") {
			if (/^Whenever you gain an? [\w ]+ level, you can replace one of (?:your|these) (?:\w+ )?cantrips/.test(t)) return {count: 1, when: "level", quote: t};
			if (/^When you gain a level in this class, you can replace one of the \w+ cantrips you know/.test(t)) return {count: 1, when: "level", quote: t};
			if (/^Whenever you finish a Long Rest, you can replace one of your cantrips from this feature/.test(t)) return {count: 1, when: "rest", quote: t};
		} else if (/^(?:Additionally, )?when(?:ever)? you gain an? (?:level in this class|[\w ]+ level), you can (?:choose one of the [\w ]+ spells you know(?: from this feature)? and )?replace (?:it|one spell on your list|one of)/i.test(t)) return {count: 1, when: "level", quote: t};
		else if (/^Whenever you finish a Long Rest, you can replace one spell on your list/.test(t)) return {count: 1, when: "rest", quote: t};
		else if (/^(?:Whenever you finish a Long Rest, you can change your list of prepared spells|You can change your list of prepared spells when you finish a long rest)/i.test(t)) return {count: 99, when: "rest", quote: t};
	}
	return undefined;
}

function addCaster (b: Build, c: ClassState, e: Ent, id: string, kind: Kind): void {
	const groups = e.subclassTableGroups || e.classTableGroups || [];
	const pact = e.casterProgression === "pact";
	let slots: number[] = (groups.find((g: any) => g.rowsSpellProgression)?.rowsSpellProgression ?? groups.find((g: any) => g.title === "Spell Slots per Spell Level")?.rows)?.[c.level - 1] || [];
	if (pact) {
		const level = Number(/\d/.exec(plain(String(tableValue(groups, /^Slot Level$/, c.level))))![0]);
		slots = Array.from({length: level}, (_, i) => (i === level - 1 ? Number(tableValue(groups, /^Spell Slots$/, c.level)) : 0));
	}
	const cantrips = e.cantripProgression ? progression(e.cantripProgression, c.level) : 0;
	const top = topSlot(slots);
	if (!top && !cantrips) return;
	const known = e.spellsKnownProgression ? progression(e.spellsKnownProgression, c.level) : 0;
	const inBook = e.spellsKnownProgressionFixed ? (e.spellsKnownProgressionFixed as number[]).slice(0, c.level).reduce((x, y) => x + y, 0) : 0;
	const o = classOwner(c, b, e, kind, e.name, b.now, id);
	const ability = e.spellcastingAbility as Ability;
	const full = e.preparedSpellsProgression ? num(progression(e.preparedSpellsProgression, c.level), `${e.name} ${c.level}, Prepared Spells column`, o.src)
		: e.preparedSpells && top ? preparedBy(e.preparedSpells, c.level, b) : num(known, `${e.name} ${c.level}, Spells Known column`, o.src);
	const less = b.fewer.get(id) ?? 0;
	const count = less ? num(Math.max(0, full.value - less), "Without those a feature chooses") : full;
	const mine = b.features.filter(f => (f.name === "Spellcasting" || f.name === "Pact Magic") && f.ent.className === c.ent.name || f.name === "Spellcasting" && f.kind === "subclassFeature");
	const features = (kind === "class" ? b.features.filter(f => (f.name === "Spellcasting" || f.name === "Pact Magic") && f.kind === "classFeature" && f.from.startsWith(c.ent.name)) : mine).map(f => f.entries);
	const own: SpellFilter[] = e.isSidekick && b.sideCasts ? [b.sideCasts.lists] : kind === "class" ? [{classes: c.ent._spellLists ?? [spellList(c.ent)], own: c.ent.source}]
		: (e.additionalSpells || []).flatMap((g: any) => Object.values<any>(g.expanded || {}).flat()).filter((x: any) => x.all).map((x: any) => parseSpellFilter(x.all));
	const caster: Caster = {
		id, name: e.name, ability, dc: num(0, ""), attack: num(0, ""), cantrips, prepared: count.value, slots, maxSpellLevel: top, from: o.src, pact,
		mode: inBook ? "book" : known ? "known" : "prepared", weight: WEIGHT[e.casterProgression] ?? "none", lists: own,
	};
	b.casters.push(caster);
	const taken = (uid: string) => { const s = b.spells.find(x => x.uid === uid && x.how !== "book"); return s ? `You already have this from ${s.from.label}` : undefined; };
	const rule = (what: string) => b.swap(e, what) ?? b.features.filter(f => e.isSidekick && f.name === "Spellcasting").map(f => b.rules.get(`classFeature:${f.uid}`)?.swaps?.[what])[0] ?? spellSwap(features, what as "cantrips" | "spells");
	/** Everything on this caster's list, with what a patron, a dragonmark or a feature adds. */
	const lists = (ok: (s: Ent) => boolean): Ent[] => {
		const more = kind === "class" ? b.expanded.filter(x => (!x.cls || x.cls === c.uid) && x.slot <= top) : [];
		const filters = [...own.map(f => ({...f, levels: undefined})), ...more.flatMap(x => (x.filter ? [x.filter] : []))];
		const extra = new Set(more.flatMap(x => x.uid ?? []));
		return b.db.all("spell").filter(s => ok(s) && (extra.has(s._uid) || (b.allowed(s) && filters.some(f => matches(s, f, b.edition)))));
	};
	// "Each of these spells must be an abjuration or evocation spell", apart from the few that may come from any school
	const schools = b.rules.get(`${kind}:${e._uid}`)?.schools;
	const strict = (list: Ent[]): Option[] => {
		const options = b.spellOptions(list, taken, recommendedIn(features));
		if (!schools) return options;
		const now = b.char.picks[`${id}:spells`] ?? [];
		const other = now.filter(u => { const s = b.db.get("spell", u); return s && !schools.of.includes(s.school); }).length;
		const room = schools.any.filter(([l]) => l <= c.level).at(-1)?.[1] ?? 0;
		return options.map(x => (x.blocked || now.includes(x.id) || schools.of.includes(b.db.need("spell", x.id).school) || other < room ? x : {...x, blocked: `Must be ${schools.names}. You have used up the ${room} that may be from any school`}));
	};
	const words = (n: number) => (top === 1 ? "level 1" : n === top ? `level ${top}` : `level ${n} to ${top}`);
	const ask = (what: "cantrips" | "spells", n: number, options: () => Ent[], line: string) => b.defer(what === "cantrips" ? 41 : 43, () => {
		const more = what === "spells" ? (b.morePrepared.get(e._uid) ?? []).reduce((x, p) => x + p.value, 0) : 0;
		if (more) { line = line.replace(String(n), String(n + more)); n += more; caster.prepared = n; }
		const got = b.pick({
			id: `${id}:${what}`, kind: what === "cantrips" ? "cantrip" : "spell", title: `${e.name}: ${what === "cantrips" ? "cantrips" : "spells"}`,
			ask: line, count: n, options: what === "spells" ? strict(options()) : b.spellOptions(options(), taken, recommendedIn(features)), owner: o, step: "spells", swap: rule(what),
		});
		for (const uid of got) b.addSpell({uid, how: what === "cantrips" ? "cantrip" : "prepared", ability, from: o.src, caster: id});
	});
	if (cantrips) ask("cantrips", cantrips, () => lists(s => s.level === 0), `Choose ${cantrips} cantrips.`);
	if (inBook) {
		b.defer(42, () => {
			// Every level adds two spells the hero had slots for at that moment, so high spells can't fill the whole book
			const rows = groups.find((g: any) => g.rowsSpellProgression).rowsSpellProgression;
			const room = (n: number) => (e.spellsKnownProgressionFixed as number[]).slice(0, c.level).reduce((t, x, i) => t + (topSlot(rows[i]) >= n ? x : 0), 0);
			const pid = `${id}:book`;
			const level = (uid: string) => b.db.get("spell", uid)?.level ?? 0;
			const now = b.char.picks[pid] ?? [];
			const options = b.spellOptions(lists(s => s.level > 0 && s.level <= top), uid => (b.spells.some(x => x.uid === uid && x.how === "book") ? "Already in your spellbook" : undefined), recommendedIn(features)).map(x => {
				const l = level(x.id);
				const full = !x.blocked && !now.includes(x.id) && l > 1 && now.filter(p => level(p) >= l).length >= room(l);
				return full ? {...x, blocked: `Your book has room for ${room(l)} spells of level ${l} or higher so far`} : x;
			});
			for (const uid of b.pick({id: pid, kind: "spell", title: `${e.name}: spellbook`, ask: `Write ${inBook} spells of ${words(1)} into your spellbook.`, count: inBook, options, owner: o, step: "spells"})) b.addSpell({uid, how: "book", ability, from: o.src, caster: id});
		});
		if (count.value) ask("spells", count.value, () => b.spells.filter(s => s.how === "book").map(s => s.ent), `Prepare ${count.value} spells from your spellbook.`);
	} else if (count.value) ask("spells", count.value, () => lists(s => s.level > 0 && s.level <= top), `${known ? "Choose" : "Prepare"} ${count.value} ${count.value === 1 ? "spell" : "spells"} of ${words(1)}.`);
	// Mystic Arcanum: one spell of a set level, cast once a day without a slot
	for (const [at, by] of Object.entries<Record<string, number>>(e.spellsKnownProgressionFixedByLevel || {})) {
		if (Number(at) > c.level) continue;
		for (const [l, n] of Object.entries(by)) {
			const from: Src = {...o.src, label: "Mystic Arcanum"};
			b.defer(44, () => {
				for (const uid of b.pick({id: `${id}:arcanum${l}`, kind: "spell", title: `Mystic Arcanum: level ${l}`, ask: `Choose ${n} spell of level ${l}. You can cast it once between Long Rests.`, count: n, options: b.spellOptions(lists(s => s.level === Number(l)), taken), owner: o, step: "spells", swap: rule("arcanum")})) {
					b.addSpell({uid, how: "always", ability, from, free: {max: num(1, "Uses", from), back: "Long Rest"}});
				}
			});
		}
	}
	b.onFinish(() => {
		caster.dc = b.dc(ability);
		caster.attack = {value: b.mod(ability) + b.pb, parts: [b.modPart(ability), {label: "Proficiency Bonus", value: b.pb}]};
	});
}

/** Average of a Hit Die, rounded up, as the fixed Hit Points table lists. */
export const fixedHp = (faces: number): number => faces / 2 + 1;
