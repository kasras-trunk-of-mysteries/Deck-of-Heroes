// Turns a character's saved decisions into a finished sheet. Pure: no screen, no files, no clock.
import type {Db} from "../loader/load.ts";
import type {Ent} from "../loader/copy.ts";
import {gainAll} from "./gains.ts";
import {ABILITIES, ABILITY_NAME, cap, num, sum, type Ability, type Caster, type Character, type Num, type Part, type Save, type Sheet, type Skill, type Src} from "../model.ts";
import {plain, sentences, textBits} from "../text.ts";
import {Build, SKILLS, type Owner, type Rule, type SpellPart} from "./build.ts";
import {fixedHp, finishClass, gainClassLevel, recommendedIn, tableValue, type ClassState} from "./classes.ts";
import {armorClass, attacks, newHooks, type WeaponHooks} from "./combat.ts";
import {featField} from "./feats.ts";
import {ownOrigin} from "./origin.ts";
import {askPackage, Bag, carrying} from "./gear.ts";
import {attunements, studyGear, wearMagic} from "./magic.ts";
import {askSidekick, companions, gainSidekick, growthOf} from "./companions.ts";
import {gainExtras, gainGift} from "./extras.ts";
import {gainGroups, pointedAt} from "./groups.ts";
import {encumbrance, extraScores, gainOptional, skillsBy, spellPoints, withDice} from "./optional.ts";
import {gainBastion} from "./bastion.ts";
import {askWorld, gainWorld, gainWorldAt, otherFeature} from "./worlds.ts";
import {kindOf, ownAttacks} from "./creature.ts";
import {byText} from "../ledger/packages.ts";

export interface Book {
	/** Hand-written rules by "kind:uid". */
	rules: Map<string, Rule>;
	/** Entries this character may use: right edition, right books, already reviewed. */
	allowed: (e: Ent, char: Character) => boolean;
	/** Sentences of an entry that nothing in the app carries out. */
	open: (e: Ent, entries: any, b: Build) => string[];
	/** Which edition an entry was printed for. */
	edition: (e: Ent) => "2014" | "2024";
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

/** Headings that describe a people rather than give a trait. Their rules are in the data's own fields. */
const DESCRIBES = /^(?:Age|Alignment|Size|Speed|Languages?|Creature Type|Ability Score Increases?|Names?)$/;

function gainSpecies (b: Build, e: Ent, wait: string[], older: boolean): void {
	const o: Owner = {id: "sp", src: {label: e._versionBase?.name ?? e.name, kind: "species", uid: e._uid}, ent: e, step: "species", level: 1, from: e._versionBase?.name ?? e.name};
	const rule = b.rules.get(`species:${e._uid}`) ?? (e._versionBase ? b.rules.get(`species:${e._versionBase.name}|${e._versionBase.source}`.toLowerCase()) : undefined);
	const speed = typeof e.speed === "number" ? e.speed : e.speed?.walk;
	b.speed.push({label: o.src.label, value: speed, src: o.src});
	if (typeof e.speed === "object") for (const [k, v] of Object.entries<any>(e.speed)) if (k !== "walk") v === true ? b.moveAs(cap(k), 1, o.src) : b.moveFixed(cap(k), v, o.src);
	gainAll(b, e._mine ? e._gains : undefined, o);
	const skip = [...wait, ...(older ? ["ability"] : []), ...(rule?.replaces ?? [])];
	b.fields(ownOrigin(b, e, o, skip), o, skip);
	if (e.feats) featField(b, e.feats, o, "sp:feat", [...recommendedIn(e.entries)]);
	// Each trait stands on its own, and some wait for a later level
	for (const t of e.entries || []) {
		// "Variant Feature (Choose 1)" is asked as the lineage, and gives nothing until one is picked
		if (!t?.name || (wait.length && /\(Choose \d+\)/.test(t.name))) continue;
		const at = traitLevel(t);
		const uid = `${e._uid}#${t.name.toLowerCase()}`;
		if (at > b.level) continue;
		const ent = {...e, _uid: uid, entries: t.entries, name: t.name, ...(e._mine ? {_gains: t._gains, _like: t._gains ? undefined : e._like} : {})};
		const to: Owner = {...o, src: {label: t.name, kind: "species", uid: e._uid}, ent};
		b.feature({uid, kind: "species", name: t.name, ent, from: o.src.label, level: at, entries: t.entries, quiet: DESCRIBES.test(t.name)});
		const tr = b.rules.get(`species:${uid}`) ?? (e._versionBase ? b.rules.get(`species:${e._versionBase.name}|${e._versionBase.source}#${t.name}`.toLowerCase()) : undefined);
		const read = b.read(to, ent, t.entries, tr);
		tr?.gain?.(b, to);
		read.gain();
		b.onFinish(() => b.finishOwner(to, tr));
	}
	rule?.gain?.(b, o);
	b.onFinish(() => rule?.finish?.(b, o));
}

/** "When you reach character level 3, you can transform..." means the trait starts at 3. */
export function traitLevel (t: any): number {
	if (t._at) return t._at;
	const first = sentences(textBits(t.entries)[0]?.text ?? "")[0] ?? "";
	const m = /^(?:When you reach|Starting at) character level (\d+), you can /.exec(first);
	return m ? Number(m[1]) : 1;
}

export function derive (char: Character, db: Db, book: Book): Sheet {
	const b = new Build(char, db, book.rules, e => book.allowed(e, char));
	b.openIn = (e, entries) => book.open(e, entries, b);
	const older = (e: Ent) => char.edition === "2024" && book.edition(e) === "2014";
	const hooks = newHooks();
	hooksOf.set(b, hooks);
	const bag = new Bag(b);
	const set = new Set<Ability>();
	// A sidekick starts as a creature, which stands in for species, background and scores
	const first = char.levels.length ? db.get("class", char.levels[0].cls) : undefined;
	if (first?.isSidekick) {
		b.side = askSidekick(b, first);
		if (b.side) { gainSidekick(b, b.side); ABILITIES.forEach(a => set.add(a)); }
	} else for (const a of ABILITIES) {
		const v = char.abilities.scores[a];
		if (v == null) continue;
		set.add(a);
		b.scores[a].push({label: char.abilities.method === "dm" ? "Your DM gave you" : "Starting score", value: v});
	}

	// Level 1: origin first, so class choices can see what the hero already has
	const kin = first?.isSidekick ? null : speciesFor(b);
	const species = kin?.ent ?? null;
	const background = char.background && !first?.isSidekick ? db.get("background", char.background) ?? null : null;
	b.species = species;
	b.background = background;
	if (!first?.isSidekick) b.world = askWorld(b);
	const old = b.rules.get("variantrule:older-books");
	let bgOwner: Owner | null = null;
	if (background) {
		const o: Owner = bgOwner = {id: "bg", src: {label: background.name, kind: "background", uid: background._uid}, ent: background, step: "background", level: 1, from: background.name};
		const rule = b.rules.get(`background:${background._uid}`);
		b.fields(background, o, rule?.replaces);
		if (background.feats) featField(b, background.feats, o, "bg:feat", []);
		if (older(background)) old?.gain?.(b, o);
		const own = background.entries.filter((x: any) => x?.data?.isFeature || /^Feature: /.test(x?.name ?? ""));
		const other = b.world && own.length ? otherFeature(b, b.world, o) : undefined;
		const read = b.read(o, background, other ? background.entries.filter((x: any) => !own.includes(x)) : background.entries, rule);
		rule?.gain?.(b, o);
		read.gain();
		// The 2014 backgrounds each have a feature of their own
		if (other) gainGift(b, "charoption", other, {id: `bg:feature>${other}`, step: "background", level: 1, from: background.name});
		else for (const t of own) {
			gainAll(b, t._gains, {...o, id: `bg:${t.name.toLowerCase()}`, src: {...o.src, label: t.name.replace(/^Feature: /, "")}});
			b.feature({uid: `${background._uid}#${t.name.toLowerCase()}`, kind: "background", name: t.name.replace(/^Feature: /, ""), ent: background, from: background.name, level: 1, entries: t.entries});
		}
	}
	if (kin) gainSpecies(b, kin.ent, kin.wait, older(kin.ent));
	if (b.world) gainWorld(b, b.world);
	if (!first?.isSidekick) b.rules.get(`variantrule:languages-${char.edition}`)?.gain?.(b, {id: "lang", src: {label: "Languages"}, ent: {name: "Languages"}, step: "languages", level: 1, from: "Character creation"});

	const classes: ClassState[] = [];
	const hpParts: Part[] = [];
	for (const [i, lv] of char.levels.entries()) {
		const ent = db.need("class", lv.cls);
		b.now = i + 1;
		let c = classes.find(x => x.uid === ent._uid);
		if (!c) classes.push(c = {uid: ent._uid, ent, level: 0, first: i === 0, dropped: new Set(), variants: new Set()});
		c.level++;
		b.classLevels.set(c.uid, c.level);
		gainClassLevel(b, c);
		if (b.world && !first?.isSidekick) gainWorldAt(b, b.world, b.now);
		const faces = ent.hd?.faces ?? b.side?.faces ?? 8;
		const src: Src = {label: ent.name, kind: "class", uid: ent._uid};
		if (i === 0 && ent.isSidekick) hpParts.push({label: b.side ? `${b.side.ent.name}'s stat block` : "No creature chosen yet", value: b.side?.ent.hp.average ?? 0, src: b.side ? {label: b.side.ent.name, kind: "creature", uid: b.side.ent._uid} : undefined});
		else if (i === 0) hpParts.push({label: `${ent.name} 1: highest roll of d${faces}`, value: faces, src});
		else hpParts.push({label: `${ent.name} ${c.level}: ${lv.hp ? "rolled" : "fixed"}`, value: lv.hp ?? fixedHp(faces), src});
		b.settle();
	}
	b.settle();
	gainExtras(b);
	b.settle();
	const groups = gainGroups(b);
	b.settle();
	const bastion = first?.isSidekick ? null : gainBastion(b, groups.map(g => ({name: g.ent.name, score: g.score?.value})));
	b.settle();
	studyGear(b);
	for (const c of classes) finishClass(b, c);
	b.settle(true);
	gainOptional(b);
	b.settle(true);
	for (const {a, n, src} of b.setScores) { const now = b.score(a); if (now && now < n) b.scores[a].push({label: `${src.label}: at least ${n}`, value: n - now, src}); }

	// Gear
	if (classes[0]?.ent.startingEquipment?.defaultData) {
		const c = classes[0].ent;
		askPackage(b, bag, {id: c._uid, src: {label: c.name, kind: "class", uid: c._uid}, ent: c, step: "gear", level: 1, from: c.name}, c.startingEquipment.defaultData, `${c._uid}:gear`, c.startingEquipment.goldAlternative);
	}
	if (bgOwner && background?.startingEquipment) {
		const fix = b.rules.get(`background:${background._uid}`)?.gear;
		askPackage(b, bag, bgOwner, byText(db, background, fix ? fix(background.startingEquipment) : background.startingEquipment), "bg:gear");
	}
	for (const g of b.gearMore) bag.add(g.uid, g.qty, g.from, g.id);
	bag.coins += b.coinsMore;
	for (const [i, g] of char.gear.entries()) if (db.get("item", g.uid)) bag.add(g.uid, g.qty, g.paid != null ? "Bought" : "Added", `own:${i}`, {paid: g.paid, tag: g.tag, spell: g.spell});
	bag.coins += (char.coins ?? 0) + (char.purse ?? 0) + Math.round((char.dm?.num?.coins ?? 0) * 100) - char.gear.reduce((t, g) => t + (g.paid ?? 0), 0) - (bastion?.paid ?? 0) * 100;

	wearMagic(b, bag.items);
	b.settle(true);
	const attunement = attunements(b, bag.items);
	b.finish();
	if (classes.length > 1) b.rules.get(`variantrule:multiclassing-${char.edition}`)?.finish?.(b, {id: "multiclass", src: {label: "Multiclassing"}, ent: {name: "Multiclassing"}, step: "class", level: 1, from: "Multiclassing"});
	// "Your warlock spells" are those of the class, and some items only help one ability
	const helps = (l: SpellPart[], ability: Ability, cls?: string): SpellPart[] => l.filter(p => !p.only || (p.only.classes ? !!cls && p.only.classes.includes(cls) : p.only.ability === ability));
	for (const c of b.casters) { const cls = c.id.split("|")[0], hit = helps(b.spellAttack, c.ability, cls), dc = helps(b.spellDc, c.ability, cls); if (hit.length) c.attack = sum([...c.attack.parts, ...hit]); if (dc.length) c.dc = sum([...c.dc.parts, ...dc]); }
	b.attuneMax = b.tuned("attune", b.attuneMax);
	const onNow = attunement.filter(a => a.on).length;
	if (onNow > b.attuneMax.value) b.warnings.push({text: `You are attuned to ${onNow} magic items, but can only be attuned to ${b.attuneMax.value} at a time.`});

	// Hit Points: each level's roll plus Constitution counts for at least 1
	const con = b.mod("con");
	const hp: Part[] = hpParts.map((p, i) => (p.value + con < 1 && !(b.side && !i) ? {...p, label: `${p.label} (at least 1)`, value: 1 - con} : p));
	// A sidekick's stat block already counts its Constitution, so only a later raise adds to those Hit Dice
	const conWas = b.side ? Math.floor((b.side.ent.con - 10) / 2) : con, times = first?.isSidekick ? hpParts.length - 1 : hpParts.length;
	if (times > 0) hp.push({label: `Constitution modifier × ${times}`, value: con * times});
	if (b.side && con !== conWas) hp.push({label: `Constitution raised, × ${b.side.dice} Hit Dice`, value: (con - conWas) * b.side.dice});
	hp.push(...b.hp, ...b.dm("hp"));

	const {ac, other, worn} = armorClass(b, bag.items, b.warnings);
	for (const s of b.speedIf) {
		const heavy = worn.armor?.ent && /^HA/.test(String(worn.armor.ent.type));
		if (s.when === "none" ? !worn.armor : !heavy) b.speed.push({label: s.src.label, value: s.value, src: s.src});
	}
	const weight = bag.items.reduce((t, g) => t + g.weight, 0) + bag.coins / 100 / 50;
	encumbrance(b, weight);
	const other2 = skillsBy(b), dice = withDice(b);
	const notes = (on: string) => b.notes.filter(n => n.on === on);
	const saves: Save[] = ABILITIES.map(a => {
		const t = b.saves.get(a) ?? null;
		return {ability: a, trained: t, notes: [...notes(`save:${a}`)], num: sum([b.modPart(a), ...(t ? [{label: "Proficiency Bonus", value: b.pb, src: t}] : []), ...b.saveBonus.filter(x => x.on === "all" || x.on.includes(a)).map(x => x.part())])};
	});
	const skills: Skill[] = Object.entries(SKILLS).map(([s, a]) => {
		const have = other2?.on.has(a) ? {trained: other2.on.get(a)!, expert: other2.twice.get(a)} : b.skills.get(s);
		const parts: Part[] = [b.modPart(a)];
		if (have) parts.push({label: have.expert ? "Proficiency Bonus, doubled" : "Proficiency Bonus", value: b.pb * (have.expert ? 2 : 1), src: have.expert ?? have.trained});
		const half = have ? undefined : b.halfSkill.filter(x => x.on(s, a)).sort((x, y) => Number(y.up) - Number(x.up))[0];
		if (half) parts.push({label: "Half your Proficiency Bonus", value: half.up ? Math.ceil(b.pb / 2) : Math.floor(b.pb / 2), src: half.src});
		parts.push(...b.skillBonus.filter(x => x.on(s, a)).map(x => x.part()));
		return {name: cap(s), ability: a, num: b.tuned(`skill:${s}`, sum(parts)), trained: have?.trained ?? null, expert: have?.expert ?? null, notes: notes(`skill:${s}`)};
	});
	const perception = skills.find(s => s.name === "Perception")!;
	const speed = b.tuned("speed", sum(b.speed.length ? b.speed : [{label: "No species chosen yet", value: 0}]));

	const sizes: string[] = b.side ? [b.side.ent.size[0]] : b.sizeNow ? [b.sizeNow] : species?.size || [];
	const size = sizes.length > 1 ? b.pick({
		id: "sp:size", kind: "size", title: "Size", ask: "Choose your size.", count: 1, options: sizes.map(s => ({id: s, label: SIZE[s], lines: tall(species!, SIZE[s])})),
		owner: {id: "sp", src: {label: species!._versionBase?.name ?? species!.name, kind: "species", uid: species!._uid}, ent: species!, step: "species", level: 1, from: species!.name},
	})[0] ?? null : sizes[0] ?? null;

	const casters = b.casters;
	const carry = b.tuned("carry", carrying(b, size ?? "M"));
	for (const c of casters) { c.dc = b.tuned(`dc:${c.id}`, c.dc); c.attack = b.tuned(`attack:${c.id}`, c.attack); }
	const casting = ABILITIES.filter(a => b.spells.some(s => s.ability === a) && !casters.some(c => c.ability === a)).map(a => ({
		ability: a, from: [...new Set(b.spells.filter(s => s.ability === a).map(s => s.from.label))], dc: b.tuned(`dc:${a}`, sum([...b.dc(a).parts, ...helps(b.spellDc, a)])),
		attack: b.tuned(`attack:${a}`, sum([b.modPart(a), {label: "Proficiency Bonus", value: b.pb}, ...helps(b.spellAttack, a)])),
	}));
	// "A number of times equal to your Intelligence modifier" may come to -1. That means never, not less than never
	const never = (n: Num): Num => (n.value < 0 ? {...n, value: 0, parts: [...n.parts, {label: "Never less than none", value: -n.value}]} : n);
	for (const r of b.resources) r.max = never(b.tuned(`uses:${r.id}`, r.max));
	for (const f of b.features) for (const n of f.numbers) n.num = b.tuned(`number:${f.uid}:${n.label}`, n.num);
	if (carry.value && weight > carry.value) b.warnings.push({text: `Your gear weighs ${Math.round(weight)} lb., more than the ${carry.value} lb. you can carry.`, from: {label: "Carrying Capacity", kind: "variantrule", uid: "carrying capacity|xphb"}});

	const magic = slotsOf(b, casters);
	const pets = companions(b, casters, magic.slotNums);
	const points = spellPoints(b);
	if (points) magic.slotNums = magic.slotNums.filter(x => x.pact);
	const hits = (l: ReturnType<typeof attacks>) => l.map(a => ({...a, hit: dice(a.hit)}));
	// A sidekick keeps the attacks of its stat block, and they grow with it
	const sideAttacks = b.side ? ownAttacks(b.side.ent, growthOf(char, b.side.ent, Object.fromEntries(ABILITIES.map(a => [a, b.mod(a)])) as Record<Ability, number>, b.pb), {label: b.side.ent.name, kind: "creature", uid: b.side.ent._uid})
		.map(a => ({...a, hit: b.tuned(`hit:${a.id}`, a.hit), damage: a.damage.map((d, i) => (i ? d : {...d, bonus: b.tuned(`damage:${a.id}`, d.bonus)}))})) : [];
	const order: Record<string, number> = {class: 0, species: 1, background: 2, abilities: 3, languages: 4, features: 5, spells: 6, gear: 7, bastion: 8};
	const parts = (a: Ability): Num => ({...sum([...b.scores[a], ...(b.scores[a].length ? b.dm(`score:${a}`) : [])]), id: `score:${a}`});
	return {
		level: char.levels.length,
		classes: classes.map(c => ({uid: c.uid, name: c.ent.name, level: c.level, subclass: c.subclass ? {uid: c.subclass._uid, name: c.subclass.name} : undefined})),
		species, background, size: size ? SIZE[size] : null, creatureType: b.side ? cap(kindOf(b.side.ent)) : b.creatureNow ?? (species ? cap([species.creatureTypes ?? ["humanoid"]].flat().map((t: any) => (typeof t === "string" ? t : t.choose?.join(" or "))).join(", ")) : null),
		pb: {...b.pbNum(), id: "pb"},
		abilities: Object.fromEntries(ABILITIES.map(a => [a, {score: parts(a), mod: b.mod(a), set: set.has(a)}])) as Sheet["abilities"],
		saves: saves.map(s => ({...s, num: dice(b.tuned(`save:${s.ability}`, s.num))})), skills: skills.map(s => ({...s, num: dice(s.num)})),
		tools: [...b.tools.values()].sort((x, y) => x.name.localeCompare(y.name)),
		languages: [...b.languages.values()],
		armor: [...b.armor].map(([k, from]) => ({name: k === "shield" ? "Shields" : `${cap(k)} armor`, from})),
		weapons: [...b.weapons.values()],
		hp: {...sum(hp), id: "hp"}, hitDice: hitDice(classes, b),
		ac, acOther: other,
		initiative: b.tuned("initiative", sum([b.modPart("dex"), ...b.initiative, ...halfInitiative(b)])),
		speed, speeds: speeds(b, speed.value, worn.armor?.ent ?? null).map(x => ({...x, num: b.tuned(`speed:${x.name}`, x.num)})),
		senses: [...b.senses].map(([name, x]) => ({name, num: b.tuned(`sense:${name}`, x.num)})),
		passivePerception: {...sum([{label: "Base", value: 10}, ...perception.num.parts, ...b.passiveBonus]), id: "passive"},
		resist: b.resist, defenses: b.defenses, notes: b.notes,
		unfinished: b.unfinished, classNumbers: classNumbers(classes),
		attacks: hits([...sideAttacks, ...b.naturals.map(a => ({...a, hit: b.tuned(`hit:${a.id}`, a.hit)})), ...attacks(b, bag.items, hooks)]), attacksPerAction: b.tuned("attacks", b.attackCount), critOn: b.tuned("crit", b.critOn), masteries: b.masteries, shaped: hooks.extra.map(e => ({...e, entries: e._tells ?? e.entries ?? []})),
		casters: casters.map(c => ({...c, attack: dice(c.attack)})), casting: casting.map(c => ({...c, attack: dice(c.attack)})), spells: b.spells, ...magic, points, extra: extraScores(b), rules: char.table?.rules ?? [], companions: pets, sidekick: b.side?.ent ?? null, groups, bastion, pointed: pointedAt(b),
		features: b.features.filter(f => !f.quiet), resources: b.resources, phases: b.phases,
		gear: bag.items, attunement: {items: attunement, max: b.attuneMax}, coins: bag.coins, weight, carry,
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
/** Climbing, swimming and flying: a set number, or as fast as walking, whichever is better. */
function speeds (b: Build, walk: number, armor: Ent | null): Sheet["speeds"] {
	const out = new Map<string, Num>([...b.speedAs].map(([name, x]) => [name, num(walk * x.times, `Speed${x.times === 1 ? "" : ` × ${x.times}`}`, x.from)]));
	for (const [name, n] of b.speedFixed) if ((out.get(name)?.value ?? 0) < n.value) out.set(name, n);
	// Wings and claws that don't work in armor: the armor worn now decides
	const worn = String(armor?.type ?? "").split("|")[0];
	for (const [name, no] of b.noSpeedIn) if (out.has(name) && no.armor.includes(worn)) { out.delete(name); b.warnings.push({text: `You can't ${name.toLowerCase()} in ${armor!.name}.`, from: no.from}); }
	return [...out].map(([name, n]) => ({name, num: n}));
}

/** Half the Proficiency Bonus counts once, however many features grant it, and never beside the whole one. */
function halfInitiative (b: Build): Part[] {
	const best = b.flags.has("proficient initiative") ? undefined : b.halfSkill.filter(x => x.initiative).sort((x, y) => Number(y.up) - Number(x.up))[0];
	return best ? [{label: `Half your Proficiency Bonus${best.up ? ", rounded up" : ""}`, value: best.up ? Math.ceil(b.pb / 2) : Math.floor(b.pb / 2), src: best.src}] : [];
}
/** The columns of a class's own table that aren't about spells: Rages, Sneak Attack, Ki Points and so on. */
function classNumbers (classes: ClassState[]): Sheet["classNumbers"] {
	return classes.flatMap(c => (c.ent.classTableGroups ?? []).filter((g: any) => !g.rowsSpellProgression).flatMap((g: any) => g.colLabels.map((l: string) => plain(l)))
		.filter((l: string) => l && !/^(?:Cantrips|Spells|Prepared Spells|Spell Slots|Slot Level|Invocations|Infusions Known|Weapon Mastery|Talents|Disciplines|Plans)/.test(l))
		.map((label: string) => ({label, value: cell(tableValue(c.ent.classTableGroups, new RegExp(`^${label.replace(/[()+]/g, "\\$&")}$`), c.level)), from: {label: `${c.ent.name} ${c.level}`, kind: "class" as const, uid: c.uid}}))
		.filter((x: any) => x.value && x.value !== "—"));
}
/** What a cell of a class table says. */
export function cell (v: any): string {
	if (v == null) return "";
	if (typeof v !== "object") return plain(String(v));
	if (v.type === "dice") return v.toRoll.map((d: any) => `${d.number}d${d.faces}`).join(" + ");
	if (v.type === "bonus") return `+${v.value}`;
	if (v.type === "bonusSpeed") return v.value ? `+${v.value} ft.` : "";
	return plain(String(v.value ?? ""));
}

/** Spell slots. With more than one spellcasting class they are combined, and Pact Magic always stays apart. */
function slotsOf (b: Build, casters: Caster[]): Pick<Sheet, "slots" | "pactSlots" | "slotNums"> {
	const own = rawSlots(b, casters);
	const slot = (list: number[], pact: boolean, i: number): Num => {
		const more = list[i] && !pact ? b.slotMore.filter(x => x.level === i + 1) : [];
		return sum([{label: pact ? "Pact Magic slots" : "Spell slots", value: list[i] ?? 0}, ...more.map(x => ({label: x.src.label, value: x.value, src: x.src}))]);
	};
	const nums = (list: number[], pact: boolean): Sheet["slotNums"] => Array.from({length: Math.max(list.length, 9)}, (_, i) => ({pact, level: i + 1, num: b.tuned(`slot:${pact ? "pact:" : ""}${i + 1}`, slot(list, pact, i))})).filter(x => x.num.value > 0);
	const onlyPact = casters.some(c => c.pact) && !casters.some(c => !c.pact && c.slots.some(Boolean));
	const slotNums = [...nums(own.slots, onlyPact), ...nums(own.pactSlots ?? [], true)];
	const flat = (pact: boolean): number[] => { const l = slotNums.filter(x => x.pact === pact), out = Array(Math.max((pact && !onlyPact ? own.pactSlots : own.slots)?.length ?? 0, ...l.map(x => x.level))).fill(0); for (const x of l) out[x.level - 1] = x.num.value; return out; };
	return {slots: flat(onlyPact), ...(own.pactSlots ? {pactSlots: flat(true)} : {}), slotNums};
}
function rawSlots (b: Build, casters: Caster[]): {slots: number[]; pactSlots?: number[]} {
	const pact = casters.find(c => c.pact), rest = casters.filter(c => !c.pact && c.slots.some(Boolean));
	if (!rest.length) return {slots: pact?.slots ?? []};
	let slots = rest[0].slots;
	if (rest.length > 1) {
		const level = (c: Caster) => b.classLevels.get(c.id.split(":")[0]) ?? 0;
		const total = rest.reduce((t, c) => t + ({full: level(c), "half up": Math.ceil(level(c) / 2), "half down": Math.floor(level(c) / 2), third: Math.floor(level(c) / 3), pact: 0, none: 0})[c.weight], 0);
		// The Multiclass Spellcaster table is the same as any full spellcaster's own
		slots = total ? b.db.need("class", `wizard|${b.coreSource}`).classTableGroups.find((g: any) => g.rowsSpellProgression).rowsSpellProgression[total - 1] : [];
	}
	return {slots, pactSlots: pact?.slots};
}

function hitDice (classes: ClassState[], b: Build): Sheet["hitDice"] {
	if (b.side) return [{faces: b.side.faces, count: b.side.dice + b.level - 1}];
	const by = new Map<number, number>();
	for (const c of classes) if (c.ent.hd) by.set(c.ent.hd.faces, (by.get(c.ent.hd.faces) || 0) + c.level);
	return [...by].map(([faces, count]) => ({faces, count})).sort((x, y) => y.faces - x.faces);
}

/** How many picks are still missing before the character is finished. */
export const missing = (s: Sheet): number => s.choices.filter(c => !c.optional).reduce((n, c) => n + Math.max(0, Math.min(c.count, c.kind === "points" ? c.count : c.options.length) - c.picked.length), 0);
export {ABILITY_NAME};
