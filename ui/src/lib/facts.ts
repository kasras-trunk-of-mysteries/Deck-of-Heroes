// The short facts printed above an entry's text: casting time, price, prerequisites and so on. All read from the data.
import {ABILITY_NAME, bookOf, cap, coins, creatureLine, DAMAGE, isArmor, isMagic, isShield, isWeapon, plain, signed, SIZE, type Ability, type Character, type Db, type Ent, type Feature, type GrantedSpell, type Sheet} from "../../../engine/index.ts";

export type Fact = [label: string, value: string];
export const SCHOOL: Record<string, string> = {A: "Abjuration", C: "Conjuration", D: "Divination", E: "Enchantment", V: "Evocation", I: "Illusion", N: "Necromancy", T: "Transmutation"};
const list = (x: string[], or = "or"): string => (x.length < 3 ? x.join(` ${or} `) : `${x.slice(0, -1).join(", ")}, ${or} ${x.at(-1)}`);
const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? "" : "s"}`;

export const spellLine = (s: Ent): string => (s.level ? `Level ${s.level} ${SCHOOL[s.school]}` : `${SCHOOL[s.school]} Cantrip`);
export function spellTime (s: Ent): string {
	const t = s.time.map((x: any) => {
		const unit = x.unit === "bonus" ? "Bonus Action" : cap(x.unit);
		const text = ["action", "bonus", "reaction"].includes(x.unit) ? (x.number > 1 ? `${x.number} ${unit}s` : unit) : plural(x.number, x.unit);
		return x.condition ? `${text}, ${plain(x.condition)}` : text;
	}).join(" or ");
	return s.meta?.ritual ? `${t} or Ritual` : t;
}
export function spellRange (s: Ent): string {
	const r = s.range, d = r.distance;
	if (r.type === "special") return "Special";
	const far = !d ? "" : d.type === "self" ? "Self" : d.type === "touch" ? "Touch" : d.type === "sight" ? "Sight" : d.type === "unlimited" ? "Unlimited" : `${d.amount} ${d.amount === 1 ? d.type.replace(/s$/, "").replace("feet", "foot") : d.type}`;
	return r.type === "point" ? far : `Self (${d.amount}-${d.type.replace("feet", "foot").replace("miles", "mile")} ${r.type})`;
}
export function spellParts (s: Ent): string {
	const c = s.components || {};
	const m = typeof c.m === "object" ? c.m.text : c.m;
	return [c.v && "V", c.s && "S", m && `M (${plain(m)})`].filter(Boolean).join(", ");
}
export function spellDuration (s: Ent): string {
	return s.duration.map((d: any) => {
		if (d.type === "instant") return "Instantaneous";
		if (d.type === "special") return "Special";
		if (d.type === "permanent") return d.ends ? `Until ${d.ends.map((e: string) => (e === "trigger" ? "triggered" : `${e}led`)).join(" or ")}` : "Permanent";
		const t = plural(d.duration.amount, d.duration.type);
		return d.concentration ? `Concentration, up to ${t}` : d.duration.upTo ? `Up to ${t}` : t;
	}).join(" or ");
}

const FEAT_KIND: Record<string, string> = {D: "Dragonmark Feat", DG: "Dark Gift", O: "Origin Feat", G: "General Feat", FS: "Fighting Style Feat", "FS:P": "Fighting Style Feat", "FS:R": "Fighting Style Feat", EB: "Epic Boon Feat"};
export function prerequisite (e: Ent): string {
	return (e.prerequisite || []).map((p: any) => Object.entries<any>(p).map(([k, v]) => {
		if (k === "level") return `Level ${typeof v === "number" ? v : v.level}+${v.class?.visibleStats ? ` ${v.class.name}` : ""}`;
		if (k === "spell") return v.map((s: any) => cap(plain(typeof s === "string" ? s.split(/[|#]/)[0] : s.entrySummary ?? s.entry))).join(", ");
		if (k === "optionalfeature") return v.map((f: string) => plain(`{@optfeature ${f}}`).replace(/(^|[\s-])[a-z]/g, m => m.toUpperCase()).replace(/ (Of|The|And) /g, m => m.toLowerCase())).join(", ");
		if (k === "ability") return list(v.map((alt: any) => Object.entries(alt).map(([a, n]) => `${ABILITY_NAME[a as Ability]} ${n}+`).join(" and ")));
		if (k === "spellcasting2020") return "Spellcasting or Pact Magic Feature";
		if (k === "feature") return v.map((f: string) => `${f} Feature`).join(", ");
		if (k === "proficiency") return v.flatMap((a: any) => Object.entries<string>(a).map(([sort, w]) => (sort === "skill" || sort === "tool" ? `${[w].flat().map(cap).join(", ")} Proficiency` : sort === "armor" ? `${w === "shield" ? "Shield" : `${cap(w)} Armor`} Training` : `${cap(w)} Weapon Proficiency`))).join(", ");
		if (k === "membership") return `Member of ${v.join(" or ")}`;
		if (k === "expertise") return "Expertise in a Skill";
		if (k === "spellcastingFocus") return v === true ? "Use of a Spellcasting Focus" : `${list(v.map((f: string) => ({arcane: "Arcane Focus", holy: "Holy Symbol", druid: "Druidic Focus", tool: "tool", artisansTool: "Artisan's Tools"})[f] ?? f))} as a Spellcasting Focus`;
		if (k === "otherSummary") return plain(v.entrySummary ?? v.entry);
		if (k === "race") return list(v.map((r: any) => cap(plain(r.displayEntry ?? [r.subrace, r.name].filter(Boolean).join(" ")))));
		if (k === "background" || k === "feat") return list(v.map((x: any) => cap(plain(typeof x === "string" ? x.split("|")[2] ?? x.split("|")[0] : x.displayEntry ?? x.name))));
		if (k === "campaign") return `${v.join(" or ")} campaign`;
		if (k === "pact") return `Pact of the ${v}`;
		if (k === "item") return `needs ${v.join(", ").toLowerCase()}`;
		if (k.startsWith("spellcasting")) return "Spellcasting";
		if (k === "exclusiveFeatCategory") return "No other feat of its kind";
		if (k === "other" || k === "note") return plain(String(v));
		return "";
	}).filter(Boolean).join(", ")).join(" or ");
}
/** The book prints a feat's score increase as its first benefit. The data keeps it as numbers, so it is written out here. */
function increase (e: Ent): string {
	const a = e.ability?.[0];
	if (!a || e.ability.length > 1) return "";
	const max = a.max ?? 20;
	const from: string[] = a.choose ? a.choose.from : Object.keys(a).filter(k => k in ABILITY_NAME);
	const names = from.length === 6 ? "one ability score of your choice" : list(from.map(x => ABILITY_NAME[x as Ability]));
	return `${from.length === 6 ? cap(names[0]) + names.slice(1) : names} by 1, to a maximum of ${max}`;
}

export function itemLine (db: Db, i: Ent): string {
	const t = i.type ? db.get("itemType", i.type.includes("|") ? i.type : `${i.type}|phb`)?.name ?? "" : "";
	if (isWeapon(i) && i.weaponCategory) return `${cap(i.weaponCategory)} ${/^R(\||$)/.test(String(i.type)) ? "Ranged" : "Melee"} Weapon`;
	return t || (i.wondrous ? "Wondrous Item" : "Adventuring Gear");
}
/** One cell of a class's level table. */
export const tableCell = (v: any): string => (v && typeof v === "object" ? (v.type === "bonus" ? `+${v.value}` : v.type === "dice" ? v.toRoll.map((d: any) => `${d.number}d${d.faces}`).join(" + ") : String(v.value ?? "")) : String(v || "–"));
/** A mastery is written as "Vex|XPHB", or with a note beside it. */
export const masteryUid = (m: any): string => String(m.uid ?? m);

/** What a changed item adds, which no text of the book mentions. */
function madeFacts (e: Ent): Fact[] {
	const m = bookOf(e), plus = (n = 0) => (n ? signed(n) : ""), out: Fact[] = [];
	if (isWeapon(e)) out.push(["To hit", plus(m.hit)], ["Added damage", plus(m.damage)], ["Critical Hit", m.crit! < 20 ? `${m.crit} to 20` : ""]);
	const g = m.gives!;
	out.push([isArmor(e) || isShield(e) ? "Bonus to Armor Class" : "Armor Class", plus(g.ac)], ["Saving throws", plus(g.saves)], ["Ability checks", plus(g.checks)], ["Spell attack", plus(g.spellAttack)], ["Spell save DC", plus(g.spellDc)], ["Speed", e._made.gives?.speed ? `${signed(e._made.gives.speed)} feet` : ""], ["Attunement", e.reqAttune ? "Needed" : ""]);
	return out;
}

export function properties (db: Db, i: Ent): string {
	return (i.property || []).map((p: any) => {
		const uid = String(p.uid ?? p);
		const e = db.get("itemProperty", uid.includes("|") ? uid : `${uid}|phb`);
		const name = plain(e?.entries?.[0]?.name ?? e?.name ?? uid);
		if (/^(T|A)\|?/.test(uid) && i.range) return `${name} (Range ${i.range}${i.ammoType ? `; ${cap(i.ammoType.split("|")[0])}` : ""})`;
		if (/^V(\||$)/.test(uid)) return `${name} (${i.dmg2})`;
		return p.note ? `${name} (${p.note})` : name;
	}).join(", ");
}

/** The god a hero follows, by name. */
export const faithOf = (db: Db, c: Character): string => (c.details.faith ? db.get("deity", c.details.faith)?.name ?? "" : "");

export function facts (db: Db, e: Ent): Fact[] {
	const out: Fact[] = [];
	const add = (label: string, value: string | number | undefined | null | false) => { if (value) out.push([label, String(value)]); };
	switch (e._kind) {
		case "spell":
			add("", spellLine(e));
			add("Casting time", spellTime(e)); add("Range", spellRange(e)); add("Components", spellParts(e)); add("Duration", spellDuration(e));
			add("Classes", [...new Set([e._lists?.class, e._lists?.classVariant].flatMap(l => Object.values<any>(l ?? {}).flatMap(x => Object.keys(x))))].sort().join(", "));
			break;
		case "feat": add("", FEAT_KIND[e.category] ?? "Feat"); add("Prerequisite", prerequisite(e)); add("Raises", increase(e)); break;
		case "item": {
			add("", itemLine(db, e));
			if (e.dmg1) add("Damage", `${e.dmg1} ${DAMAGE[e.dmgType] ?? ""}${e._more ? ` + ${e._more.dice} ${DAMAGE[e._more.type] ?? ""}` : ""}`);
			if (isMagic(e)) add("Rarity", `${cap(e.rarity)}${e.tier ? `, ${e.tier}` : ""}`);
			if (e.reqAttune && !e._made) add("Attunement", e.reqAttune === true ? "Needed" : e.reqAttune === "optional" ? "Optional" : `Needed, ${plain(String(e.reqAttune))}`);
			// Magic items explain their bonus in the text. For an item the DM changed nobody else says it
			if (e._made) for (const [k, v] of madeFacts(e)) add(k, v);
			if (e.ac) add("Armor Class", /^S/.test(e.type) ? `+${e.ac}` : /^LA/.test(e.type) ? `${e.ac} + Dexterity modifier` : /^MA/.test(e.type) ? `${e.ac} + Dexterity modifier (max 2)` : e.ac);
			add("Strength", e.strength && `${e.strength} or your Speed drops by 10 feet`);
			add("Stealth", e.stealth && "Disadvantage");
			add("Properties", properties(db, e));
			add("Mastery", (e.mastery || []).map((m: any) => `${masteryUid(m).split("|")[0]}${m.note ? ` (${plain(m.note)})` : ""}`).join(", "));
			add("Armor Class", e.vehAc); add("Hit Points", e.vehHp); add("Damage Threshold", e.vehDmgThresh);
			add("Speed", e.vehSpeed ? `${e.vehSpeed} mph` : e.speed && `${e.speed} feet`);
			add("Carries", e.carryingCapacity && `${e.carryingCapacity} lb.`);
			add("Crew", e.crew); add("Passengers", e.capPassenger); add("Cargo", e.capCargo && plural(e.capCargo, "ton"));
			add("Kinds", e.items?.map((i: string) => db.get("item", i)?.name ?? i.split("|")[0]).join(", "));
			add("Used by", Array.isArray(e.focus) ? list(e.focus, "and") : e.focus && "any spellcaster");
			add("Price", e.value != null && coins(e.value)); add("Weight", e.weight && `${e.weight} lb.${e.weightNote ? ` ${e.weightNote}` : ""}`);
			break;
		}
		case "species":
			add("Creature type", [e.creatureTypes ?? ["humanoid"]].flat().map((t: any) => (typeof t === "string" ? cap(t) : "")).join(", "));
			add("Size", e.sizeEntry ? plain(e.sizeEntry.entries.join(" ")) : list(e.size.map((s: string) => SIZE[s])));
			add("Speed", `${typeof e.speed === "number" ? e.speed : e.speed.walk} feet`);
			break;
		case "language": add("", e.type === "rare" ? "Rare language" : "Standard language"); add("Origin", e.origin && plain(e.origin)); add("Speakers", e.typicalSpeakers?.map(plain).join(", ")); add("Dialects", e.dialects?.join(", ")); add("Script", e.script); break;
		case "creature": add("", `${creatureLine(e).split(", CR")[0]}${e._mine ? "" : `. ${db.bookName(e.source)}`}`); break;
		case "curse": add("", db.bookName(e.source)); add("Stat block", db.get("creature", e.creature)?.name); break;
		case "reward": add("", e.type === "Other" ? "Gift" : e.type); add("Rarity", e.rarity && cap(e.rarity)); break;
		case "charoption": add("", [e.optionType].flat().map((t: string) => GIFT_KIND[t] ?? "").filter(Boolean).join(", ")); add("Prerequisite", prerequisite(e)); break;
		case "deity": add("", [e.title && cap(plain(e.title)), `${e.pantheon === "Unknown" ? "" : `${e.pantheon} `}deity`].filter(Boolean).join(". ")); add("Also called", e.altNames?.join(", ")); add("Alignment", e.alignment?.map((a: string) => ({L: "Lawful", N: "Neutral", C: "Chaotic", G: "Good", E: "Evil", U: "Unaligned"})[a] ?? a).join(" ")); add("Domains", e.domains?.join(", ")); add("Symbol", e.symbol && plain(e.symbol)); add("Province", e.province); add("Worshipers", e.worshipers && plain(String(e.worshipers))); add("Home", e.plane && plain(String(e.plane))); break;
		case "group": add("", `${GROUP_KIND[e.sort] ?? "Group"}. ${e._mine ? "" : db.bookName(e.source)}`.trim()); add("Measured by", e.score && (e.sort === "friend" ? "Relationship points" : e.score.word)); break;
		case "section": add("", db.bookName(e.source)); break;
		case "facility": {
			const special = e.facilityType === "special", h = (e.hirelings ?? []) as {exact?: number; min?: number; space?: string}[], grown = h.length > 1;
			add("", `${special ? "Special" : "Basic"} room${e._mine ? "" : `. ${db.bookName(e.source)}`}`);
			add("Level", e.level); add("Prerequisite", e.prerequisite?.length ? prerequisite(e) : ""); add("Size", special ? cap(e.space[0]) : "Any");
			add("People", h.map(x => `${x.exact ?? `${x.min} or more`}${grown && x.space ? ` (${cap(x.space)})` : ""}`).join(", ")); add("Order", (e.orders ?? []).map(cap).join(", "));
			break;
		}
		case "skill": add("Ability", ABILITY_NAME[e.ability as Ability]); break;
		case "optionalfeature": add("Prerequisite", prerequisite(e)); break;
	}
	return out;
}

const and = (x: string[], w = "and"): string => (x.length < 3 ? x.join(` ${w} `) : `${x.slice(0, -1).join(", ")}, ${w} ${x.at(-1)}`);
/** A class's core traits, as the book's own table prints them. */
export function classFacts (e: Ent): Fact[] {
	const p = e.startingProficiencies;
	// Sidekicks have no such table: what they are good at stands in their first feature
	if (!p || !e.hd) return [];
	const primary = (e.primaryAbility ?? []).map((a: any) => and(Object.keys(a).map(k => ABILITY_NAME[k as Ability]))).join(" or ");
	const skills = p.skills?.[0]?.choose;
	const armor = (p.armorProficiencies ?? []).flatMap((a: any) => Object.keys(a)).map((k: string) => (k === "shield" ? "Shields" : `${cap(k)} armor`));
	const all = (l: any[]): string => and(l.map(w => plain(typeof w === "string" ? w : w.full ?? w.proficiency ?? "")).filter(Boolean).map(w => (/^(simple|martial)$/i.test(w) ? `${cap(w)} weapons` : cap(w))));
	/** What this class asks of a hero who already has another one, and what it then gives. */
	const second = (): string => {
		const m = e.multiclassing;
		if (!m) return "";
		const need = (r: Record<string, any>): string => Object.entries(r).map(([k, v]) => (k === "or" ? v.map((x: any) => Object.entries(x).map(([a, n]) => `${ABILITY_NAME[a as Ability]} ${n}`).join(" or ")).join(" or ") : `${ABILITY_NAME[k as Ability]} ${v}`)).join(" and ");
		const g = m.proficienciesGained ?? {};
		const get = [
			g.skills?.[0]?.choose && `${g.skills[0].choose.count === 1 ? "one skill" : `${g.skills[0].choose.count} skills`} from the list above`,
			g.weapons?.length && all(g.weapons).toLowerCase(),
			g.tools?.length && all(g.tools),
			g.armorProficiencies && and(Object.keys(g.armorProficiencies[0]).map((k: string) => (k === "shield" ? "shields" : `${k} armor`))),
		].filter(Boolean).join(", ");
		return `Needs ${m.requirements ? need(m.requirements) : `13 in ${primary}`}. ${get ? `Gives ${get}.` : "Gives no new proficiencies."}`;
	};
	return ([
		["Primary ability", primary],
		["Hit Point Die", `D${e.hd.faces} per ${e.name} level`],
		["Saving throws", and(e.proficiency.map((a: Ability) => ABILITY_NAME[a]))],
		["Skills", skills ? `Choose ${skills.count}: ${and(skills.from.map(cap), "or")}` : ""],
		["Weapons", all(p.weapons ?? [])],
		["Tools", all(p.tools ?? [])],
		["Armor training", and(armor)],
		["As a second class", second()],
	] as Fact[]).filter(r => r[1]);
}

/** What a species adds to ability scores in the 2014 books. */
function raises (e: Ent): string {
	return (e.ability ?? []).map((a: any) => Object.entries<any>(a).map(([k, v]) => {
		if (k in ABILITY_NAME) return `${ABILITY_NAME[k as Ability]} ${v < 0 ? "−" : "+"}${Math.abs(v)}`;
		if (k !== "choose") return "";
		if (v.weighted) return `${v.weighted.weights.map((w: number) => `+${w}`).join(" and ")} of your choice`;
		return `+${v.amount ?? 1} to ${v.count ?? 1} of your choice`;
	}).filter(Boolean).join(", ")).filter(Boolean).join("; or ");
}

/** The facts that matter when two entries of one kind lie side by side. */
export function sideFacts (db: Db, e: Ent): Fact[] {
	const out: Fact[] = [];
	const own = e._kind === "class" ? (e.isSidekick ? [] : classFacts(e)) : facts(db, e);
	for (const [k, v] of own) out.push([k || "Kind", v]);
	if (e._kind === "species") {
		out.push(["Raises", raises(e)], ["Darkvision", e.darkvision ? `${e.darkvision} feet` : ""], ["Resistance", (e.resist ?? []).map((r: any) => (typeof r === "string" ? cap(r) : "one of your choice")).join(", ")]);
		out.push(["Traits", (e.entries as any[]).map(x => x?.name && !/^(Age|Alignment|Size|Speed|Languages|Creature Type|Darkvision|Ability Score Increase)$/.test(x.name) ? plain(x.name) : "").filter(Boolean).join(", ")]);
	}
	// Backgrounds open with a list of named lines: skills, tools, feat, equipment
	for (const x of [e.entries].flat()) if (x?.type === "list") for (const i of x.items) if (i?.type === "item" && i.name && (i.entry ?? i.entries?.length === 1)) out.push([plain(i.name).replace(/:$/, ""), plain(String(i.entry ?? i.entries[0]))]);
	out.push(["Book", db.bookName(e.source)]);
	return out.filter(f => f[1]);
}

const GIFT_KIND: Record<string, string> = {OWN: "An answer of your own", CS: "Character Secret", SG: "Supernatural Gift", "RF:B": "Background feature", DG: "Dark Gift"};
const GROUP_KIND: Record<string, string> = {faction: "Faction", god: "God who rewards piety", patron: "Patron of the whole party", company: "Company position", club: "Strixhaven club", job: "Strixhaven job", friend: "Fellow student"};
const NOUN: Partial<Record<string, string>> = {
	spell: "Spell", feat: "Feat", item: "Gear", species: "Species", background: "Background", class: "Class", subclass: "Subclass", language: "Language", skill: "Skill", optionalfeature: "Option",
	creature: "Creature", reward: "Gift", curse: "Curse", charoption: "Gift", condition: "Condition", status: "Status", disease: "Disease", sense: "Sense", action: "Action", variantrule: "Rule", term: "Rule", itemMastery: "Mastery property", itemProperty: "Weapon property", classFeature: "Class feature", subclassFeature: "Subclass feature",
};
export const noun = (kind: string): string => NOUN[kind] ?? "Rule";

/** Spells that lie in the book and are prepared as well are listed once, as prepared. */
export const spellsOnce = (s: Sheet): GrantedSpell[] => s.spells.filter(p => p.how !== "book" || !s.spells.some(x => x.uid === p.uid && x.how !== "book"));

/** The headings features stand under, on the sheet and on paper. */
export const ORDER = ["Class", "Subclass", "Species", "Background", "Feats", "Other"];
export function sortOf (s: Sheet, f: Feature): string {
	if (f.parent) { const p = s.features.find(x => x.uid === f.parent); if (p) return sortOf(s, p); }
	return f.kind === "classFeature" || f.kind === "optionalfeature" || f.kind === "psionic" ? "Class" : f.kind === "subclassFeature" ? "Subclass" : f.kind === "species" ? "Species" : f.kind === "background" ? "Background" : f.kind === "feat" ? "Feats" : "Other";
}
