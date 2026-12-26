// What magic items do for whoever carries, wears or is attuned to them. Their sentences decide (see worn.ts), charges and spells come from the data.
import type {Ent} from "../loader/copy.ts";
import {ABILITIES, ABILITY_NAME, cap, num, signed, sum, type Ability, type GearItem, type GrantedSpell, type Src} from "../model.ts";
import {plain, sentences, textBits} from "../text.ts";
import {gainAll} from "./gains.ts";
import type {Build, Owner, Rule} from "./build.ts";
import {chooseWorn} from "./combat.ts";
import {shelfOf} from "./supplies.ts";
import {itemLines, notNow, type Effect} from "./worn.ts";

export const isMagic = (i: Ent | null): boolean => !!i?.rarity && !["none", "unknown"].includes(i.rarity);
export const plusOf = (v: unknown): number => Number(String(v ?? 0).replace("−", "-")) || 0;
const kindOf = (i: Ent): string => String(i.type || "").split("|")[0];
/** Worn or wielded things only help while in use, and Armor Class and attacks look after those themselves. */
const inHand = (i: Ent): boolean => ["LA", "MA", "HA", "S"].includes(kindOf(i));

export interface Attunement { id: string; name: string; uid: string; needs: string; on: boolean; blocked?: string; /** Why it was closed, before the Dungeon Master allowed it. */ allowed?: string }

/** What an item is known by: one the Dungeon Master changed isn't the book's own any more. */
export const keyOf = (i: Ent): string => i._key ?? i._uid;
export const attunedTo = (b: Build, i: Ent): boolean => !i.reqAttune || !!b.char.attuned?.includes(keyOf(i));
/** Whether this item works for the hero right now. */
export const working = (b: Build, g: GearItem): boolean => !!g.ent && attunedTo(b, g.ent);

function whoMay (b: Build, i: Ent): string | undefined {
	const tags: any[] = i.reqAttuneTags ?? [];
	if (!tags.length || b.flags.has("any magic item")) return undefined;
	const classes = [...b.classLevels.keys()].map(u => u.split("|")[0]);
	const ok = tags.some(t => Object.entries<any>(t).every(([k, v]) => {
		const want = String(v).split("|")[0].toLowerCase();
		if (k === "class") return classes.includes(want);
		if (k === "race") return (b.species?.name ?? "").toLowerCase().includes(want);
		if (k === "background") return b.background?.name.toLowerCase() === want;
		if (k === "spellcasting") return b.casters.length > 0;
		if (ABILITIES.includes(k as Ability)) return b.score(k as Ability) >= Number(v);
		// Alignment and the like are for the table to judge
		return true;
	}));
	return ok ? undefined : `Needs attunement ${plain(String(i.reqAttune))}`;
}

export function attunements (b: Build, gear: GearItem[]): Attunement[] {
	const seen = new Set<string>();
	return gear.filter(g => g.ent?.reqAttune && !seen.has(g.key) && seen.add(g.key)).map(g => {
		const no = whoMay(b, g.ent!), yes = !!b.char.dm?.allow?.includes(`attune>${g.key}`);
		return {id: g.id, name: g.name, uid: g.key, needs: g.ent!.reqAttune === true ? "" : plain(String(g.ent!.reqAttune)), on: working(b, g), blocked: yes ? undefined : no, allowed: yes ? no : undefined};
	});
}

/** The rule written by hand for an item, or for what a +1 longsword was made from. */
const ruleOf = (b: Build, i: Ent): Rule | undefined => b.rules.get(`item:${i._uid}`) ?? b.rules.get(`item:${i._like}`) ?? (i.genericVariant ? b.rules.get(`item:${i.genericVariant.name}|${i.genericVariant.source}`.toLowerCase()) : undefined);

/** Everything the sentences of an item do for this hero. What a rule written by hand quotes is that rule's own work. */
export function effectsOf (i: Ent, b: Pick<Build, "db" | "coreSource">, rule?: Rule, holds = rule?.holds): Effect[] {
	// Words typed by the Dungeon Master or the player are shown, never read
	const book = i._made ? b.db.get("item", i._uid) : i._mine ? (i._like ? b.db.get("item", i._like) : undefined) : i;
	if (!book) return [];
	return itemLines(book, b).filter(l => l.effects && (!l.doubt || holds?.some(q => l.s.full.includes(q))) && !rule?.quotes.some(q => l.s.full.includes(q))).flatMap(l => l.effects!);
}
/** The values of the data that no sentence confirmed. Only for something made or changed at the table do they count by themselves. */
function leftOver (b: Build, i: Ent, said: Effect[], rule?: Rule): Ent | null {
	const base = i._made ? b.db.get("item", i._uid) : i._like ? b.db.get("item", i._like) : undefined;
	if (!i._made && !i._mine) return null;
	const out: Ent = {...i};
	for (const f of FIELDS) if (out[f] != null && (rule?.replaces?.includes(f) || said.some(e => e.field === f) || JSON.stringify(base?.[f]) === JSON.stringify(out[f]))) delete out[f];
	return out;
}
export const FIELDS = ["ability", "bonusAc", "bonusSavingThrow", "bonusSavingThrowConcentration", "bonusAbilityCheck", "bonusSpellAttack", "bonusSpellSaveDc", "bonusSpellDamage", "bonusProficiencyBonus", "resist", "immune", "vulnerable", "conditionImmune", "modifySpeed"];

/** A spellbook that lets its owner prepare more spells has to be known before they are chosen. */
export function studyGear (b: Build): void {
	const done = new Set<string>();
	for (const g of b.char.gear) {
		const i = b.db.get("item", g.uid), key = g.tag ? `${g.uid}#${g.tag}` : g.uid, rule = i && ruleOf(b, i);
		if (!rule?.study || done.has(key) || i!.reqAttune && !b.char.attuned?.includes(key)) continue;
		done.add(key);
		rule.study(b, {label: i!.name, kind: "item", uid: key});
	}
}

export function wearMagic (b: Build, gear: GearItem[]): void {
	const done = new Set<string>(), all: {g: GearItem; i: Ent; o: Owner; rule?: Rule; said: Effect[]}[] = [];
	for (const g of gear) {
		const i = g.ent;
		if (!i || !isMagic(i) && !g.made && !i._gains || done.has(g.key)) continue;
		done.add(g.key);
		const o: Owner = {id: `item:${g.key}`, src: {label: g.name, kind: "item", uid: g.key}, ent: i, step: "gear", level: b.level, from: g.name}, rule = ruleOf(b, i);
		if (!working(b, g)) { rule?.unattuned?.(b, o); continue; }
		// A potion in the pack does nothing yet, and a poison never does anything for its owner
		all.push({g, i, o, rule, said: shelfOf(i) ? [] : effectsOf(i, b, rule, rule?.when && !rule.when(b, o) ? [] : rule?.holds)});
		for (const f of rule?.replaces ?? []) notNow(b, i, f);
	}
	// Scores and training come first, because they decide which armor is the best
	for (const x of all) for (const e of x.said) if (e.early) e.run(b, x.o, x.i);
	for (const x of all) if (x.i._mine || x.i._made) { const l = leftOver(b, x.i, x.said, x.rule); if (l?.ability) scores(b, l, x.o); }
	for (const x of all) x.rule?.early?.(b, x.o);
	b.worn = chooseWorn(b, gear);
	const worn = [b.worn.armor?.key, b.worn.shield?.key];
	for (const {g, i, o, rule, said} of all) {
		const src = o.src;
		if (inHand(i) && !worn.includes(g.key)) continue;
		for (const e of said) if (!e.early) e.run(b, o, i);
		if (rule) { rule.gain?.(b, o); b.onFinish(() => rule.finish?.(b, o)); }
		const l = shelfOf(i) ? null : leftOver(b, i, said, rule);
		if (l) fields(b, l, o);
		if (i.charges) {
			const n = Number(i.charges);
			b.resource(`${o.id}:charges`, `${g.name}: charges`, num(n || 0, n ? "Charges" : `Roll ${plain(String(i.charges))} once and enter the result`, src), recharge(i), src);
			// The Nine Lives Stealer has as many charges as the dice say when it is found
			if (!n) b.resources.find(r => r.id === `${o.id}:charges`)!.roll = plain(String(i.charges));
		}
		if (i.attachedSpells) spells(b, i, src, o.id);
		if (!shelfOf(i)) gainAll(b, i._gains, o);
	}
}

/** What the data says of something made at the table, where there is no book's sentence to go by. */
function fields (b: Build, i: Ent, o: Owner): void {
	const src = o.src;
	if (plusOf(i.bonusAc) && !inHand(i)) b.acBonus.push({value: plusOf(i.bonusAc), src, when: () => true});
	if (plusOf(i.bonusSavingThrow)) b.saveBonus.push({on: "all", part: () => ({label: src.label, value: plusOf(i.bonusSavingThrow), src})});
	if (i.bonusSavingThrowConcentration) b.note("save:con", `${i.bonusSavingThrowConcentration} to keep Concentration`, src);
	if (plusOf(i.bonusAbilityCheck)) { b.skillBonus.push({on: () => true, part: () => ({label: src.label, value: plusOf(i.bonusAbilityCheck), src})}); b.initiative.push({label: src.label, value: plusOf(i.bonusAbilityCheck), src}); b.note("checks", `${signed(plusOf(i.bonusAbilityCheck))} to every ability check`, src); }
	if (plusOf(i.bonusSpellAttack)) b.spellAttack.push({label: src.label, value: plusOf(i.bonusSpellAttack), src});
	if (plusOf(i.bonusSpellSaveDc)) b.spellDc.push({label: src.label, value: plusOf(i.bonusSpellSaveDc), src});
	if (i.bonusSpellDamage) b.note("spells", `${i.bonusSpellDamage} to spell damage`, src);
	if (i.bonusProficiencyBonus) b.pbMore.push({label: src.label, value: plusOf(i.bonusProficiencyBonus), src});
	for (const r of [i.resist ?? []].flat()) if (typeof r === "string") b.addResist(cap(r), src);
	for (const r of [i.immune ?? []].flat()) if (typeof r === "string") b.addDefense("immune", cap(r), src);
	for (const r of [i.vulnerable ?? []].flat()) if (typeof r === "string") b.addDefense("vulnerable", cap(r), src);
	for (const r of [i.conditionImmune ?? []].flat()) if (typeof r === "string") b.addDefense("condition", cap(r), src);
	if (i.modifySpeed) speed(b, i.modifySpeed, src);
}

/** When charges come back. Items with a rule of their own, or none, are left to their text. */
export function recharge (i: Ent): string {
	if (i.recharge === "restLong") return "Long Rest";
	if (!["dawn", "dusk", "midnight"].includes(i.recharge)) return "See the item";
	return i.rechargeAmount == null || Number(i.rechargeAmount) >= Number(i.charges) ? `At ${i.recharge}` : `${plain(String(i.rechargeAmount))} at ${i.recharge}`;
}

/** "Your Strength score is 19 while you wear this", or a plain bonus. A score that is already higher stays. */
function scores (b: Build, i: Ent, o: Owner): void {
	for (const [k, v] of Object.entries<any>(i.ability)) {
		if (k === "static") for (const [a, n] of Object.entries<number>(v)) { const now = b.score(a as Ability); if (now < n) b.scores[a as Ability].push({label: `${o.src.label}: ${ABILITY_NAME[a as Ability]} is ${n}`, value: n - now, src: o.src}); }
		else if (k === "choose") for (const [n, c] of [v].flat().entries()) for (const a of b.pick({id: `${o.id}:ability${n || ""}`, kind: "ability", title: `${o.src.label}: ability`, ask: `Choose what it raises by ${c.amount ?? 1}.`, count: c.count ?? 1, options: c.from.map((x: Ability) => ({id: x, label: ABILITY_NAME[x]})), owner: o})) b.scores[a as Ability].push({label: o.src.label, value: c.amount ?? 1, src: o.src});
		else if (ABILITIES.includes(k as Ability)) b.scores[k as Ability].push({label: o.src.label, value: Number(v), src: o.src});
	}
}

function speed (b: Build, m: any, src: Src): void {
	const walk = b.speed.reduce((t, p) => t + p.value, 0);
	const name = (k: string) => cap(k);
	for (const [k, v] of Object.entries<any>(m.static ?? {})) { if (k === "walk") { if (v > walk) b.speed.push({label: src.label, value: v - walk, src}); } else b.moveFixed(name(k), v, src); }
	for (const [k] of Object.entries<any>(m.equal ?? {})) b.moveAs(name(k), 1, src);
	for (const [k, v] of Object.entries<any>(m.multiply ?? {})) if (k === "walk") b.note("speed", `Speed × ${v} while it is in use`, src); else b.moveAs(name(k), v, src);
	for (const [k, v] of Object.entries<any>(m.bonus ?? {})) if (k === "walk" || k === "*") b.moreSpeed(v, src);
}

/** When a spell of an item works again, in the item's own words: the sentence that follows the spell's name, or the only one there is. */
function returns (i: Ent, spell: string): string {
	const all = textBits(i.entries).filter(x => !x.table).flatMap(x => sentences(x.text)), until = /(?:next|expended \w+ (?:daily )?at) (dawn|dusk|midnight|sunset|sunrise)|(short or long|long|short) rest|\b(once per day)\b/i;
	const limits = all.filter(s => /\b(?:can't|cannot|shouldn't|must finish|once per day|regains?|before the next)\b/i.test(s) && until.test(s));
	const at = all.findIndex(s => s.toLowerCase().includes(spell)), m = until.exec((at < 0 ? undefined : all.slice(at).find(s => limits.includes(s))) ?? limits[0] ?? "");
	return m?.[1] ? `At ${m[1].toLowerCase().replace("sunset", "dusk").replace("sunrise", "dawn")}` : m?.[2] ? `${m[2].replace(/\b(?!or\b)\w/g, c => c.toUpperCase())} Rest` : "On a new day";
}

function spells (b: Build, i: Ent, src: Src, id: string): void {
	const add = (list: any, how: Partial<GrantedSpell>) => { for (const s of [list].flat()) { if (typeof s !== "string") continue; const uid = b.spellUid(s); if (b.db.get("spell", uid)) b.addSpell({uid, how: "innate", ability: i.attachedSpells.ability ?? null, from: src, ...how}); } };
	const a = i.attachedSpells;
	if (Array.isArray(a)) return add(a, {use: "From the item"});
	for (const s of [a.will ?? []].flat()) add(s, {use: "At will"});
	for (const [n, l] of Object.entries<any>(a.charges ?? {})) {
		const price = parseInt(n, 10), words = `${price} ${price === 1 ? "charge" : "charges"}`;
		add(l, !price ? {use: "Costs no charges"} : i.charges ? {pay: [{pool: `${id}:charges`, n: price, label: `For ${words}`}]} : {use: words});
	}
	for (const kind of ["daily", "rest", "limited"]) for (const [n, list] of Object.entries<any>(a[kind] ?? {})) {
		const l = [list].flat().filter(s => typeof s === "string"), max = num(parseInt(n, 10), "Uses", src), back = (s: string) => (kind === "limited" ? "never" : returns(i, s.split("|")[0].replace(/#\w$/, "").toLowerCase()));
		// "This property can't be used again" is one use for all its spells, "that spell can't be cast again" is one for each
		const said = textBits(i.entries).map(x => x.text).join(" "), charges = `${id}:charges`;
		// "Expend 1 charge to cast it", or as many castings as there are charges: then the charges are what is counted
		if (i.charges && (kind === "limited" && max.value === Number(i.charges) || kind === "daily" && l.length === 1 && new RegExp(`expend (?:1|one) charge to cast (?:the )?${l[0].split("|")[0]}`, "i").test(said))) { add(l, {pay: [{pool: charges, n: 1, label: "For 1 charge"}]}); continue; }
		// "Set with 1d10 diamonds": the data gives the most there can be, the dice say how many this one has
		const dice = kind === "limited" ? [...said.matchAll(/(\d+)d(\d+)(?: \+ (\d+))?/g)].find(m => Number(m[1]) * Number(m[2]) + Number(m[3] ?? 0) === max.value && max.value > 3)?.[0] : undefined;
		if (dice) {
			for (const s of l) {
				const e = b.db.get("spell", b.spellUid(s)), pool = `${id}:${e?.name.toLowerCase()}`;
				if (!e) continue;
				b.resource(pool, `${src.label}: ${e.name}`, num(0, `Roll ${dice} once and enter the result`, src), "never", src);
				b.resources.find(r => r.id === pool)!.roll = dice;
				add(s, {pay: [{pool, n: 1, label: `With ${src.label}`}]});
			}
			continue;
		}
		const each = l.length < 2 || /e$/.test(n) || /\bthat spell\b/i.test(said);
		if (each) for (const s of l) add(s, {free: {max, back: back(s)}});
		else {
			const pool = `${id}:${kind}`;
			b.resource(pool, `${src.label}: a spell`, max, back(l[0]), src);
			add(l, {pay: [{pool, n: 1, label: `With ${src.label}`}]});
		}
	}
	for (const s of [a.ritual ?? []].flat()) add(s, {use: "As a ritual"});
	for (const s of [a.other ?? []].flat()) add(s, {use: "From the item"});
}
export {sum};
