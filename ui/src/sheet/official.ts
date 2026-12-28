// What a hero writes into which box of the official character sheet, for 2014 and for 2024. No PDF in here, so that every line can be tested.
// The boxes are called what Wizards of the Coast called them: words in 2014, bare numbers in 2024.
import {ABILITIES, ABILITY_NAME, damageText, freeWords, isMagic, isShield, plain, sentences, signed, spellRoll, textBits, type Ability, type Attack, type Caster, type Character, type Db, type Feature, type GrantedSpell, type Sheet} from "../../../engine/index.ts";
import {faithOf, sortOf, spellDuration, spellRange, spellsOnce} from "../lib/facts.ts";
import {kin} from "../lib/look.ts";

export interface Box { name: string; page: number; x: number; y: number; w: number; h: number; tick: boolean; lines: boolean }
/** One paragraph of a long box. `more` is as much of its text as finds room, whole sentences only. */
export interface Part { head: string; more: string[] }
/** One copy of the sheet, or of some of its pages. */
export interface Copy {
	pages: number[];
	/** Several texts: the first one that fits is taken. */
	text: Record<string, string | string[]>;
	ticks: string[];
	/** Paragraphs that run through one box after the other. */
	flows: {boxes: string[]; parts: Part[]}[];
	picture?: string;
}

/** Some of the file's own names end in blanks. */
export const plainName = (n: string): string => n.replace(/\s+/g, "").toLowerCase();
const short = (s: string): string => s.replace(/ (?:feet|foot)\b/g, " ft.").replace(/-(?:foot|feet)\b/g, " ft.");
const tight = (s: string): string => s.replace(/ ([+−]) /g, "$1");
const list = (l: {name: string}[]): string => l.map(x => x.name).join(", ");

/** A table's cells one after the other make no sentence. It stands in full on the pages behind. */
const untabled = (x: any): any => (Array.isArray(x) ? x.filter(y => y?.type !== "table").map(untabled) : x?.entries ? {...x, entries: untabled(x.entries)} : x);

function featureParts (l: Feature[], s: Sheet): Part[] {
	return l.map(f => {
		const pools = s.resources.filter(r => r.from.uid === f.uid);
		const facts = [...f.numbers.filter(n => !pools.length || !/^uses$/i.test(n.label)).map(n => `${n.label} ${n.plus ? signed(n.num.value) : n.num.value}${n.unit ?? ""}`), ...pools.map(r => `${r.name === f.name ? "Uses" : r.name} ${r.max.value >= 99 ? "unlimited" : `${r.max.value}${r.die ? ` × ${r.die}` : ""}, ${r.back}`}`)];
		return {head: `${f.name}${facts.length ? ` (${facts.join("; ")})` : ""}`, more: textBits(untabled(f.entries)).filter(b => b.text.length > 1 && !/^\d+\w\w[- ]level .{0,40}optional feature$/i.test(b.text)).flatMap(b => sentences(b.text))};
	});
}

/** The save DC and the attack bonus a spell is cast with. */
const castOf = (s: Sheet, p: GrantedSpell): {dc: number; attack: number} | undefined => {
	const c = s.casters.find(x => x.id === p.caster) ?? s.casters.find(x => x.ability === p.ability) ?? s.casting.find(x => x.ability === p.ability);
	return c && {dc: p.dc ?? c.dc.value, attack: c.attack.value};
};

interface Strike { name: string; hit: string; damage: string; all: string; notes: string }
function strikes (s: Sheet): Strike[] {
	const reach = (a: Attack) => [a.kind !== "ranged" && a.reach && a.reach !== 5 ? `reach ${a.reach} ft.` : "", a.range ? `range ${a.range}` : ""];
	const arms = s.attacks.map((a): Strike & {bare: boolean} => {
		const said = [...new Set(a.damage.filter(d => !d.when && d.label !== "Extra attack, second Light weapon").map(d => `${tight(damageText(d))}|${d.type}${d.more ? ` + ${d.more}` : ""}`))].map(x => x.split("|"));
		const one = said[0] ?? ["", ""], same = said.every(x => x[1] === one[1]);
		return {name: a.name, hit: signed(a.hit.value), damage: one.join(" "), all: same ? `${said.map(x => x[0]).join(" / ")} ${one[1]}` : said.map(x => x.join(" ")).join(" / "),
			notes: [...reach(a), ...a.properties.filter(p => !/^range\b/i.test(p)), a.mastery?.known ? a.mastery.name : "", ...a.extras.map(x => `${x.instead ? "or" : "+"} ${x.dice} ${x.type} ${x.when ?? ""}`.trim()), a.trained ? "" : "not proficient"].filter(Boolean).join(", "), bare: a.kind === "unarmed" && !a.damage[0]?.dice};
	});
	const cantrips = spellsOnce(s).filter(p => p.ent.level === 0 && p.ent.damageInflict?.length).flatMap((p): Strike[] => {
		const roll = spellRoll(p.ent, s.level, p.ability && s.abilities[p.ability].mod), c = castOf(s, p);
		if (!roll || !c) return [];
		const save = p.ent.savingThrow?.[0] as string | undefined, dmg = tight(roll).replace(/ damage\b/gi, "");
		return [{name: p.ent.name, hit: p.ent.spellAttack?.length ? signed(c.attack) : save ? `DC ${c.dc}` : "", damage: dmg.split(", ")[0], all: dmg, notes: [short(spellRange(p.ent)), !p.ent.spellAttack?.length && save ? `${save[0].toUpperCase()}${save.slice(1)} save` : ""].filter(Boolean).join(", ")}];
	});
	// A plain fist matters least
	return [...arms.filter(a => !a.bare), ...cantrips, ...arms.filter(a => a.bare)];
}

/** Everything that holds all the time and has no box of its own on either sheet. */
function besides (s: Sheet): string[] {
	const many = (l: {type: string; when?: string}[]) => l.map(r => `${r.type}${r.when ? ` ${r.when}` : ""}`).join(", ");
	const kinds = [["immune", "Immune to"], ["condition", "Can't be affected by"], ["vulnerable", "Vulnerable to"]] as const;
	return [
		s.skills.some(k => k.expert) || s.tools.some(t => t.expert) ? `Expertise: ${[...s.skills.filter(k => k.expert).map(k => k.name), ...s.tools.filter(t => t.expert).map(t => t.name)].join(", ")}` : "",
		s.senses.length ? `Senses: ${s.senses.map(x => `${x.name} ${x.num.value} ft.`).join(", ")}` : "",
		s.speeds.length ? `Speeds: ${s.speeds.map(x => `${x.name} ${x.num.value} ft.`).join(", ")}` : "",
		s.resist.length ? `Resistance: ${many(s.resist)}` : "",
		...kinds.map(([k, words]) => { const l = s.defenses.filter(d => d.kind === k); return l.length ? `${words}: ${many(l)}` : ""; }),
		...s.extra.filter(x => x.set).map(x => `${x.name} ${x.score.value} (${signed(x.mod)})`),
	].filter(Boolean);
}

const gearText = (s: Sheet, magic: boolean | null): string[] => {
	const l = s.gear.filter(g => magic == null || !!(g.ent && isMagic(g.ent)) === magic).map(g => `${g.qty > 1 ? `${g.qty} × ` : ""}${g.name}`);
	return [l.join("\n"), l.join(", ")];
};
const purse = (cp: number): {gp: number; sp: number; cp: number} => { const n = Math.max(0, Math.round(cp)); return {gp: Math.floor(n / 100), sp: Math.floor(n % 100 / 10), cp: n % 10}; };
const coin = (n: number): string => (n ? String(n) : "");
const story = (c: Character, db: Db, looks: boolean): string => [looks ? c.details.looks : "", faithOf(db, c) && `Follows ${faithOf(db, c)}.`, c.details.story, c.details.notes].filter(Boolean).join("\n\n");

/** A spell belongs to the class that casts it. One from a species or a feat stands with the first class. */
const spellsOf = (s: Sheet, c: Caster | undefined): GrantedSpell[] => spellsOnce(s).filter(p => !c || (s.casters.some(x => x.id === p.caster) ? p.caster : s.casters[0].id) === c.id)
	.toSorted((a, b) => a.ent.level - b.ent.level || a.ent.name.localeCompare(b.ent.name));
const spellHead = (s: Sheet, c: Caster | undefined): {name: string; ability: string; dc: string; attack: string; mod: string} => {
	const x = c ?? s.casting[0];
	return x ? {name: c?.name ?? s.casting.flatMap(y => y.from).join(", "), ability: ABILITY_NAME[x.ability], dc: String(x.dc.value), attack: signed(x.attack.value), mod: signed(s.abilities[x.ability].mod)} : {name: "", ability: "", dc: "", attack: "", mod: ""};
};

export interface Told { hero: Character; sheet: Sheet; db: Db; features: Feature[]; boxes: Box[]; picture?: string }
export const official = (t: Told): Copy[] => (t.hero.edition === "2014" ? sheet2014(t) : sheet2024(t));

/** The tick beside a line of writing: the nearest one to its left, at the same height. */
const beside = (boxes: Box[], name: string): string => {
	const b = boxes.find(x => plainName(x.name) === plainName(name))!, mid = b.y + b.h / 2;
	return boxes.filter(x => x.tick && x.page === b.page && x.x < b.x && b.x - x.x < 20 && Math.abs(x.y + x.h / 2 - mid) < 7).toSorted((p, q) => q.x - p.x)[0].name;
};

// ---------------------------------------------------------------- 2014

const SKILL_2014: Record<string, string> = {"sleight of hand": "SleightofHand", "animal handling": "Animal"};
const ATTACKS_2014 = [["Wpn Name", "Wpn1 AtkBonus", "Wpn1 Damage"], ["Wpn Name 2", "Wpn2 AtkBonus", "Wpn2 Damage"], ["Wpn Name 3", "Wpn3 AtkBonus", "Wpn3 Damage"]];

/** The lines for spells on the third page, by spell level, each with its tick. */
export function spellLines (boxes: Box[]): {name: string; tick?: string}[][] {
	const page = boxes.filter(b => b.page === 2), heads = page.filter(b => /^SlotsTotal/.test(b.name)), out: {name: string; tick?: string}[][] = Array.from({length: 10}, () => []);
	for (const b of page.filter(x => /^Spells /.test(x.name)).toSorted((p, q) => q.y - p.y)) {
		// The heading above it in the same column. Cantrips have none with slots
		const head = heads.filter(h => Math.abs(h.x - b.x) < 30 && h.y > b.y).toSorted((p, q) => p.y - q.y)[0];
		const level = head ? Number(/\d+$/.exec(head.name)![0]) - 18 : 0;
		out[level].push({name: b.name, ...(level && {tick: beside(boxes, b.name)})});
	}
	return out;
}

function sheet2014 ({hero, sheet: s, db, features, boxes, picture}: Told): Copy[] {
	const text: Copy["text"] = {}, ticks: string[] = [];
	const cls = s.classes.map(c => `${c.name}${c.subclass ? ` (${c.subclass.name})` : ""} ${c.level}`).join(" / ");
	Object.assign(text, {CharacterName: hero.name, "CharacterName 2": hero.name, ClassLevel: [s.classes.length < 2 ? cls : "", s.classes.map(c => `${c.name} ${c.level}`).join(" / ")].filter(Boolean), Background: s.background?.name ?? "", PlayerName: hero.details.player ?? "", Race: kin(s), Alignment: hero.details.alignment ?? "",
		ProfBonus: signed(s.pb.value), AC: String(s.ac.value), Initiative: signed(s.initiative.value), Speed: String(s.speed.value), HPMax: String(s.hp.value), HDTotal: s.hitDice.map(h => `${h.count}d${h.faces}`).join(" + "), Passive: String(s.passivePerception.value)});
	for (const a of ABILITIES) if (s.abilities[a].set) { text[a.toUpperCase()] = String(s.abilities[a].score.value); text[`${a.toUpperCase()}mod`] = signed(s.abilities[a].mod); }
	for (const v of s.saves) { const box = `ST ${ABILITY_NAME[v.ability]}`; text[box] = signed(v.num.value); if (v.trained) ticks.push(beside(boxes, box)); }
	for (const k of s.skills) { const box = SKILL_2014[k.name.toLowerCase()] ?? k.name; text[box] = signed(k.num.value); if (k.trained) ticks.push(beside(boxes, box)); }

	const all = strikes(s), rest = all.slice(3);
	for (const [i, x] of all.slice(0, 3).entries()) { const [n, h, d] = ATTACKS_2014[i]; text[n] = x.name; text[h] = x.hit; text[d] = x.damage; }
	const uses = s.resources.map(r => `${r.name}: ${r.max.value >= 99 ? "unlimited" : r.max.value}${r.die ? ` × ${r.die}` : ""}, ${r.back}`);
	const fight = [
		...rest.map(x => `${x.name} ${x.hit}, ${x.all}${x.notes ? ` (${x.notes})` : ""}`),
		...all.slice(0, 3).filter(x => x.notes || x.all !== x.damage).map(x => `${x.name}: ${[x.all !== x.damage ? x.all : "", x.notes].filter(Boolean).join(", ")}`),
		s.attacksPerAction.value > 1 ? `${s.attacksPerAction.value} attacks with each Attack action` : "",
		s.critOn.value < 20 ? `Critical Hit on ${s.critOn.value} to 20` : "",
		...s.casters.map(c => `${c.name} spells: save DC ${c.dc.value}, attack ${signed(c.attack.value)}`), ...s.casting.map(c => `${c.from.join(", ")}: save DC ${c.dc.value}, attack ${signed(c.attack.value)}`),
		s.points ? `${s.points.max.value} spell points` : "",
	].filter(Boolean);
	text.AttacksSpellcasting = [[...fight, ...uses].join("\n"), fight.join("\n")];
	const able = [s.armor.length ? `Armor: ${list(s.armor)}` : "", s.weapons.length ? `Weapons: ${list(s.weapons)}` : "", s.tools.length ? `Tools: ${list(s.tools)}` : "", `Languages: ${list(s.languages)}`, ...besides(s)].filter(Boolean);
	text.ProficienciesLang = able.join("\n");
	const c = purse(s.coins); Object.assign(text, {CP: coin(c.cp), SP: coin(c.sp), GP: coin(c.gp)});
	text.Equipment = gearText(s, null);

	Object.assign(text, {FactionName: s.groups[0]?.name ?? "", Allies: s.groups.map(g => `${g.name}${g.score ? ` (${g.word} ${g.score.value})` : ""}`).join("\n"), Backstory: story(hero, db, true),
		Treasure: [s.attunement.items.some(i => i.on) ? `Attuned to: ${list(s.attunement.items.filter(i => i.on))}` : "", s.gear.some(g => g.ent && isMagic(g.ent)) ? `Magic items: ${gearText(s, true)[1]}` : "", hero.details.trinket ? `Trinket: ${plain(hero.details.trinket)}` : ""].filter(Boolean).join("\n")});
	const out: Copy[] = [{pages: [0, 1], text, ticks, flows: [{boxes: ["Features and Traits", "Feat+Traits"], parts: featureParts(features, s)}], picture}];

	const lines = spellLines(boxes);
	for (const caster of s.casters.length ? s.casters : s.spells.length ? [undefined] : []) {
		const left = Array.from({length: 10}, (_, l) => spellsOf(s, caster).filter(p => p.ent.level === l)), head = spellHead(s, caster);
		// Once in any case, so that a caster without a spell yet still sees the slots
		do {
			const t: Copy["text"] = {"Spellcasting Class 2": head.name, "SpellcastingAbility 2": head.ability, "SpellSaveDC 2": head.dc, "SpellAtkBonus 2": head.attack}, tick: string[] = [];
			for (const x of s.slotNums.filter(n => n.pact === !!caster?.pact || s.casters.length < 2)) t[`SlotsTotal ${18 + x.level}`] = String(x.num.value);
			for (const [l, now] of left.entries()) for (const [i, p] of now.splice(0, lines[l].length).entries()) {
				const own = [...freeWords(p), p.how === "ritual" ? "ritual only" : ""].filter(Boolean).join("; ");
				t[lines[l][i].name] = own ? [`${p.ent.name} (${own})`, p.ent.name] : p.ent.name;
				if (lines[l][i].tick && p.how !== "book" && p.how !== "ritual") tick.push(lines[l][i].tick!);
			}
			out.push({pages: [2], text: t, ticks: tick, flows: []});
		} while (left.some(l => l.length));
	}
	return out;
}

// ---------------------------------------------------------------- 2024

const ABILITY_2024: Record<Ability, [mod: number, score: number, save: number]> = {str: [21, 64, 91], dex: [22, 66, 87], con: [24, 67, 86], int: [20, 63, 69], wis: [23, 65, 75], cha: [25, 68, 81]};
const SKILL_2024: Record<string, number> = {athletics: 92, acrobatics: 88, "sleight of hand": 89, stealth: 90, arcana: 70, history: 71, investigation: 72, nature: 73, religion: 74, "animal handling": 76, insight: 77, medicine: 78, perception: 79, survival: 80, deception: 82, intimidation: 83, performance: 84, persuasion: 85};
const SLOTS_2024 = [112, 113, 114, 117, 116, 115, 118, 119, 120];
const ARMOR_2024: [RegExp, number][] = [[/^light/i, 13], [/^medium/i, 14], [/^heavy/i, 15], [/^shield/i, 12]];

/** The thirty lines for spells on the second page, by where they stand: level, name, casting time, range, notes and the three ticks. */
export function spellRows (boxes: Box[]): Record<"level" | "name" | "time" | "range" | "notes" | "c" | "r" | "m", string>[] {
	const page = boxes.filter(b => b.page === 1 && b.y + b.h < 604);
	const col = (from: number, to: number, tick = false) => page.filter(b => b.tick === tick && b.x >= from && b.x < to).toSorted((p, q) => q.y + q.h / 2 - p.y - p.h / 2).map(b => b.name);
	const cols = {level: col(10, 30), name: col(35, 60), time: col(150, 165), range: col(180, 200), notes: col(300, 320), c: col(235, 245, true), r: col(255, 268, true), m: col(276, 290, true)};
	return cols.name.map((_, i) => Object.fromEntries(Object.entries(cols).map(([k, l]) => [k, l[i]])) as ReturnType<typeof spellRows>[number]);
}
const quick = (e: any): string => e.time.map((t: any) => (t.unit === "bonus" ? "Bonus" : t.unit === "action" ? "Action" : t.unit === "reaction" ? "Reaction" : `${t.number} ${t.unit.replace("minute", "min").replace("hour", "h")}`)).join(" / ");

function sheet2024 ({hero, sheet: s, db, features, boxes}: Told): Copy[] {
	const text: Copy["text"] = {}, ticks: string[] = [], put = (n: number, v: string | string[]) => { text[`Text${n}`] = v; };
	put(1, hero.name); put(6, s.background?.name ?? ""); put(7, s.classes.map(c => (s.classes.length > 1 ? `${c.name} ${c.level}` : c.name)).join(" / ")); put(8, kin(s)); put(9, s.classes.flatMap(c => c.subclass?.name ?? []).join(" / ")); put(11, String(s.level));
	put(13, String(s.ac.value)); if (s.ac.parts.some(p => p.src?.kind === "item" && s.gear.some(g => g.ent && isShield(g.ent) && (g.uid === p.src!.uid || g.key === p.src!.uid)))) ticks.push("Check Box3");
	put(16, String(s.hp.value)); put(17, s.hitDice.map(h => `${h.count}d${h.faces}`).join(" + "));
	put(19, signed(s.pb.value)); put(26, signed(s.initiative.value)); put(27, `${s.speed.value} ft.`); put(28, s.size ?? ""); put(29, String(s.passivePerception.value));
	for (const a of ABILITIES) { const [mod, score, save] = ABILITY_2024[a], v = s.saves.find(x => x.ability === a)!; if (s.abilities[a].set) { put(mod, signed(s.abilities[a].mod)); put(score, String(s.abilities[a].score.value)); } put(save, signed(v.num.value)); if (v.trained) ticks.push(beside(boxes, `Text${save}`)); }
	for (const k of s.skills) { const n = SKILL_2024[k.name.toLowerCase()]; put(n, signed(k.num.value)); if (k.trained) ticks.push(beside(boxes, `Text${n}`)); }
	const all = strikes(s);
	for (const [i, x] of all.slice(0, 6).entries()) { const n = 30 + i * 4; put(n, x.name); put(n + 1, x.hit); put(n + 2, [x.all, x.damage]); put(n + 3, x.notes); }
	for (const [like, n] of ARMOR_2024) if (s.armor.some(a => like.test(a.name))) ticks.push(`Check Box${n}`);
	put(59, list(s.weapons)); put(60, list(s.tools));

	const of = (...l: string[]) => featureParts(features.filter(f => l.includes(sortOf(s, f))), s);
	const more = all.slice(6).map(x => ({head: `${x.name} ${x.hit}, ${x.all}`, more: []}));
	const extra = [s.attacksPerAction.value > 1 ? `${s.attacksPerAction.value} attacks with each Attack action` : "", s.critOn.value < 20 ? `Critical Hit on ${s.critOn.value} to 20` : "", ...besides(s), s.points ? `${s.points.max.value} spell points` : ""].filter(Boolean).map(head => ({head, more: []}));
	const flows = [{boxes: ["Text54", "Text55"], parts: [...of("Class", "Subclass"), ...more]}, {boxes: ["Text57"], parts: of("Species")}, {boxes: ["Text58"], parts: [...of("Feats", "Background", "Other"), ...extra]}];

	put(96, hero.details.looks ?? ""); put(97, story(hero, db, false)); put(100, hero.details.alignment ?? ""); put(98, list(s.languages));
	const [rows, run] = gearText(s, null), end = [hero.details.trinket ? `Trinket: ${plain(hero.details.trinket)}` : "", ...s.groups.map(g => `Belongs to: ${g.name}${g.score ? ` (${g.word} ${g.score.value})` : ""}`)].filter(Boolean).join("\n");
	put(99, [rows, run].map(x => [x, end].filter(Boolean).join("\n\n")));
	for (const [i, x] of s.attunement.items.filter(a => a.on).slice(0, 3).entries()) { put(101 + i, x.name); ticks.push(`Check Box${249 + i}`); }
	const c = purse(s.coins); put(226, coin(c.cp)); put(267, coin(c.sp)); put(269, coin(c.gp));

	const heads = (s.casters.length ? s.casters : s.spells.length ? [undefined] : []).map(x => spellHead(s, x)), many = (k: "ability" | "mod" | "dc" | "attack") => [...new Set(heads.map(h => h[k]))].filter(Boolean).join(" / ");
	const magic = (into: Copy["text"]) => Object.assign(into, {Text111: many("ability"), Text93: many("mod"), Text94: many("dc"), Text95: many("attack")});
	magic(text);
	for (let l = 1; l < 10; l++) { const n = s.slotNums.filter(x => x.level === l); if (n.length) put(SLOTS_2024[l - 1], n.map(x => x.num.value).join("+")); }
	const lines = spellRows(boxes), left = spellsOf({...s, casters: []}, undefined), out: Copy[] = [{pages: [0, 1], text, ticks, flows}];
	for (let copy = out[0]; ; ) {
		for (const [i, p] of left.splice(0, lines.length).entries()) {
			const r = lines[i], e = p.ent, from = p.caster && s.casters.length > 1 ? s.casters.find(x => x.id === p.caster)?.name ?? "" : p.caster ? "" : p.from.label;
			const notes = [...freeWords(p), p.how === "book" ? "in the spellbook, not prepared" : p.how === "ritual" ? "ritual only" : p.how === "always" ? "always prepared" : "", from, e.level && spellDuration(e) !== "Instantaneous" ? short(spellDuration(e)).replace(/^Concentration, up to /, "") : ""].filter(Boolean);
			Object.assign(copy.text, {[r.level]: e.level ? String(e.level) : "0", [r.name]: e.name, [r.time]: quick(e), [r.range]: short(spellRange(e)).replace(/^Self \((.+)\)$/, "$1"), [r.notes]: notes.map((_, k) => notes.slice(0, notes.length - k).join(", "))});
			if (e.duration?.some((d: any) => d.concentration)) copy.ticks.push(r.c);
			if (e.meta?.ritual) copy.ticks.push(r.r);
			if (e.components?.m) copy.ticks.push(r.m);
		}
		if (!left.length) return out;
		out.push(copy = {pages: [1], text: magic({}), ticks: [], flows: []});
	}
}
