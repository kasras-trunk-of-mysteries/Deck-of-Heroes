// Things made at this table: a species, a class, a feat, a spell, anything a player can choose.
// The hero's file holds the answers of a short form. Here they become entries of the same shape as the book's, so that the same code reads, lists and shows them.
import {clone, mapStrings, splitByTags, type Ent} from "./loader/copy.ts";
import type {Db, Kind} from "./loader/load.ts";
import {ABILITIES, ABILITY_NAME, cap, signed, type Ability, type Character, type Edition, type Own, type OwnKind, type OwnPart} from "./model.ts";
import {SKILLS} from "./derive/build.ts";
import {gainWords} from "./derive/gains.ts";
import {printed} from "./derive/feats.ts";

/** Stands in for a book wherever one is named. */
export const OWN = "own";
export const OWN_BOOK = "Made by you";
export const optionId = (o: Own): string => `own:${o.tag}`;
/** The kind of entry a form makes. One more answer to a question is kept like a gift, so that it can be read. */
export const entryKind = (k: OwnKind): Kind => (k === "choice" ? "charoption" : k);
export const nameOfOwn = (o: Own): string => o.name.trim() || "Without a name";

const list = <T>(v: T[] | undefined): T[] => v ?? [];
/** What was typed, as paragraphs. Nothing in it may look like the book's own markup, except the dice, which can then be read out. */
function words (text: string | undefined): string[] {
	return (text ?? "").replace(/[{}]/g, "").split(/\n+/).map(x => x.trim()).filter(Boolean).map(x => x.replace(/\b(\d{0,2}d(?:4|6|8|10|12|20|100)(?: ?[+−-] ?\d+)?)(?= [A-Za-z]+ damage| damage)/g, (_, d: string) => `{@damage ${d.replace("−", "-")}}`));
}
const effects = (p: Pick<Own, "gains">, db: Db): any[] => { const l = list(p.gains).map(g => gainWords(g, db)).filter(Boolean); return l.length ? [{type: "list", items: l.map(x => `${x}.`)}] : []; };
const body = (p: Pick<Own, "text" | "gains">, db: Db): any[] => [...words(p.text), ...effects(p, db)];
/** What the fields say, in the words and the order the books use, for kinds whose entry prints it. */
function printedFields (o: Own, f: Fields, db: Db, edition: Edition): any[] {
	const line = (name: string, l: string[]) => (l.length ? [{type: "item", name: `${name}:`, entry: l.join(", ")}] : []), names = (l: string[] | undefined) => list(l).map(cap);
	const all = o.kind === "background" ? [
		...(edition === "2024" ? line("Ability Scores", list<string>(f.raise).map(a => ABILITY_NAME[a as Ability])) : []), ...line("Feat", f.feat && db.get("feat", f.feat) ? [`{@feat ${f.feat}|${printed(db.need("feat", f.feat))}}`] : []),
		...line("Skill Proficiencies", names(f.skills)), ...line("Tool Proficiencies", names(f.tools)), ...line("Languages", f.languages ? [`${f.languages} of your choice`] : []),
	] : o.kind === "item" ? [
		...line("Bonus", f.plus ? [isArmor(f) || f.what === "S" ? `${signed(f.plus)} to Armor Class` : isWeapon(f) ? `${signed(f.plus)} to attack and damage rolls made with it` : ""].filter(Boolean) : []), ...line("Charges", f.charges ? [`${f.charges}, all back at dawn`] : []),
	] : o.kind === "subclass" ? line("Always prepared", list<{at: number; uid: string}>(f.always).filter(s => db.get("spell", s.uid)).toSorted((a, b) => a.at - b.at).map(s => `{@spell ${s.uid}|${db.need("spell", s.uid).name}} (level ${s.at})`)) : [];
	return all.length ? [{type: "list", style: "list-hang-notitle", items: all}] : [];
}
const named = (p: OwnPart, db: Db): any => ({type: "entries", name: p.name.trim() || "Without a name", entries: body(p, db), _gains: p.gains, _at: p.at});

type Fields = Record<string, any>;
interface Laid { kind: Kind; ent: Ent; /** Other names it is looked up by. */ also?: string[]; line?: string }

/** The book's spellcasting feature, told of the new class: its own name, its lists and its ability. */
function inOtherWords (entries: any, like: Ent, name: string, lists: string[], ability: Ability): any {
	const swap = (s: string) => s.replace(new RegExp(`\\b${like.name} (spell list|spells?\\b)`, "g"), `${lists.join(" or ")} $1`).replace(new RegExp(`\\b${like.name}\\b`, "g"), name).replace(new RegExp(`\\b${ABILITY_NAME[like.spellcastingAbility as Ability]}\\b`, "g"), ABILITY_NAME[ability]);
	return mapStrings(clone(entries), s => splitByTags(s).map(x => (x.startsWith("{@filter ") ? swap(x.slice(9).split("|")[0]) : x.startsWith("{@") ? x : swap(x))).join(""));
}
/** Casts like a class of the book: how many spells, which slots, prepared or known. The list and the ability may be others. */
function casting (db: Db, f: Fields, name: string): {fields: Fields; feature?: Ent} {
	const like = f.casts ? db.get("class", f.casts) : undefined;
	if (!like) return {fields: {}};
	const lists: string[] = list(f.lists).length ? f.lists : [like.name];
	const groups = list<any>(like.classTableGroups).flatMap(g => {
		if (g.rowsSpellProgression) return [g];
		const keep = g.colLabels.flatMap((l: string, i: number) => (/spells\|level|^(?:Cantrips|Spells Known|Prepared Spells|Spell Slots|Slot Level)/i.test(l.replace(/^\{@filter ([^|]+)\|spells.*$/, "$1")) || /\|spells\|/.test(l) ? [i] : []));
		return keep.length ? [{...g, colLabels: keep.map((i: number) => g.colLabels[i]), rows: g.rows.map((r: any[]) => keep.map((i: number) => r[i]))}] : [];
	});
	const fields: Fields = {spellcastingAbility: f.with || like.spellcastingAbility, classTableGroups: clone(groups), _spellLists: lists.map(l => l.toLowerCase())};
	for (const k of ["casterProgression", "cantripProgression", "preparedSpells", "preparedSpellsProgression", "spellsKnownProgression", "spellsKnownProgressionFixed", "spellsKnownProgressionFixedAllowLowerLevel", "spellsKnownProgressionFixedByLevel"]) if (like[k] != null) fields[k] = clone(like[k]);
	const from = db.all("classFeature").find(x => x.className === like.name && x.classSource === like.source && (x.name === "Spellcasting" || x.name === "Pact Magic") && x.source === like.source);
	return {fields, feature: from && {...from, _from: `${name} casts like a ${like.name}.`, entries: inOtherWords(from.entries, like, name, lists, fields.spellcastingAbility)}};
}

/** The features of a class or a subclass, one entry each. */
function features (o: Own, db: Db, kind: "classFeature" | "subclassFeature", shared: Fields, tail: (at: number) => string): {refs: {at: number; uid: string}[]; laid: Laid[]} {
	const refs: {at: number; uid: string}[] = [], laid: Laid[] = [];
	for (const p of list(o.parts)) {
		const at = p.at ?? (kind === "classFeature" ? 1 : 3), uid = `${o.tag}-${p.id}|${tail(at)}`;
		refs.push({at, uid});
		laid.push({kind, ent: {...shared, name: p.name.trim() || "Without a name", source: OWN, level: at, entries: body(p, db), _gains: p.gains, _mine: o.tag, _tag: `${o.tag}-${p.id}`, _uid: uid.toLowerCase()}});
	}
	return {refs, laid};
}

function classOf (o: Own, db: Db, edition: Edition): Laid[] {
	const f = o.f, name = nameOfOwn(o), core = edition === "2024" ? "XPHB" : "PHB", shared = {className: name, classSource: OWN};
	const tail = (at: number) => `${o.tag}|${OWN}|${at}|${OWN}`;
	const own = features(o, db, "classFeature", shared, tail);
	const magic = casting(db, f, name);
	const laid = [...own.laid], refs: {at: number; uid: string; sub?: boolean}[] = [...own.refs];
	if (magic.feature) {
		const uid = `spellcasting|${tail(1)}`;
		laid.push({kind: "classFeature", ent: {...magic.feature, ...shared, source: OWN, entries: [magic.feature._from, ...magic.feature.entries], _uid: uid}});
		refs.push({at: 1, uid});
	}
	const title = f.path?.trim() || "Subclass";
	for (const [i, at] of list<number>(f.subAt).toSorted((a, b) => a - b).entries()) {
		const uid = `${i ? "subclass feature" : "subclass"}|${tail(at)}`;
		laid.push({kind: "classFeature", ent: {...shared, name: i ? "Subclass Feature" : `${name} Subclass`, source: OWN, level: at, entries: [i ? "You gain a feature from your subclass." : `You choose your ${title}.`], _mine: o.tag, _uid: uid}});
		refs.push({at, uid, sub: true});
	}
	// "Ability Score Improvement" is the book's own feature, so its words are read as everywhere else
	const better = db.all("classFeature").find(x => x.name === "Ability Score Improvement" && x.className === "Fighter" && x.source === core);
	for (const at of list<number>(f.betterAt)) if (better) {
		const uid = `ability score improvement|${tail(at)}`;
		laid.push({kind: "classFeature", ent: {...clone(better), ...shared, source: OWN, level: at, _uid: uid}});
		refs.push({at, uid});
	}
	const armor = list<string>(f.armor), skills = list<string>(f.skills), n = f.skillCount ?? 2;
	const ent: Ent = {
		name, source: OWN, edition: edition === "2024" ? "one" : "classic", hd: {number: 1, faces: Number(f.hd ?? 8)}, proficiency: list(f.saves), ...magic.fields,
		primaryAbility: list<string>(f.main).length ? [Object.fromEntries(f.main.map((a: string) => [a, true]))] : [],
		startingProficiencies: {
			armor, armorProficiencies: armor.length ? [Object.fromEntries(armor.map(a => [a, true]))] : undefined, weapons: list<string>(f.weapons).map(w => (["simple", "martial"].includes(w) ? w : `{@item ${w}}`)),
			tools: list<string>(f.tools).map(cap), toolProficiencies: list(f.tools).length ? [Object.fromEntries(f.tools.map((t: string) => [t, true]))] : undefined,
			skills: n ? [skills.length ? {choose: {from: skills, count: Math.min(n, skills.length)}} : {any: n}] : undefined,
		},
		multiclassing: {requirements: list<string>(f.main).length ? Object.fromEntries(f.main.map((a: string) => [a, 13])) : undefined, proficienciesGained: {weapons: list<string>(f.weapons).filter(w => w === "simple"), armorProficiencies: armor.filter(a => a !== "heavy").length ? [Object.fromEntries(armor.filter(a => a !== "heavy").map(a => [a, true]))] : undefined}},
		classTableGroups: magic.fields.classTableGroups ?? [], subclassTitle: title, entries: body(o, db), _gains: o.gains,
		classFeatures: refs.toSorted((a, b) => a.at - b.at).map(r => (r.sub ? {classFeature: r.uid, gainSubclassFeature: true} : r.uid)),
	};
	return [...laid, {kind: "class", ent, also: [`${name}|${OWN}`], line: words(o.text)[0]}];
}

function subclassOf (o: Own, db: Db): Laid[] {
	const f = o.f, cls = db.get("class", f.cls ?? ""), name = nameOfOwn(o);
	if (!cls) return [];
	const shared = {className: cls.name, classSource: cls.source, subclassShortName: name, subclassSource: OWN};
	const own = features(o, db, "subclassFeature", shared, at => `${cls.name}|${cls.source}|${o.tag}|${OWN}|${at}|${OWN}`);
	const like = f.casts ? db.get("subclass", f.casts) : undefined, magic: Fields = {};
	if (like) for (const k of ["casterProgression", "cantripProgression", "preparedSpells", "preparedSpellsProgression", "spellsKnownProgression", "spellcastingAbility", "subclassTableGroups"]) if (like[k] != null) magic[k] = clone(like[k]);
	// "Always prepared from level 3": written the way the data writes a Cleric's domain spells
	const always: Record<string, string[]> = {};
	for (const s of list<{at: number; uid: string}>(f.always)) (always[s.at] ??= []).push(s.uid);
	const lists: string[] = list<string>(f.lists).length ? f.lists : ["Wizard"];
	const spells = [{...(Object.keys(always).length ? {prepared: always} : {}), ...(like ? {expanded: {"3": lists.map(l => ({all: `level=0;1;2;3;4|class=${l}`}))}} : {})}].filter(g => Object.keys(g).length);
	const start = Math.min(...list(o.parts).map(p => p.at ?? 3), ...list<any>(cls.classFeatures).filter(r => r.gainSubclassFeature).map(r => Number(String(r.classFeature).split("|")[3])));
	// Magic of its own needs the feature that explains it
	if (like) {
		const from = db.all("subclassFeature").find(x => x.name === "Spellcasting" && x.subclassShortName === like.shortName && x.className === like.className && x.source === like.source);
		const uid = `spellcasting|${cls.name}|${cls.source}|${o.tag}|${OWN}|${start}|${OWN}`.toLowerCase();
		if (from) { own.laid.push({kind: "subclassFeature", ent: {...clone(from), ...shared, source: OWN, level: start, _uid: uid}}); own.refs.push({at: start, uid}); }
	}
	const ent: Ent = {name, shortName: name, source: OWN, className: cls.name, classSource: cls.source, _cls: cls._uid, ...magic, ...(spells.length ? {additionalSpells: spells} : {}), entries: [...body(o, db), ...printedFields(o, f, db, "2024")], subclassFeatures: own.refs.toSorted((a, b) => a.at - b.at).map(r => r.uid)};
	return [...own.laid, {kind: "subclass", ent, line: words(o.text)[0]}];
}

const RANGE = (f: Fields): any => (f.range === "Self" ? {type: "point", distance: {type: "self"}} : f.range === "Touch" ? {type: "point", distance: {type: "touch"}} : f.range === "Sight" ? {type: "point", distance: {type: "sight"}} : f.range === "Special" ? {type: "special"} : {type: "point", distance: {type: "feet", amount: Number(f.feet ?? 60)}});
const TIME: Record<string, [number, string]> = {"Action": [1, "action"], "Bonus Action": [1, "bonus"], "Reaction": [1, "reaction"], "1 minute": [1, "minute"], "10 minutes": [10, "minute"], "1 hour": [1, "hour"], "8 hours": [8, "hour"], "24 hours": [24, "hour"]};
const LASTS: Record<string, any> = {
	"Instantaneous": {type: "instant"}, "Until dispelled": {type: "permanent", ends: ["dispel"]}, "Special": {type: "special"},
	...Object.fromEntries([[1, "round"], [1, "minute"], [10, "minute"], [1, "hour"], [8, "hour"], [24, "hour"], [7, "day"], [30, "day"]].map(([n, u]) => [`${n} ${u}${n === 1 ? "" : "s"}`, {type: "timed", duration: {type: u, amount: n}}])),
};
export const SPELL_TIMES = Object.keys(TIME), SPELL_LASTS = Object.keys(LASTS), SPELL_RANGES = ["In feet", "Self", "Touch", "Sight", "Special"];

/** Part of a form: the answers it uses, and what they make of the entry. Started from an entry of the book, only the parts with an answer replace the book's. */
type Part = [answers: string[], make: (f: Fields, ctx: {o: Own; db: Db; edition: Edition; base?: Ent}) => Fields];
const yes = (l: string[] | undefined): any[] => (l?.length ? [Object.fromEntries(l.map(s => [s, true]))] : []);
const level = (f: Fields): any => (f.level > 1 ? [{level: f.level}] : undefined);
const isWeapon = (f: Fields): boolean => ["M", "R", "ST"].includes(f.what), isArmor = (f: Fields): boolean => ["LA", "MA", "HA"].includes(f.what);
const act = (p: OwnPart, db: Db): any => ({name: p.name.trim() || "Without a name", entries: [...(p.hit != null || p.dice ? [`{@atkr m} ${p.hit != null ? `{@hit ${p.hit}}` : ""}, reach 5 ft. {@h}{@damage ${p.dice || "1d4"}} ${p.damage ?? "Bludgeoning"} damage.`] : []), ...body(p, db)]});

const MAKE: Record<Exclude<OwnKind, "class" | "subclass">, Part[]> = {
	species: [
		[["size"], f => ({size: f.size === "SM" ? ["S", "M"] : [f.size ?? "M"], sizeEntry: undefined})], [["speed"], f => ({speed: f.speed ?? 30})], [["type"], f => ({creatureTypes: [f.type ?? "humanoid"]})],
		// A lineage of a species of the book stands beside the book's own ones
		[["of"], (f, {db}) => { const kin = f.of ? db.get("species", f.of) : undefined; return kin ? {_versionBase: {name: kin.name, source: kin.source}} : {}; }],
	],
	background: [
		[["raise"], (f, {edition}) => { const l = list<string>(f.raise); return edition !== "2024" || !l.length ? {} : {ability: l.length === 1 ? [{[l[0]]: 2}] : [{choose: {weighted: {from: l, weights: [2, 1]}}}, ...(l.length > 2 ? [{choose: {weighted: {from: l, weights: [1, 1, 1]}}}] : [])]}; }],
		[["skills"], f => ({skillProficiencies: yes(f.skills)})], [["tools"], f => ({toolProficiencies: yes(f.tools)})], [["languages"], f => ({languageProficiencies: f.languages ? [{anyStandard: f.languages}] : []})], [["feat"], f => (f.feat ? {feats: [{[f.feat]: true}]} : {feats: undefined})],
	],
	feat: [[["category"], f => ({category: f.category ?? "G"})], [["level"], f => ({prerequisite: level(f)})], [["repeatable"], f => (f.repeatable ? {repeatable: true} : {repeatable: undefined})]],
	optionalfeature: [[["types"], f => ({featureType: f.types ?? []})], [["level"], f => ({prerequisite: level(f)})]],
	reward: [[["type"], f => ({type: f.type ?? "Blessing"})]],
	choice: [[[], () => ({optionType: ["OWN"]})]],
	// Each part of the form is a step, reached with the score it names
	group: [[["sort", "word", "start"], (f, {o, db}) => { const steps = list(o.parts).map(p => { const at = f.counts === false ? 0 : p.at ?? 0, name = p.name.trim() || "Without a name"; return {at, name, title: at ? `${f.word || "Renown"} ${at}+: ${name}` : name, entries: body(p, db), _gains: p.gains}; }).sort((a, b) => a.at - b.at); return {sort: f.sort ?? "faction", ...(f.counts === false ? {} : {score: {word: f.word || "Renown", min: -10, max: 100, start: f.start ?? 0}}), ranks: steps.map((r, i) => (steps.findIndex(x => x.title === r.title) < i ? {...r, title: `${r.title} (${i + 1})`} : r)), _steps: true}; }]],
	// What it can be ordered to do stands in its own text
	facility: [[["type", "level", "space", "people", "order"], f => ({facilityType: f.type ?? "special", ...(f.type === "basic" ? {} : {level: f.level ?? 5, orders: f.order ? [f.order.toLowerCase()] : [], _order: f.order}), space: [f.space ?? "roomy"], hirelings: [{exact: f.people ?? 1}]})]],
	language: [[["speakers"], f => (f.speakers ? {typicalSpeakers: [f.speakers]} : {})], [["script"], f => (f.script ? {script: f.script} : {})], [[], () => ({type: "standard"})]],
	skill: [[["ability"], f => ({ability: f.ability ?? "int"})]],
	deity: [[["pantheon", "title", "domains", "symbol", "alignment"], f => ({pantheon: f.pantheon || "Your world", ...(f.title ? {title: f.title} : {}), ...(f.domains ? {domains: String(f.domains).split(",").map(x => x.trim()).filter(Boolean)} : {}), ...(f.symbol ? {symbol: f.symbol} : {}), ...(f.alignment ? {alignment: f.alignment.split("")} : {})})]],
	spell: [
		[["level"], f => ({level: f.level ?? 1})], [["school"], f => ({school: f.school ?? "V"})], [["time"], f => { const [number, unit] = TIME[f.time ?? "Action"]; return {time: [{number, unit}]}; }], [["range", "feet"], f => ({range: RANGE(f)})],
		[["lasts", "focus"], f => { const d = LASTS[f.lasts ?? "Instantaneous"]; return {duration: [{...d, ...(f.focus && d.type === "timed" ? {concentration: true} : {})}]}; }],
		[["v", "s", "m"], f => ({components: {...(f.v !== false ? {v: true} : {}), ...(f.s !== false ? {s: true} : {}), ...(f.m ? {m: f.m} : {})}})], [["ritual"], f => ({meta: f.ritual ? {ritual: true} : undefined})],
		[["damage"], f => ({damageInflict: f.damage ? [f.damage] : undefined})], [["save"], f => ({savingThrow: f.save ? [ABILITY_NAME[f.save as Ability].toLowerCase()] : undefined})], [["attack"], f => ({spellAttack: f.attack ? [f.attack] : undefined})],
		[["higher"], (f, {edition}) => ({entriesHigherLevel: words(f.higher).length ? [{type: "entries", name: edition === "2024" ? (f.level === 0 ? "Cantrip Upgrade" : "Using a Higher-Level Spell Slot") : "At Higher Levels", entries: words(f.higher)}] : undefined})],
		[["lists"], f => ({_lists: {class: {[OWN]: Object.fromEntries(list<string>(f.lists).map(l => [l, true]))}}})],
	],
	item: [
		[["what"], (f, {edition}) => { const src = edition === "2024" ? "XPHB" : "PHB", what = f.what ?? "G"; return what === "W" ? {wondrous: true} : what === "ST" ? {type: `M|${src}`, staff: true} : {type: ["RG", "RD", "WD"].includes(what) ? `${what}|${edition === "2024" ? "XDMG" : "DMG"}` : `${what}|${src}`}; }],
		// A plain weapon is a kind of weapon of its own, so it can be mastered
		[["martial", "dice", "damage", "props", "two", "mastery"], (f, {edition, base}) => (isWeapon(f) ? {weapon: true, ...(base ? {} : {_isBase: !f.rarity || f.rarity === "none"}), weaponCategory: f.martial ? "martial" : "simple", dmg1: f.dice || "1d6", dmgType: f.damage ?? "B", property: list<string>(f.props).map(p => `${p}|${edition === "2024" ? "XPHB" : "PHB"}`), dmg2: list(f.props).includes("V") ? f.two || f.dice || "1d8" : undefined, mastery: f.mastery ? [f.mastery] : undefined} : {})],
		[["range", "props"], f => (f.what === "R" || isWeapon(f) && list(f.props).includes("T") ? {range: f.range || "20/60"} : {})],
		[["ac", "strength", "stealth"], f => (isArmor(f) ? {armor: true, ac: f.ac ?? {LA: 12, MA: 14, HA: 16}[f.what as "LA"], strength: f.strength ? String(f.strength) : undefined, stealth: f.stealth || undefined} : f.what === "S" ? {ac: f.ac ?? 2} : {})],
		[["plus"], f => (isArmor(f) || f.what === "S" ? {bonusAc: f.plus ? signed(f.plus) : undefined} : isWeapon(f) ? {bonusWeapon: f.plus ? signed(f.plus) : undefined} : {})],
		[["rarity"], f => ({rarity: f.rarity ?? "none"})], [["weight"], f => ({weight: f.weight})], [["price"], f => ({value: f.price == null ? undefined : Math.round(f.price * 100)})], [["attune"], f => ({reqAttune: f.attune || undefined})], [["charges"], f => (f.charges ? {charges: f.charges, recharge: "dawn"} : {charges: undefined})],
	],
	creature: [
		[["size"], f => ({size: [f.size ?? "M"]})], [["type"], f => ({type: f.type ?? "beast"})], [["ac"], f => ({ac: [f.ac ?? 12]})], [["hp"], f => ({hp: {average: f.hp ?? 10, formula: `${Math.max(1, Math.round((f.hp ?? 10) / 5))}d8`}})], [["cr"], f => ({cr: f.cr ?? "1/4"})],
		[["speed", "fly", "swim", "climb", "burrow"], f => ({speed: {walk: f.speed ?? 30, ...Object.fromEntries(["fly", "swim", "climb", "burrow"].filter(k => f[k]).map(k => [k, f[k]]))}})],
		...ABILITIES.map((a): Part => [[a], f => ({[a]: f[a] ?? 10})]), [["wis"], f => ({passive: 10 + Math.floor(((f.wis ?? 10) - 10) / 2)})],
		[["dark"], f => ({senses: f.dark ? [`darkvision ${f.dark} ft.`] : undefined})], [["languages"], f => ({languages: f.languages ? [f.languages] : undefined})],
		[[], (_f, {o, db, base}) => Object.fromEntries(["trait", "action", "bonus", "reaction"].flatMap(what => { const l = list(o.parts).filter(p => (p.what ?? "trait") === what).map(p => act(p, db)); return l.length ? [[what, [...list(base?.[what]), ...l]]] : []; }))],
	],
};
const TIMES = new Map(Object.entries(TIME).map(([k, [n, u]]) => [`${n} ${u}`, k])), SAVE_OF = new Map(ABILITIES.map(a => [ABILITY_NAME[a].toLowerCase(), a]));
const first = (l: any): string[] => Object.entries<any>(l?.[0] ?? {}).flatMap(([k, v]) => (v === true ? [k] : []));
const walk = (s: any): number => (typeof s === "number" ? s : typeof s?.walk === "number" ? s.walk : s?.walk?.number ?? 30);
/** What an entry of the book would answer on the same form. What the form can't say is left out, and stays as the book has it. */
export function answersOf (kind: OwnKind, e: Ent): Fields {
	const level = (): number => { const l = e.prerequisite?.[0]?.level; return typeof l === "number" ? l : l?.level ?? 1; };
	switch (kind) {
		case "species": return {size: e.size?.join(""), speed: walk(e.speed), type: typeof e.creatureTypes?.[0] === "string" ? e.creatureTypes[0] : "humanoid"};
		case "background": return {raise: e.ability?.[0]?.choose?.weighted?.from, skills: first(e.skillProficiencies), tools: first(e.toolProficiencies), languages: e.languageProficiencies?.[0]?.anyStandard ?? 0, feat: first(e.feats)[0]};
		case "feat": return {category: e.category, level: level(), repeatable: !!e.repeatable};
		case "optionalfeature": return {types: e.featureType, level: level()};
		case "reward": return {type: e.type};
		case "facility": return {type: e.facilityType, level: e.level, space: e.space?.[0], people: e.hirelings?.[0]?.exact, order: e.orders?.[0] && cap(e.orders[0])};
		case "language": return {speakers: e.typicalSpeakers?.join(", "), script: e.script};
		case "spell": {
			const t = e.time?.[0], r = e.range, d = e.duration?.[0], c = e.components ?? {}, last = d?.type === "timed" ? `${d.duration.amount} ${d.duration.type}${d.duration.amount === 1 ? "" : "s"}` : d?.type === "instant" ? "Instantaneous" : d?.type === "permanent" ? "Until dispelled" : "Special";
			const range = r?.type === "special" ? "Special" : r?.type !== "point" ? undefined : {self: "Self", touch: "Touch", sight: "Sight", feet: "In feet"}[r.distance.type as "self"];
			return {level: e.level, school: e.school, time: TIMES.get(`${t?.number} ${t?.unit}`), range, feet: range === "In feet" ? r.distance.amount : undefined, lasts: last in LASTS ? last : undefined, focus: !!d?.concentration, v: !!c.v, s: !!c.s, m: typeof c.m === "object" ? c.m.text : c.m, ritual: !!e.meta?.ritual, damage: e.damageInflict?.[0], save: SAVE_OF.get(e.savingThrow?.[0]), attack: e.spellAttack?.[0]};
		}
		case "item": return {
			what: e.staff ? "ST" : e.wondrous ? "W" : e.type?.split("|")[0], martial: e.weaponCategory === "martial", dice: e.dmg1, damage: e.dmgType, two: e.dmg2, props: e.property?.map((p: any) => String(p.uid ?? p).split("|")[0]), range: e.range, mastery: e.mastery?.[0] && String(e.mastery[0].uid ?? e.mastery[0]).toLowerCase(),
			ac: e.ac, strength: Number(e.strength ?? 0), stealth: !!e.stealth, plus: Number(e.bonusWeapon ?? e.bonusAc ?? 0), rarity: e.rarity, weight: e.weight, price: e.value == null ? undefined : e.value / 100, attune: !!e.reqAttune, charges: typeof e.charges === "number" ? e.charges : 0,
		};
		case "creature": return {
			size: e.size?.[0], type: typeof e.type === "string" ? e.type : e.type?.type, ac: typeof e.ac?.[0] === "number" ? e.ac[0] : e.ac?.[0]?.ac, hp: e.hp?.average, speed: walk(e.speed), ...Object.fromEntries(["fly", "swim", "climb", "burrow"].map(k => [k, typeof e.speed?.[k] === "number" ? e.speed[k] : e.speed?.[k]?.number ?? 0])),
			...Object.fromEntries(ABILITIES.map(a => [a, e[a]])), cr: typeof e.cr === "string" ? e.cr : e.cr?.cr, dark: Number(/darkvision (\d+)/i.exec(String(e.senses))?.[1] ?? 0), languages: e.languages?.join(", "),
		};
		default: return {};
	}
}
/** Turns one form into the entries the engine works with. */
export function entriesOf (o: Own, db: Db, edition: Edition): Laid[] {
	const stamp = (l: Laid): Laid => { const e = l.ent; if (!e._uid) { e._mine = o.tag; e._uid = l.kind === "subclass" ? `${o.tag}|${e.className}|${e.classSource}|${OWN}`.toLowerCase() : `${o.tag}|${OWN}`; } e._kind = l.kind; return l; };
	if (o.kind === "class") return classOf(o, db, edition).map(stamp);
	if (o.kind === "subclass") return subclassOf(o, db).map(stamp);
	const kind = entryKind(o.kind), base = o.like ? db.get(kind, o.like) : undefined;
	const {_uid, _kind, _versions, _versionBase, reprintedAs, page, srd, srd52, basicRules, basicRules2024, ...rest} = base ? clone(base) : {} as Ent;
	const f = base ? {...answersOf(o.kind, base), ...o.f} : o.f, made: Fields = {};
	for (const [answers, make] of MAKE[o.kind]) if (!base || !answers.length || answers.some(a => o.f[a] != null)) Object.assign(made, make(f, {o, db, edition, base}));
	const own = [...(base ? [] : printedFields(o, f, db, edition)), ...body(o, db), ...(o.kind === "creature" ? [] : o.kind === "group" ? made.ranks.map((r: any) => ({type: "entries", name: r.title, entries: r.entries})) : list(o.parts).map(p => named(o.kind === "background" ? {...p, name: `Feature: ${p.name}`} : p, db)))];
	const ent: Ent = {...rest, ...(o.kind === "creature" && !base ? {alignment: ["U"]} : {}), ...made, name: nameOfOwn(o), source: OWN, edition: undefined, entries: [...own, ...list(base?.entries)], _gains: o.gains, ...(base ? {_like: base._uid} : {})};
	const also = o.kind === "skill" ? [`${ent.name}|phb`, `${ent.name}|xphb`] : o.kind === "item" || o.kind === "language" ? [`${ent.name}|phb`, `${ent.name}|xphb`] : [];
	return [stamp({kind, ent, also, line: words(o.text)[0]})];
}

/** What is on the table right now, so that nothing is laid out twice. */
const seen = new Map<string, Laid[]>();
let skills: string[] = [];
/** Puts what a hero has of their own among the entries of the books, in place of the last hero's. */
export function wear (db: Db, c: Pick<Character, "own" | "edition"> | null | undefined): void {
	const own = c?.own?.length ? c.own : undefined, key = own ? `${c!.edition}${JSON.stringify(own)}` : "";
	if (db.worn === key) return;
	for (const s of skills) delete SKILLS[s];
	skills = [];
	db.lay("", []);
	if (!own) return;
	let laid = seen.get(key);
	if (!laid) {
		laid = [];
		// A subclass may belong to a class made here as well, so classes come first
		for (const o of own.toSorted((a, b) => Number(b.kind === "class") - Number(a.kind === "class"))) { laid.push(...entriesOf(o, db, c!.edition)); db.lay("…", laid); }
		if (seen.size > 40) seen.clear();
		seen.set(key, laid);
	}
	db.lay(key, laid);
	for (const o of own) if (o.kind === "skill" && o.name.trim() && !(o.name.trim().toLowerCase() in SKILLS)) { const s = o.name.trim().toLowerCase(); SKILLS[s] = (o.f.ability ?? "int") as Ability; skills.push(s); }
}
/** Runs something with this hero's own things on the table, and puts back what lay there before. */
let now: Pick<Character, "own" | "edition"> | null = null;
export function lay (db: Db, c: Pick<Character, "own" | "edition"> | null): void { now = c; wear(db, c); }
export function wearing<T> (db: Db, c: Pick<Character, "own" | "edition">, run: () => T): T {
	wear(db, c);
	try { return run(); } finally { wear(db, now); }
}

/** Languages, skills and tools are chosen by name, so a new name is written into every choice that holds the old one. */
export function renameOwn (c: Character, db: Db, o: Own, name: string): void {
	const was = nameOfOwn(o), low = was.toLowerCase();
	o.name = name;
	const now = nameOfOwn(o), swap = (from: string, to: string) => {
		for (const [k, l] of Object.entries(c.picks)) if (l.includes(from)) c.picks[k] = l.map(x => (x === from ? to : x));
		for (const x of c.own ?? []) for (const g of [...list(x.gains), ...list(x.parts).flatMap(p => list(p.gains))]) if (g.of === from) g.of = to;
	};
	// Never the book's own, should the name be the same for a moment while it is typed
	if (o.kind === "skill" && db.get("skill", `${low}|phb`)?._mine === o.tag) for (const p of ["", "skill:"]) swap(p + low, p + now.toLowerCase());
	if (o.kind === "language" && db.get("language", `${low}|phb`)?._mine === o.tag) swap(was, now);
	if (o.kind === "item" && db.get("item", `${low}|phb`)?._mine === o.tag) for (const p of ["", "tool:"]) swap(p + low, p + now.toLowerCase());
	if (o.kind === "skill") c.extras = c.extras?.map(k => (/^(skill|expert):/.test(k) && k.endsWith(`:${low}`) ? k.replace(`:${low}`, `:${now.toLowerCase()}`) : k));
}
/** Takes something homemade away, and everything the hero had of it. */
export function dropOwn (c: Character, tag: string): void {
	const o = c.own?.find(x => x.tag === tag), its = (id: string) => id.startsWith(`${tag}|`) || id === `own:${tag}`, low = o ? nameOfOwn(o).toLowerCase() : "";
	c.own = c.own?.filter(x => x.tag !== tag);
	if (!c.own?.length) delete c.own;
	for (const [k, l] of Object.entries(c.picks)) { const keep = l.filter(id => !its(id)); if (k.startsWith(`${tag}|`) || !keep.length && l.length) delete c.picks[k]; else if (keep.length < l.length) c.picks[k] = keep; }
	if (c.extras) c.extras = c.extras.filter(k => !its(k.slice(k.indexOf(":") + 1)) && !(o?.kind === "skill" && k.endsWith(`:${low}`)));
	if (c.species && its(c.species)) delete c.species;
	if (c.background && its(c.background)) delete c.background;
	if (c.details.faith && its(c.details.faith)) delete c.details.faith;
	c.levels = c.levels.filter(l => !its(l.cls));
	if (c.groups) { c.groups = c.groups.filter(g => !its(g.uid)); if (!c.groups.length) delete c.groups; }
	c.gear = c.gear.filter(g => !its(g.uid));
	c.attuned = c.attuned?.filter(u => !its(u.split("#")[0]));
}

/** A tag nothing else of this hero uses. It stays when the name changes. */
export function freshTag (own: Own[] | undefined): string { let n = 1; while (own?.some(o => o.tag === `my${n}`)) n++; return `my${n}`; }
/** Copies something, with everything it refers to, from one hero to another. Returns the new list and the tag it got. */
export function bringOver (from: Own[], tag: string, to: Own[]): {own: Own[]; tag: string} {
	const need = new Set<string>(), collect = (t: string): void => { const o = from.find(x => x.tag === t); if (!o || need.has(t)) return; need.add(t); for (const m of JSON.stringify({...o, tag: ""}).matchAll(/\b(my\d+)\b/g)) collect(m[1]); };
	collect(tag);
	const own = [...to], tags = new Map<string, string>();
	for (const t of need) { const n = freshTag([...own, ...[...tags.values()].map(x => ({tag: x}) as Own)]); tags.set(t, n); }
	for (const [t, n] of tags) { const o = from.find(x => x.tag === t)!; own.push({...JSON.parse(JSON.stringify(o).replace(/\bmy\d+\b/g, m => tags.get(m) ?? m)), tag: n}); }
	return {own, tag: tags.get(tag)!};
}
