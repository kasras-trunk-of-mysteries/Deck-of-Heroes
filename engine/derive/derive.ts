// Turns a character's saved decisions into a finished sheet. Pure: no screen, no files, no clock.
import type {Db} from "../loader/load.ts";
import type {Ent} from "../loader/copy.ts";
import {ABILITIES, ABILITY_NAME, cap, num, sum, type Ability, type Character, type Part, type Save, type Sheet, type Skill, type Src} from "../model.ts";
import {plain, sentences, textBits} from "../text.ts";
import {Build, SKILLS, type Owner, type Rule} from "./build.ts";
import {askFeat, fixedHp, finishClass, gainClassLevel, recommendedIn, type ClassState} from "./classes.ts";
import {armorClass, attacks, newHooks, type WeaponHooks} from "./combat.ts";
import {gainFeat} from "./feats.ts";
import {askPackage, Bag, carrying} from "./gear.ts";

export interface Book {
	/** Hand-written rules by "kind:uid". */
	rules: Map<string, Rule>;
	/** Entries this character may use: right edition, right books, already reviewed. */
	allowed: (e: Ent, char: Character) => boolean;
}

export const hooksOf = new WeakMap<Build, WeaponHooks>();

/** The base species with the lineage picked, or the species itself when it has none. */
function speciesFor (b: Build): {ent: Ent; wait: string[]} | null {
	const base = b.char.species ? b.db.get("species", b.char.species) : undefined;
	if (!base) return null;
	const kin = b.db.all("species").filter(s => s._versionBase && `${s._versionBase.name}|${s._versionBase.source}`.toLowerCase() === base._uid);
	if (!kin.length) return {ent: base, wait: []};
	const o: Owner = {id: "sp", src: {label: base.name, kind: "species", uid: base._uid}, ent: base, step: "species", level: 1, from: base.name};
	const got = b.pick({
		id: "sp:lineage", kind: "lineage", title: `${base.name}: ${lineageWord(base)}`, ask: `Choose your ${lineageWord(base).toLowerCase()}.`, count: 1, owner: o,
		options: kin.map(k => ({id: k._uid, label: lineageName(k), kind: "species" as const, uid: k._uid})),
	});
	if (got[0]) return {ent: b.db.need("species", got[0]), wait: []};
	// Until one is picked, whatever depends on the lineage is left open rather than guessed
	return {ent: base, wait: Object.keys(base).filter(f => kin.some(k => JSON.stringify(k[f]) !== JSON.stringify(base[f])))};
}

/** "Elven Lineage", "Draconic Ancestry", taken from the trait the versions replace. */
function lineageWord (base: Ent): string {
	const v = base._versions?.[0];
	const mods = [(v?._abstract ?? v)?._mod?.entries].flat().filter(Boolean);
	const m = mods.find((x: any) => (x.names ?? x.replace) !== "Darkvision");
	return String(m?.names ?? m?.replace ?? "Lineage");
}
/** "High Elf", "Elf (Drow)", "Dragonborn (Red)" or plain "Human". */
export function speciesName (e: Ent): string {
	const base = e._versionBase?.name;
	if (!base) return e.name;
	const l = lineageName(e);
	return l.includes(base) ? l : `${base} (${l})`;
}
export function lineageName (v: Ent): string {
	const m = /^.*?[;(]\s*(.+?)\)?$/.exec(v.name);
	return (m?.[1] ?? v.name).replace(/ (Lineage|Legacy|Ancestry)$/, "");
}

function gainSpecies (b: Build, e: Ent, wait: string[]): void {
	const o: Owner = {id: "sp", src: {label: e._versionBase?.name ?? e.name, kind: "species", uid: e._uid}, ent: e, step: "species", level: 1, from: e._versionBase?.name ?? e.name};
	const rule = b.rules.get(`species:${e._uid}`) ?? (e._versionBase ? b.rules.get(`species:${e._versionBase.name}|${e._versionBase.source}`.toLowerCase()) : undefined);
	const speed = typeof e.speed === "number" ? e.speed : e.speed?.walk;
	b.speed.push({label: o.src.label, value: speed, src: o.src});
	if (typeof e.speed === "object") for (const [k, v] of Object.entries<any>(e.speed)) if (k !== "walk") throw new Error(`${e.name}: ${k} speed ${v} needs a hand-written rule`);
	b.fields(e, o, [...wait, ...(rule?.replaces ?? [])]);
	for (const g of e.feats || []) {
		if (Object.keys(g).join() !== "anyFromCategory") throw new Error(`${e.name}: this feat choice needs a hand-written rule`);
		const fo = {...o, id: "sp:feat"};
		askFeat(b, fo, {title: `${o.src.label}: feat`, ask: "Choose an Origin feat.", wanted: f => g.anyFromCategory.category.includes(f.category), recommended: [...recommendedIn(e.entries)]});
	}
	// Each trait stands on its own, and some wait for a later level
	for (const t of e.entries || []) {
		if (!t?.name) continue;
		const at = traitLevel(t);
		const uid = `${e._uid}#${t.name.toLowerCase()}`;
		if (at > b.level) continue;
		const ent = {...e, _uid: uid, entries: t.entries, name: t.name};
		const to: Owner = {...o, src: {label: t.name, kind: "species", uid: e._uid}, ent};
		b.feature({uid, kind: "species", name: t.name, ent, from: o.src.label, level: at, entries: t.entries});
		const tr = b.rules.get(`species:${uid}`) ?? (e._versionBase ? b.rules.get(`species:${e._versionBase.name}|${e._versionBase.source}#${t.name}`.toLowerCase()) : undefined);
		tr?.gain?.(b, to);
		b.onFinish(() => b.finishOwner(to, tr));
	}
	rule?.gain?.(b, o);
	b.onFinish(() => rule?.finish?.(b, o));
}

/** "When you reach character level 3, you can transform..." means the trait starts at 3. */
export function traitLevel (t: any): number {
	const first = sentences(textBits(t.entries)[0]?.text ?? "")[0] ?? "";
	const m = /^(?:When you reach|Starting at) character level (\d+), you can /.exec(first);
	return m ? Number(m[1]) : 1;
}

export function derive (char: Character, db: Db, book: Book): Sheet {
	const b = new Build(char, db, book.rules, e => book.allowed(e, char));
	const hooks = newHooks();
	hooksOf.set(b, hooks);
	const bag = new Bag(b);
	const set = new Set<Ability>();
	for (const a of ABILITIES) {
		const v = char.abilities.scores[a];
		if (v == null) continue;
		set.add(a);
		b.scores[a].push({label: "Starting score", value: v});
	}

	// Level 1: origin first, so class choices can see what the hero already has
	const kin = speciesFor(b);
	const species = kin?.ent ?? null;
	const background = char.background ? db.get("background", char.background) ?? null : null;
	let bgOwner: Owner | null = null;
	if (background) {
		const o: Owner = bgOwner = {id: "bg", src: {label: background.name, kind: "background", uid: background._uid}, ent: background, step: "background", level: 1, from: background.name};
		const rule = b.rules.get(`background:${background._uid}`);
		b.fields(background, o, rule?.replaces);
		for (const g of background.feats || []) for (const [uid, v] of Object.entries(g)) {
			if (v !== true) throw new Error(`${background.name}: this feat choice needs a hand-written rule`);
			gainFeat(b, uid, {id: "bg:feat", step: "background", level: 1, from: background.name});
		}
		rule?.gain?.(b, o);
	}
	if (kin) gainSpecies(b, kin.ent, kin.wait);
	b.rules.get(`variantrule:languages-${char.edition}`)?.gain?.(b, {id: "lang", src: {label: "Languages"}, ent: {name: "Languages"}, step: "languages", level: 1, from: "Character creation"});

	const classes: ClassState[] = [];
	const hpParts: Part[] = [];
	for (const [i, lv] of char.levels.entries()) {
		const ent = db.need("class", lv.cls);
		b.now = i + 1;
		let c = classes.find(x => x.uid === ent._uid);
		if (!c) classes.push(c = {uid: ent._uid, ent, level: 0, first: i === 0});
		c.level++;
		b.classLevels.set(c.uid, c.level);
		gainClassLevel(b, c);
		const faces = ent.hd.faces;
		const src: Src = {label: ent.name, kind: "class", uid: ent._uid};
		if (i === 0) hpParts.push({label: `${ent.name} 1: highest roll of d${faces}`, value: faces, src});
		else hpParts.push({label: `${ent.name} ${c.level}: ${lv.hp ? "rolled" : "fixed"}`, value: lv.hp ?? fixedHp(faces), src});
		b.settle();
	}
	b.settle();
	for (const c of classes) finishClass(b, c);
	b.settle();

	// Gear
	if (classes[0]?.ent.startingEquipment?.defaultData) {
		const c = classes[0].ent;
		askPackage(b, bag, {id: c._uid, src: {label: c.name, kind: "class", uid: c._uid}, ent: c, step: "gear", level: 1, from: c.name}, c.startingEquipment.defaultData, `${c._uid}:gear`);
	}
	if (bgOwner && background?.startingEquipment) {
		const fix = b.rules.get(`background:${background._uid}`)?.gear;
		askPackage(b, bag, bgOwner, fix ? fix(background.startingEquipment) : background.startingEquipment, "bg:gear");
	}
	for (const [i, g] of char.gear.entries()) if (db.get("item", g.uid)) bag.add(g.uid, g.qty, g.paid != null ? "Bought" : "Added", `own:${i}`, {paid: g.paid});
	bag.coins += (char.coins ?? 0) - char.gear.reduce((t, g) => t + (g.paid ?? 0), 0);

	b.finish();

	// Hit Points: each level's roll plus Constitution counts for at least 1
	const con = b.mod("con");
	const hp: Part[] = hpParts.map(p => (p.value + con < 1 ? {...p, label: `${p.label} (at least 1)`, value: 1 - con} : p));
	if (hpParts.length) hp.push({label: `Constitution modifier × ${hpParts.length}`, value: con * hpParts.length});
	hp.push(...b.hp);

	const {ac, other} = armorClass(b, bag.items, b.warnings);
	const notes = (on: string) => b.notes.filter(n => n.on === on);
	const saves: Save[] = ABILITIES.map(a => {
		const t = b.saves.get(a) ?? null;
		return {ability: a, trained: t, notes: [...notes(`save:${a}`)], num: sum([b.modPart(a), ...(t ? [{label: "Proficiency Bonus", value: b.pb, src: t}] : [])])};
	});
	const skills: Skill[] = Object.entries(SKILLS).map(([s, a]) => {
		const have = b.skills.get(s);
		const parts: Part[] = [b.modPart(a)];
		if (have) parts.push({label: have.expert ? "Proficiency Bonus, doubled" : "Proficiency Bonus", value: b.pb * (have.expert ? 2 : 1), src: have.expert ?? have.trained});
		return {name: cap(s), ability: a, num: sum(parts), trained: have?.trained ?? null, expert: have?.expert ?? null, notes: notes(`skill:${s}`)};
	});
	const perception = skills.find(s => s.name === "Perception")!;
	const speed = sum(b.speed.length ? b.speed : [{label: "No species chosen yet", value: 0}]);

	const sizes: string[] = species?.size || [];
	const size = sizes.length > 1 ? b.pick({
		id: "sp:size", kind: "size", title: "Size", ask: "Choose your size.", count: 1, options: sizes.map(s => ({id: s, label: SIZE[s], lines: tall(species!, SIZE[s])})),
		owner: {id: "sp", src: {label: species!._versionBase?.name ?? species!.name, kind: "species", uid: species!._uid}, ent: species!, step: "species", level: 1, from: species!.name},
	})[0] ?? null : sizes[0] ?? null;

	const casters = b.casters;
	const weight = bag.items.reduce((t, g) => t + g.weight, 0) + bag.coins / 100 / 50;
	const carry = carrying(b, size ?? "M");
	if (carry.value && weight > carry.value) b.warnings.push({text: `Your gear weighs ${Math.round(weight)} lb., more than the ${carry.value} lb. you can carry.`, from: {label: "Carrying Capacity", kind: "variantrule", uid: "carrying capacity|xphb"}});

	const order: Record<string, number> = {class: 0, species: 1, background: 2, abilities: 3, languages: 4, features: 5, spells: 6, gear: 7};
	return {
		level: char.levels.length,
		classes: classes.map(c => ({uid: c.uid, name: c.ent.name, level: c.level, subclass: c.subclass ? {uid: c.subclass._uid, name: c.subclass.name} : undefined})),
		species, background, size: size ? SIZE[size] : null, creatureType: species ? cap([species.creatureTypes ?? ["humanoid"]].flat().map((t: any) => (typeof t === "string" ? t : t.choose?.join(" or "))).join(", ")) : null,
		pb: b.pbNum(),
		abilities: Object.fromEntries(ABILITIES.map(a => [a, {score: sum(b.scores[a]), mod: b.mod(a), set: set.has(a)}])) as Sheet["abilities"],
		saves, skills,
		tools: [...b.tools.values()].sort((x, y) => x.name.localeCompare(y.name)),
		languages: [...b.languages.values()],
		armor: [...b.armor].map(([k, from]) => ({name: k === "shield" ? "Shields" : `${cap(k)} armor`, from})),
		weapons: [...b.weapons.values()],
		hp: sum(hp), hitDice: hitDice(classes),
		ac, acOther: other,
		initiative: sum([b.modPart("dex"), ...b.initiative]),
		speed, speeds: [...b.speedAs].map(([name, x]) => ({name, num: num(speed.value * x.times, `Speed${x.times === 1 ? "" : ` × ${x.times}`}`, x.from)})),
		senses: [...b.senses].map(([name, x]) => ({name, num: x.num})),
		passivePerception: sum([{label: "Base", value: 10}, ...perception.num.parts]),
		resist: b.resist, notes: b.notes,
		attacks: attacks(b, bag.items, hooks), attacksPerAction: b.attackCount, critOn: b.critOn, masteries: b.masteries,
		casters, spells: b.spells, slots: casters[0]?.slots ?? [],
		features: b.features.filter(f => !f.quiet), resources: b.resources,
		gear: bag.items, coins: bag.coins, weight, carry,
		choices: b.choices.sort((x, y) => order[x.step] - order[y.step]),
		warnings: b.warnings,
	};
}

/** "Medium (about 4–7 feet tall) or Small (…)": the part for one size. */
const tall = (e: Ent, size: string): string[] | undefined => {
	const m = new RegExp(`${size} \\(([^)]+)\\)`).exec(plain(e.sizeEntry?.entries?.join(" ") ?? ""));
	return m ? [m[1]] : undefined;
};
export const SIZE: Record<string, string> = {T: "Tiny", S: "Small", M: "Medium", L: "Large", H: "Huge", G: "Gargantuan"};
function hitDice (classes: ClassState[]): Sheet["hitDice"] {
	const by = new Map<number, number>();
	for (const c of classes) by.set(c.ent.hd.faces, (by.get(c.ent.hd.faces) || 0) + c.level);
	return [...by].map(([faces, count]) => ({faces, count})).sort((x, y) => y.faces - x.faces);
}

/** How many picks are still missing before the character is finished. */
export const missing = (s: Sheet): number => s.choices.filter(c => !c.optional).reduce((n, c) => n + Math.max(0, Math.min(c.count, c.kind === "points" ? c.count : c.options.length) - c.picked.length), 0);
export {ABILITY_NAME};
