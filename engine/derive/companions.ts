// Every creature that comes with the hero: companions, familiars, animal shapes, and what the hero's spells can call.
import type {Ent} from "../loader/copy.ts";
import {ABILITIES, ABILITY_NAME, cap, modOf, num, sum, type Ability, type Caster, type Character, type Companion, type Option, type Sheet, type Src} from "../model.ts";
import type {Build, Owner} from "./build.ts";
import {canFly, canSwim, creatureLine, crOf, crText, isSwarm, kindOf, statBlock, type Growth, type Master, type StatBlock} from "./creature.ts";

/** Entries whose text only names a creature, as an example, a foe or a neighbour. `tests/creatures.test.ts` checks that every other mention shows up on the sheet. */
export const ONLY_NAMED = [
	/^classFeature:favored enemy\|/, /^subclassFeature:(?:wild surge|wild magic surge|the genie|winter walker)\|/, /^background:/, /^species:vampire/, /^charoption:spy\|/,
	/^reward:(?:charm of (?:air bubbles|biting cold|bounty|cold resistance|instant tools|snowball strike|the black rose|the ice troll|the mirage|the snow walker|the traveler's haven|the water bearer)|blessing of unearned riches|time of the dragon|ancient seal|innocent blood)\|/,
	/^spell:(?:locate creature|major image|maze|sequester|wish|mass polymorph)\|/,
	// These change the familiar, which has its own place on the sheet
	/^optionalfeature:(?:pact of the chain|pact of the legion|call of the void)\|/, /^feat:(?:strixhaven mascot|servo crafting)\|/, /^subclassFeature:necromancy spellbook\|/, /^spell:find familiar\|/,
	/^classFeature:wild shape\|/,
];

/** The creatures an entry's text links to, by id. */
export function creaturesIn (entries: any, b: {db: Build["db"]}): string[] {
	const out = new Set<string>();
	const add = (name: string, src?: string): void => { const u = `${name}|${src || "mm"}`.toLowerCase(); if (b.db.get("creature", u)) out.add(u); };
	const walk = (x: any): void => {
		if (typeof x === "string") for (const m of x.matchAll(/\{@creature ([^|}]+)(?:\|([^|}]*))?/g)) add(m[1].trim(), m[2]?.trim());
		else if (Array.isArray(x)) x.forEach(walk);
		else if (x && typeof x === "object") { if (x.type === "statblock" && (x.tag === "creature" || x.prop === "monster")) add(x.name, x.source); Object.values(x).forEach(walk); }
	};
	walk(entries);
	return [...out];
}
/** "Bestial Spirit" comes as Air, Land and Water, each with a stat block of its own. */
export const formsOf = (db: Build["db"], uid: string): string[] => {
	const e = db.need("creature", uid);
	const kin = e.summonedBySpell || e.summonedByClass || e._versions ? db.all("creature").filter(v => v._versionBase && `${v._versionBase.name}|${v._versionBase.source}`.toLowerCase() === uid) : [];
	return kin.length ? kin.map(k => k._uid) : [uid];
};

/** By the list of creatures itself, which changes when one is made at this table. */
const beasts = new WeakMap<object, Ent[]>();
/** Every plain Beast stat block: no swarms, and no beast with a name of its own. */
export function allBeasts (b: Pick<Build, "db">): Ent[] {
	let l = beasts.get(b.db.all("creature"));
	if (!l) beasts.set(b.db.all("creature"), l = b.db.all("creature").filter(e => kindOf(e) === "beast" && !isSwarm(e) && !e.isNamedCreature && !e.isNpc && !e._versionBase && !Number.isNaN(crOf(e))).sort((x, y) => crOf(x) - crOf(y) || x.name.localeCompare(y.name)));
	return l;
}
export function creatureOptions (b: Build, list: Ent[], why: (e: Ent) => string | undefined, recommended: string[] = []): Option[] {
	return list.map(e => ({id: e._uid, label: e.name, note: creatureLine(e), kind: "creature" as const, uid: e._uid, blocked: why(e), recommended: recommended.includes(e._uid) || undefined, book: b.db.bookName(e.source)}));
}

const LARGEST = ["T", "S", "M"];
/** Which Beasts a Druid can turn into at this level, and how many forms a 2024 Druid knows. */
export function wildShape (b: Build, o: Owner): void {
	b.onFinish(() => {
		const l = b.clsLevel(o), moon = b.features.some(f => f.name === "Circle Forms");
		const newer = o.ent.source === "XPHB";
		const max = moon ? (newer ? Math.max(1 / 4, Math.floor(l / 3)) : l >= 6 ? Math.floor(l / 3) : 1) : l >= 8 ? 1 : l >= 4 ? 1 / 2 : 1 / 4;
		const cr = {0.25: "1/4", 0.5: "1/2"}[max] ?? String(max);
		const why = (e: Ent): string | undefined => {
			if (crOf(e) > max) return `Challenge Rating ${crText(e)}. At this level you can take forms up to ${cr}`;
			if (canFly(e) && l < 8) return "It has a Fly Speed, which needs Druid level 8";
			if (!newer && canSwim(e) && l < 4) return "It has a swimming speed, which needs Druid level 4";
			return undefined;
		};
		const options = creatureOptions(b, allBeasts(b).filter(e => b.allowed(e)), why, newer ? creaturesIn(o.ent.entries, b) : []);
		const count = newer ? (l >= 8 ? 8 : l >= 4 ? 6 : 4) : options.filter(x => !x.blocked).length;
		const picked = b.pick(newer
			? {id: `${o.id}:forms`, kind: "creature", title: "Wild Shape: known forms", ask: `Choose ${count} beasts you can turn into, up to Challenge Rating ${cr}.`, count, options, owner: o,
				swap: {count: 1, when: "rest", quote: "Whenever you finish a Long Rest, you can replace one of your known forms with another eligible form."}}
			: {id: `${o.id}:forms`, kind: "creature", title: "Wild Shape: beasts you have seen", ask: `You can turn into any beast you have seen, up to Challenge Rating ${cr}. Mark the ones you want at hand.`, count, options, owner: o, optional: true});
		b.companions.push({id: "shape", group: "shape", title: "Wild Shape", from: o.src, forms: picked, choice: `${o.id}:forms`, cls: o.cls, moon});
	});
}

/** The 2014 Beast Master's own beast, which grows with the hero's Proficiency Bonus. */
export function rangersCompanion (b: Build, o: Owner): void {
	const why = (e: Ent): string | undefined => (crOf(e) > 1 / 4 ? `Challenge Rating ${crText(e)}, and it must be 1/4 or lower` : ![e.size].flat().some((s: string) => LARGEST.includes(s)) ? "Larger than Medium" : undefined);
	const forms = b.pick({id: `${o.id}:beast`, kind: "creature", title: "Ranger's Companion", ask: "Choose the beast that travels with you.", count: 1, options: creatureOptions(b, allBeasts(b).filter(e => b.allowed(e)), why), owner: o});
	b.companions.push({id: "beast", group: "companion", title: "Ranger's Companion", from: o.src, forms, choice: `${o.id}:beast`, cls: o.cls, trained: true});
}
export function primalCompanion (b: Build, o: Owner): void {
	const forms = b.pick({id: `${o.id}:beast`, kind: "creature", title: "Primal Companion", ask: "Choose the stat block of your primal beast.", count: 1, options: creatureOptions(b, creaturesIn(o.ent.entries, b).map(u => b.db.need("creature", u)), () => undefined), owner: o,
		swap: {count: 1, when: "rest", quote: o.ent.source === "XPHB" ? "Whenever you finish a Long Rest, you can summon a different primal beast" : "When you finish a long rest, you can summon a different primal beast."}});
	b.companions.push({id: "primal", group: "companion", title: "Primal Companion", from: o.src, forms, choice: `${o.id}:beast`, cls: o.cls});
}

/** A form for the familiar, once the hero can cast Find Familiar. Nothing has to be chosen, since the spell lets the form change every time. */
function familiar (b: Build, casters: Caster[]): void {
	const spell = b.spells.find(s => s.ent.name === "Find Familiar");
	const special = b.features.filter(f => /^(?:pact of the chain|pact of the legion|call of the void|strixhaven mascot|servo crafting|necromancy spellbook|draconic familiar)\|/.test(f.uid));
	if (!spell && !special.length) return;
	const text = (spell?.ent ?? b.db.need("spell", `find familiar|${b.coreSource}`));
	const normal = creaturesIn(text.entries, b), more = special.flatMap(f => creaturesIn(f.entries, b).flatMap(u => formsOf(b.db, u)));
	const wide = allBeasts(b).filter(e => b.allowed(e) && !normal.includes(e._uid) && (b.edition === "2024" ? crOf(e) === 0 : e.familiar));
	const src: Src = {label: text.name, kind: "spell", uid: text._uid};
	const o: Owner = {id: "familiar", src, ent: text, step: "spells", level: 1, from: text.name};
	const options = [
		...creatureOptions(b, [...new Set(more)].map(u => b.db.need("creature", u)), () => undefined).map(x => ({...x, group: "Special forms"})),
		...creatureOptions(b, normal.filter(u => !more.includes(u)).map(u => b.db.need("creature", u)), () => undefined).map(x => ({...x, group: "The spell's own list"})),
		...creatureOptions(b, wide.filter(e => !more.includes(e._uid)), () => undefined).map(x => ({...x, group: b.edition === "2024" ? "Other Beasts with a Challenge Rating of 0" : "Only if your DM agrees"})),
	];
	// "When you cast the spell in this way, your familiar always takes the form of a pseudodragon."
	const dragon = special.find(f => f.uid.startsWith("draconic familiar|"));
	if (dragon && special.length === 1 && (!spell || spell.from.uid === dragon.uid)) return void b.companions.push({id: "familiar", group: "familiar", title: "Familiar", from: {label: dragon.name, kind: dragon.kind, uid: dragon.uid}, forms: more, caster: casters[0]?.id});
	const forms = b.pick({id: "familiar:form", kind: "creature", title: "Your familiar", ask: "Choose the form it usually takes. You can change it whenever you cast the spell again.", count: 1, options, owner: o, optional: true});
	b.companions.push({id: "familiar", group: "familiar", title: "Familiar", from: spell?.from.kind !== "class" && spell ? spell.from : src, forms, choice: "familiar:form", caster: spell?.caster ?? casters[0]?.id});
}

/** Collects what the sheet lists under companions, once spells and spellcasting numbers are known. */
export function companions (b: Build, casters: Caster[], slots: Sheet["slotNums"]): Companion[] {
	familiar(b, casters);
	// A companion with a choice of its own already covers everything its feature names
	const own = new Set(b.companions.filter(c => c.choice).map(c => `${c.from.kind}:${c.from.uid}`));
	const seen = new Set(b.companions.flatMap(c => c.forms));
	const only = (kind: string, uid: string): boolean => ONLY_NAMED.some(r => r.test(`${kind}:${uid}`));
	const classId = (e: Ent): string | undefined => (e.className ? `${e.className}|${e.classSource}`.toLowerCase() : undefined);
	for (const f of b.features) {
		if (f.quiet || only(f.kind, f.uid) || own.has(`${f.kind}:${f.uid.split("#")[0]}`)) continue;
		const forms = creaturesIn(f.entries, b).filter(u => !seen.has(u) && !b.companions.some(c => c.of === u));
		if (!forms.length) continue;
		forms.forEach(u => seen.add(u));
		const shape = f.name === "Elemental Wild Shape";
		b.companions.push({id: f.uid, group: shape ? "shape" : "companion", title: f.name, from: {label: f.name, kind: f.kind, uid: f.uid.split("#")[0]}, forms: forms.flatMap(u => formsOf(b.db, u)), of: forms.length === 1 ? forms[0] : undefined, cls: classId(f.ent) ?? undefined});
	}
	const top = (c?: Caster): number => Math.max(0, ...slots.filter(s => !c || !!c.pact === s.pact).map(s => s.level));
	const once = new Set<string>();
	for (const s of b.spells) {
		if (once.has(s.uid) || only("spell", s.uid)) continue;
		once.add(s.uid);
		const forms = creaturesIn(s.ent.entries, b).flatMap(u => formsOf(b.db, u));
		if (!forms.length) continue;
		const caster = casters.find(c => c.id === s.caster);
		b.companions.push({id: `spell:${s.uid}`, group: "summon", title: s.ent.name, from: {label: s.ent.name, kind: "spell", uid: s.uid}, forms, caster: caster?.id, ability: s.ability ?? undefined, slot: {min: s.ent.level, max: Math.max(s.ent.level, top(caster))}});
	}
	for (const c of b.companions) { const mine = b.petBonus.filter(p => p.who(c)); if (mine.length) c.bonus = mine; }
	return b.companions;
}

/** The hero's side of a stat block: what "your spell attack modifier" and "your Ranger level" stand for. */
export function masterOf (s: Sheet, c: Companion, slot?: number): Master {
	const mine = c.caster ? s.casters.find(x => x.id === c.caster) : c.cls ? s.casters.find(x => x.id.startsWith(c.cls!)) : undefined;
	const caster = mine ?? (c.group === "summon" && c.ability ? undefined : s.casters[0]);
	const ability = c.ability ?? caster?.ability;
	const mod = Object.fromEntries(ABILITIES.map(a => [a, s.abilities[a].mod])) as Record<Ability, number>;
	return {
		pb: s.pb.value, level: s.level, classes: Object.fromEntries(s.classes.map(x => [x.name.toLowerCase(), x.level])), mod,
		attack: caster?.attack.value ?? (ability ? mod[ability] + s.pb.value : undefined), dc: caster?.dc.value ?? (ability ? 8 + mod[ability] + s.pb.value : undefined), cast: ability ? mod[ability] : undefined,
		slot: slot ?? c.slot?.min,
	};
}

/** A companion's stat block as it stands on this hero's sheet. */
export function companionBlock (db: Build["db"], char: Character, s: Sheet, c: Companion, uid: string, slot?: number): StatBlock {
	const m = masterOf(s, c, slot);
	if (c.group === "self") return statBlock(db.need("creature", uid), null, db, {self: {growth: growthOf(char, db.need("creature", uid), m.mod, s.pb.value), sheet: s}});
	const newer = !!c.from.uid?.endsWith("xphb") || (!c.from.uid && char.edition === "2024");
	return statBlock(db.need("creature", uid), m, db, {
		dm: char.dm?.num ?? {}, bonus: c.bonus,
		trained: c.trained ? {pb: s.pb.value, hp: 4 * (m.classes.ranger ?? 0)} : undefined,
		shape: c.group === "shape" ? {edition: newer ? "2024" : "2014", sheet: s, ac: c.moon && newer ? sum([{label: "Circle Forms", value: 13, src: c.from}, {label: "Wisdom modifier", value: m.mod.wis}]) : undefined} : undefined,
	});
}

/** How far a sidekick has come from its printed stat block. */
export function growthOf (char: Character, e: Ent, now: Record<Ability, number>, pb: number): Growth {
	return {up: pb - 2, was: Object.fromEntries(ABILITIES.map(a => [a, modOf(e[a])])) as Record<Ability, number>, now, hit: char.picks["warrior sidekick|tce:L1:martial role:role"]?.[0] === "attacker" ? 2 : 0};
}

// ---------------------------------------------------------------- sidekicks

/** What an ordinary creature with a sidekick class starts from. */
export interface Sidekick { ent: Ent; faces: number; dice: number }
const speaks = (e: Ent): boolean => (e.languages ?? []).some((l: string) => !/can't speak|cannot speak|^understands|^knew|^—$/i.test(l));
const plural = (k: string): string => ({fey: "fey", undead: "undead", monstrosity: "monstrosities"} as Record<string, string>)[k] ?? `${k}s`;
const pool = new WeakMap<object, Ent[]>();

/** "A sidekick can be any type of creature with a stat block [...] but the challenge rating in its stat block must be ½ or lower." */
export function askSidekick (b: Build, cls: Ent): Sidekick | null {
	const o: Owner = {id: cls._uid, src: {label: cls.name, kind: "class", uid: cls._uid}, ent: cls, step: "class", level: 1, from: cls.name, cls: cls._uid};
	let all = pool.get(b.db.all("creature"));
	if (!all) pool.set(b.db.all("creature"), all = b.db.all("creature").filter(e => !e._versionBase && !e.isNamedCreature && !e.summonedByClass && !e.summonedBySpell && !isSwarm(e) && crOf(e) <= 1 / 2 && /d\d+/.test(e.hp?.formula ?? "")).sort((x, y) => x.name.localeCompare(y.name)));
	const talk = !/^Warrior/.test(cls.name);
	const got = b.pick({
		id: `${cls._uid}:creature`, kind: "creature", title: "Who is your sidekick?", ask: "Choose the creature that becomes your sidekick. Its stat block is where it starts.", count: 1, owner: o,
		options: creatureOptions(b, all.filter(e => b.allowed(e)), e => (talk && !speaks(e) ? "It must be able to speak at least one language" : undefined)).map(x => ({...x, group: cap(plural(kindOf(b.db.need("creature", x.uid!)))), note: x.note!.replace(/^(\w+(?: or \w+)?) \w+/, "$1")})),
	})[0];
	if (!got) return null;
	const ent = b.db.need("creature", got);
	const m = /(\d+)d(\d+)/.exec(ent.hp.formula)!;
	return {ent, faces: Number(m[2]), dice: Number(m[1])};
}
/** Puts the creature's own numbers on the sheet, in place of a species and a background. */
export function gainSidekick (b: Build, s: Sidekick): void {
	const e = s.ent, src: Src = {label: e.name, kind: "creature", uid: e._uid};
	const base = Object.fromEntries(ABILITIES.map(a => [a, Math.floor((e[a] - 10) / 2)])) as Record<Ability, number>;
	for (const a of ABILITIES) b.scores[a].push({label: e.name, value: Number(e[a]), src});
	const walk = typeof e.speed === "number" ? e.speed : e.speed?.walk?.number ?? e.speed?.walk ?? 0;
	b.speed.push({label: e.name, value: walk, src});
	for (const k of ["burrow", "climb", "fly", "swim"]) if (e.speed?.[k]) b.moveFixed(cap(k), e.speed[k].number ?? (e.speed[k] === true ? walk : e.speed[k]), src);
	for (const x of e.senses ?? []) { const m = /^(\w+) (\d+) ft/.exec(x); if (m) b.addSense(cap(m[1]), Number(m[2]), src); }
	for (const l of e.languages ?? []) b.addLanguage(cap(l), src);
	const pb = 2;
	for (const [a, v] of Object.entries<string>(e.save ?? {})) {
		b.saves.set(a as Ability, src);
		const more = Number(v) - base[a as Ability] - pb;
		if (more) b.saveBonus.push({on: [a as Ability], part: () => ({label: e.name, value: more, src})});
	}
	for (const [k, v] of Object.entries<string>(e.skill ?? {})) {
		const a = SKILL_ABILITY(b, k);
		if (!a) continue;
		b.trainSkill(k, src);
		const more = Number(v) - base[a] - pb;
		if (more === pb) b.defer(1, () => b.expertSkill(k, src));
		else if (more) b.skillBonus.push({on: x => x === k, part: () => ({label: e.name, value: more, src})});
	}
	const each = (list: any[] | undefined, key: string, use: (t: string, when?: string) => void): void => { for (const x of list ?? []) typeof x === "string" ? use(cap(x)) : x.special ? use(cap(x.special)) : (x[key] as any[]).filter(y => typeof y === "string").forEach(y => use(cap(y), [x.preNote, x.note].filter(Boolean).join(" ") || undefined)); };
	each(e.resist, "resist", (t, w) => b.addResist(t, src, w));
	each(e.immune, "immune", (t, w) => b.addDefense("immune", t, src, w));
	each(e.vulnerable, "vulnerable", (t, w) => b.addDefense("vulnerable", t, src, w));
	each(e.conditionImmune, "conditionImmune", (t, w) => b.addDefense("condition", t, src, w));
	const ac = [e.ac ?? 10].flat()[0], flat = typeof ac === "number" ? ac : ac.ac ?? 10;
	b.acFormulas.push({label: e.name, from: src, make: () => num(flat, "Its stat block", src)});
	b.companions.push({id: "self", group: "self", title: e.name, from: src, forms: [e._uid]});
}
const SKILL_ABILITY = (b: Build, k: string): Ability | undefined => { const n = b.db.all("skill").find(s => s.name.toLowerCase() === k)?.ability as Ability | undefined; return n && ABILITY_NAME[n] ? n : undefined; };
/** Humanoids, and creatures that already use a weapon, also learn weapons. */
export const usesWeapons = (s: Sidekick, b: Build): boolean => kindOf(s.ent) === "humanoid" || b.db.all("item").some(i => i.weapon && !i.rarity?.match(/^(?!none)/) && (s.ent.action ?? []).some((a: any) => a.name.replace(/ \(.*/, "").toLowerCase() === i.name.toLowerCase()));
