// Armor Class and attacks.
import type {Ent} from "../loader/copy.ts";
import {ABILITY_NAME, num, signed, sum, type Ability, type Attack, type Damage, type Extra, type FeatureNumber, type GearItem, type Note, type Num, type Part, type Src} from "../model.ts";
import {plain, textBits} from "../text.ts";
import type {Build} from "./build.ts";
import {attunedTo, keyOf, plusOf} from "./magic.ts";

const typeOf = (i: Ent): string => String(i.type || "").split("|")[0];
const ARMOR_KIND: Record<string, string> = {LA: "light", MA: "medium", HA: "heavy"};
export const DAMAGE: Record<string, string> = {A: "Acid", B: "Bludgeoning", C: "Cold", F: "Fire", O: "Force", L: "Lightning", N: "Necrotic", P: "Piercing", I: "Poison", Y: "Psychic", R: "Radiant", S: "Slashing", T: "Thunder"};
export const isArmor = (i: Ent): boolean => typeOf(i) in ARMOR_KIND;
export const isShield = (i: Ent): boolean => typeOf(i) === "S";
/** The data marks a plain longsword as a weapon, but not the Sun Blade or a Staff of Power. What they all have is damage dice. */
export const isWeapon = (i: Ent | null | undefined): boolean => !!i && (!!i.weapon || !!i.dmg1);
/** The plain weapon behind a magic one, as "longsword|xphb". A staff is a Quarterstaff, also one that is sold as a focus. */
export function baseWeapon (i: Ent): string {
	const base = i._isBase && i.weapon ? i._uid : String(i._baseName ? `${i._baseName}|${i._baseSource}` : i.baseItem ?? i._uid).toLowerCase();
	const staff = i.dmg1 && !i.weapon && /^(?:wooden )?staff\|/.test(base) || i.dmg1 === "1d6" && i.dmgType === "B" && !i._baseName && !i.baseItem && /\bstaff\b/i.test(i.name);
	return staff ? `quarterstaff|${String(i.source).startsWith("X") || /\|XPHB/.test(String(i.type)) ? "xphb" : "phb"}` : base;
}
export const armorKind = (i: Ent): string => ARMOR_KIND[typeOf(i)];
/** The name on the sheet. Rules ask for `i.name`, which stays the book's own. */
const called = (i: Ent): string => i._called ?? i.name;
const srcOf = (i: Ent): Src => ({label: called(i), kind: "item", uid: keyOf(i)});
const bonusName = (i: Ent): string => (i._made ? "Its own bonus" : "Its magic");

/** A number from an item's data, if the item works for this hero and its text doesn't say that it only counts at times. */
const plusNow = (b: Build, i: Ent, field: string): number => (attunedTo(b, i) && !b.notNow.get(keyOf(i))?.has(field) ? plusOf(i[field]) : 0);

function armorAc (b: Build, i: Ent): Num {
	const parts: Part[] = [{label: called(i), value: Number(i.ac) || (/functions as a suit of normal plate armor/.test(JSON.stringify(i.entries ?? "")) ? 18 : 0), src: srcOf(i)}];
	const kind = armorKind(i);
	// The magic in armor that needs attunement only works once attuned
	const magic = plusNow(b, i, "bonusAc");
	if (magic) parts.push({label: bonusName(i), value: magic, src: srcOf(i)});
	if (kind === "light") parts.push(b.modPart("dex"));
	if (kind === "medium") {
		const cap = i.dexterityMax === null ? {value: 99, src: srcOf(i)} : b.mediumDexCap && b.score("dex") >= 16 ? b.mediumDexCap : {value: 2, src: srcOf(i)};
		const v = Math.min(cap.value, b.mod("dex"));
		parts.push({label: cap.value === 99 ? "Dexterity modifier" : `Dexterity modifier (at most ${cap.value})`, value: v, src: cap.src});
	}
	return sum(parts);
}

export interface Worn { armor: GearItem | null; shield: GearItem | null }

/** Whether the hero is trained with this suit: with its whole kind, or with this one alone. */
const trainedIn = (b: Build, i: Ent): boolean => b.armor.has(armorKind(i)) || b.armorAs.has(keyOf(i));
/** The armor and shield the player chose, or the best ones the hero is trained with. */
export function chooseWorn (b: Build, gear: GearItem[]): Worn {
	const armors = gear.filter(g => g.ent && isArmor(g.ent));
	const shields = gear.filter(g => g.ent && isShield(g.ent));
	const said = b.char.worn;
	const best = [...armors].filter(g => trainedIn(b, g.ent!)).sort((x, y) => armorAc(b, y.ent!).value - armorAc(b, x.ent!).value)[0] ?? null;
	const armor = said?.armor === "none" || b.flags.has("no armor") ? null : armors.find(g => g.key === said?.armor) ?? best;
	const guard = (g: GearItem) => Number(g.ent!.ac) + plusNow(b, g.ent!, "bonusAc");
	const shield = said?.shield === false || !shields.length ? null : said?.shield || b.armor.has("shield") ? shields.find(g => g.key === said?.shield) ?? shields.toSorted((x, y) => guard(y) - guard(x))[0] : null;
	return {armor, shield};
}

export function armorClass (b: Build, gear: GearItem[], warnings: {text: string; from?: Src}[]): {ac: Num; other: {label: string; num: Num}[]; worn: Worn} {
	const {armor, shield} = b.worn ?? chooseWorn(b, gear);

	const base: {label: string; num: Num}[] = [];
	if (armor) base.push({label: armor.name, num: armorAc(b, armor.ent!)});
	else {
		base.push({label: "Unarmored", num: sum([{label: "Base", value: 10}, b.modPart("dex")])});
		for (const f of b.acFormulas) if (!f.noShield || !shield) base.push({label: f.label, num: f.make(b)});
	}
	const state = {armor: armor?.ent ?? null, shield: !!shield};
	const add: Part[] = [];
	if (shield) {
		if (b.armor.has("shield")) { add.push({label: shield.name, value: Number(shield.ent!.ac), src: srcOf(shield.ent!)}); const magic = plusNow(b, shield.ent!, "bonusAc"); if (magic) add.push({label: bonusName(shield.ent!), value: magic, src: srcOf(shield.ent!)}); }
		else warnings.push({text: "You aren't trained with Shields, so yours adds nothing to your Armor Class.", from: {label: "Armor Training", kind: "variantrule", uid: "armor training|xphb"}});
	}
	for (const x of b.acBonus) if (x.when(state)) add.push({label: x.src.label, value: x.value, src: x.src});
	add.push(...b.dm("ac"));
	const totals = base.map(x => ({label: x.label, num: sum([...x.num.parts, ...add])})).sort((x, y) => y.num.value - x.num.value);

	if (armor && !trainedIn(b, armor.ent!)) {
		warnings.push({text: `You aren't trained in ${armor.name}. You have Disadvantage on anything using Strength or Dexterity, and you can't cast spells while wearing it.`, from: {label: "Armor Training", kind: "variantrule", uid: "armor training|xphb"}});
	}
	const need = b.plays("encumbrance|phb") ? 0 : Number(armor?.ent?.strength || 0);
	if (armor && need > b.score("str") && !b.flags.has("heavy armor never slows")) {
		b.speed.push({label: `${armor.name} needs Strength ${need}`, value: -10, src: srcOf(armor.ent!)});
		warnings.push({text: `${armor.name} needs Strength ${need}, so your Speed is 10 feet lower while you wear it.`, from: srcOf(armor.ent!)});
	}
	if (armor?.ent?.stealth && !(b.flags.has("quiet medium armor") && armorKind(armor.ent) === "medium")) b.note("skill:stealth", `Disadvantage while wearing ${armor.name}`, srcOf(armor.ent));
	const sometimes = b.acSometimes.map(x => ({label: x.label, num: sum([...totals[0].num.parts, x.part()])}));
	const same = <T extends {num: Num}>(x: T): T => ({...x, num: {...x.num, id: "ac"}});
	// Every formula in totals holds at the same moment, so only the best one is worth showing
	return {ac: same(totals[0]).num, other: sometimes.map(same), worn: {armor, shield}};
}

// ---------------------------------------------------------------- attacks

const props = (i: Ent): string[] => (i.property || []).map((p: any) => String(p.uid ?? p).split("|")[0]);

/** Changes fighting styles and feats make to weapon attacks. Each is set by its own hand-written rule. */
export interface WeaponHooks {
	hit: ((i: Ent) => Part | null)[];
	damage: ((i: Ent, how: "one" | "two" | "thrown" | "ranged" | "offhand") => (Part & {when?: string}) | null)[];
	offhandMod: ((i: Ent) => boolean)[];
	notes: ((i: Ent) => Note | null)[];
	unarmed: {dice: string; src: Src; when?: string; type?: string}[];
	/** Added to the attack and damage of Unarmed Strikes, and to the DC of grapples and shoves. */
	fists: Part[];
	/** Another ability that may be used for attack and damage rolls. With `when`, only for some attacks, so it is listed apart. */
	ability: ((i: Ent | "unarmed") => {use: Ability; src: Src; when?: string} | null)[];
	/** A bigger damage die that may replace the weapon's own, such as a Monk's. */
	die: ((i: Ent) => {dice: string; src: Src} | null)[];
	/** Dice or a kind of damage that stand in the place of the weapon's own. */
	own: ((i: Ent) => {dice?: string; type?: string; src: Src} | null)[];
	/** Weapons a feature creates, such as Psychic Blades or a Thunder Gauntlet. */
	extra: Ent[];
	/** Dice on top of the weapon's own. Without `when` they come with every hit. */
	extras: ((i: Ent | "unarmed") => Extra | Extra[] | null)[];
}
export const newHooks = (): WeaponHooks => ({hit: [], damage: [], offhandMod: [], notes: [], unarmed: [], fists: [], ability: [], die: [], own: [], extra: [], extras: []});

export function attacks (b: Build, gear: GearItem[], hooks: WeaponHooks): Attack[] {
	const out: Attack[] = [];
	const seen = new Set<string>();
	const lights = gear.filter(g => isWeapon(g.ent) && props(g.ent!).includes("L")).reduce((n, g) => n + g.qty, 0);
	for (const g of [...hooks.extra.map(ent => ({ent, qty: 1})), ...gear]) {
		const i = g.ent;
		if (!i || !isWeapon(i) || seen.has(keyOf(i))) continue;
		seen.add(keyOf(i));
		const a = weapon(b, i, hooks, lights);
		// Magic ammunition helps the weapon that shoots it, one shot at a time, so it is said and never added
		const fits = String(i.ammoType ?? "").split("|")[0];
		if (fits) for (const x of gear) if (x.ent && ["A", "AF"].includes(typeOf(x.ent)) && x.ent.bonusWeapon && (String(x.ent.baseItem ?? "").split("|")[0] === fits || x.ent.name.toLowerCase().includes(fits))) a.notes.push({on: "attack", text: `${x.ent.bonusWeapon} to hit and to damage with ${called(x.ent)}`, from: srcOf(x.ent)});
		out.push(a);
	}
	out.push(unarmed(b, hooks));
	for (const a of out) {
		a.hit = b.tuned(`hit:${a.id}`, a.hit);
		a.damage = a.damage.map(d => ({...d, bonus: b.tuned(`damage:${a.id}`, d.bonus)}));
	}
	return out;
}

function weapon (b: Build, i: Ent, hooks: WeaponHooks, lights: number): Attack {
	const p = props(i);
	const ranged = typeOf(i) === "R";
	const from: Ability[] = p.includes("F") ? ["str", "dex"] : ranged ? ["dex"] : ["str"];
	const others = hooks.ability.map(h => h(i)).filter(x => x != null);
	from.push(...others.filter(x => !x.when).map(x => x.use));
	const ability = from.reduce((x, y) => (b.mod(y) > b.mod(x) ? y : x));
	const trained = b.knowsWeapon(i);
	const hit: Part[] = [b.modPart(ability)];
	if (trained) hit.push({label: "Proficiency Bonus", value: b.pb});
	for (const h of hooks.hit) { const x = h(i); if (x) hit.push(x); }
	const tuned = attunedTo(b, i);
	const magicHit = plusNow(b, i, i.bonusWeapon != null ? "bonusWeapon" : "bonusWeaponAttack"), magicDamage = plusNow(b, i, i.bonusWeapon != null ? "bonusWeapon" : "bonusWeaponDamage");
	if (magicHit) hit.push({label: bonusName(i), value: magicHit, src: srcOf(i)});

	const other = hooks.own.map(h => h(i)).filter(x => x != null).at(-1), type = other?.type ?? DAMAGE[i.dmgType];
	const extras = hooks.extras.flatMap(h => h(i) ?? []), twice = extras.find(e => e.instead && /\btwo hands\b/.test(e.when ?? "")), flying = extras.filter(e => e.when === "when thrown");
	const plenty = [i._more && tuned ? [i._more.dice, DAMAGE[i._more.type]].filter(Boolean).join(" ") : "", ...always(extras)].filter(Boolean).join(" + ") || undefined;
	const damage: Damage[] = [];
	const size = (d: string) => Number(/d(\d+)/.exec(d)?.[1] ?? 0) * Number(/^(\d+)d/.exec(d)?.[1] ?? 1);
	const bigger = hooks.die.map(h => h(i)).filter(x => x != null).sort((x, y) => size(y.dice) - size(x.dice))[0];
	const grown = (d: string) => (bigger && size(bigger.dice) > size(d) ? bigger.dice : d);
	const roll = /d/.test(i.dmg1);
	const line = (label: string, own: string, how: "one" | "two" | "thrown" | "ranged" | "offhand", only?: string) => {
		const more = how === "two" && twice ? always([...extras.filter(e => e.when || e.type !== twice.type), {...twice, when: undefined}]).join(" + ")
			: how === "thrown" && flying.length ? [plenty, ...always(flying.map(e => ({...e, when: undefined})))].filter(Boolean).join(" + ") : plenty;
		const dice = grown(other?.dice ?? own);
		const parts: Part[] = [];
		const mod = b.modPart(ability);
		// "you don't add your ability modifier to a fixed damage amount that doesn't use a roll"
		if (roll && (how !== "offhand" || mod.value < 0 || hooks.offhandMod.some(h => h(i)))) parts.push(mod);
		if (magicDamage) parts.push({label: bonusName(i), value: magicDamage, src: srcOf(i)});
		const later: {when: string; parts: Part[]}[] = [];
		for (const h of hooks.damage) {
			const x = h(i, how);
			if (!x) continue;
			if (x.when) later.push({when: x.when, parts: [x]});
			else parts.push(x);
		}
		damage.push({label, dice, bonus: sum(parts), type, more, ...(only && {when: only})});
		for (const l of later) damage.push({label, dice, bonus: sum([...parts, ...l.parts]), type, more, when: [only, l.when].filter(Boolean).join(", ")});
	};
	if (ranged) line(p.includes("T") ? "Thrown" : "Shot", i.dmg1, p.includes("T") ? "thrown" : "ranged");
	else {
		line(p.includes("2H") ? "Two hands" : "One hand", i.dmg1, p.includes("2H") ? "two" : "one");
		// A Lance needs two hands "unless mounted", so in the saddle it is a one-handed weapon
		const unless = (i.property || []).find((x: any) => /^2H/.test(x.uid ?? ""))?.note?.match(/^unless (.+)$/)?.[1];
		if (unless) line("One hand", i.dmg1, "one", `while ${unless}`);
		if (p.includes("V")) line("Two hands", i.dmg2, "two");
		if (p.includes("T")) line("Thrown", i.dmg1, "thrown");
	}
	if (p.includes("L") && lights > 1) line("Extra attack, second Light weapon", i.dmg1, "offhand");

	const notes: Note[] = [];
	if (p.includes("H")) {
		const a: Ability = ranged ? "dex" : "str";
		if (b.score(a) < 13) notes.push({on: "attack", text: `Disadvantage: Heavy needs ${a === "dex" ? "Dexterity" : "Strength"} 13`, from: {label: "Heavy", kind: "itemProperty", uid: "h|xphb"}});
	}
	if (!trained) notes.push({on: "attack", text: "You aren't proficient with this weapon", from: srcOf(i)});
	if (!tuned) notes.push({on: "attack", text: i._made ? "Attune to it to use its powers" : "Attune to it to use its magic", from: srcOf(i)});
	const keen = i.critThreshold && tuned && !b.notNow.get(keyOf(i))?.has("critThreshold") ? {critOn: Number(i.critThreshold)} : {};
	if (keen.critOn) notes.push({on: "attack", text: `Critical Hit on a roll of ${i.critThreshold} to 20`, from: srcOf(i)});
	for (const h of hooks.notes) { const x = h(i); if (x) notes.push(x); }
	for (const x of others) if (x.when && b.mod(x.use) > b.mod(ability)) notes.push({on: "attack", text: `${ABILITY_NAME[x.use]} instead ${x.when}: ${signed(sum(hit).value - b.mod(ability) + b.mod(x.use))} to hit, and ${signed(b.mod(x.use) - b.mod(ability))} damage`, from: x.src});

	// A weapon of the 2014 books has no mastery property written down. For a hero who has masteries it is the same weapon as the 2024 one
	const twin = i.mastery?.length || !b.masteries.length ? undefined : b.db.get("item", `${baseWeapon(i).split("|")[0]}|xphb`);
	const m = i.mastery?.[0] ?? twin?.mastery?.[0];
	let mastery: Attack["mastery"];
	if (m) {
		const [name, src] = String(m.uid ?? m).split("|");
		const rule = b.db.need("itemMastery", `${name}|${src}`);
		const text = textBits(rule.entries).map(x => x.text).join(" ");
		let n: FeatureNumber | undefined;
		if (/DC 8 plus the ability modifier used to make the attack roll and your Proficiency Bonus/.test(text)) n = {label: "Save DC", num: b.dc(ability)};
		if (/damage to that creature equal to the ability modifier you used/.test(text)) n = {label: "Damage", num: sum([b.modPart(ability)])};
		mastery = {name: rule.name, known: b.masteries.includes(baseWeapon(i)) || !!twin && b.masteries.includes(twin._uid), text, num: n};
	}
	return {
		id: keyOf(i), name: called(i), uid: keyOf(i), kind: ranged ? "ranged" : p.includes("T") ? "both" : "melee", ability, reach: ranged ? undefined : 5 + (p.includes("R") ? 5 : 0),
		range: i.range, hit: sum(hit), damage, extras: extras.filter(x => x.when && !(x === twice && p.includes("V")) && !(flying.includes(x) && p.includes("T"))), properties: (i.property || []).map((x: any) => `${propName(b, String(x.uid ?? x).split("|")[0])}${x.note ? ` (${x.note})` : ""}`), mastery, notes, trained, ...keen,
	};
}

/** Dice that come with every hit, as "1d6 Cold". */
const always = (l: Extra[]): string[] => l.filter(x => !x.when).map(x => `${x.dice} ${x.type}`);
const propName = (b: Build, abbr: string): string => {
	const e = b.db.get("itemProperty", `${abbr}|xphb`) ?? b.db.get("itemProperty", `${abbr}|phb`);
	return e ? plain(e.entries?.[0]?.name ?? e.name ?? abbr) : abbr;
};

function unarmed (b: Build, hooks: WeaponHooks): Attack {
	const src: Src = b.edition === "2014" ? {label: "Unarmed Strike"} : {label: "Unarmed Strike", kind: "variantrule", uid: "unarmed strike|xphb"};
	const others = hooks.ability.map(h => h("unarmed")).filter(x => x != null && !x.when).map(x => x!.use);
	const ability = (["str", ...others] as Ability[]).reduce((x, y) => (b.mod(y) > b.mod(x) ? y : x));
	const hit = sum([b.modPart(ability), {label: "Proficiency Bonus", value: b.pb}, ...hooks.fists]), more = hooks.fists.reduce((t, p) => t + p.value, 0);
	const damage: Damage[] = [];
	for (const u of hooks.unarmed) damage.push({label: "Hit", dice: u.dice, bonus: sum([b.modPart(ability), ...hooks.fists]), type: u.type ?? "Bludgeoning", when: u.when});
	if (!damage.length) damage.push({label: "Hit", dice: "", bonus: sum([{label: "Base", value: 1, src}, b.modPart(ability), ...hooks.fists]), type: "Bludgeoning"});
	const extras = hooks.extras.flatMap(h => h("unarmed") ?? []), top = always(extras).join(" + ");
	if (top) for (const d of damage) d.more = top;
	// 2014 has a contest where 2024 has a saving throw
	if (b.edition === "2014") {
		const wrestle: Src = {label: "Grapple", kind: "action", uid: "grapple|phb"};
		return {id: "unarmed", name: "Unarmed Strike", kind: "unarmed", ability, reach: 5, hit, damage, extras: extras.filter(x => x.when), properties: [], notes: [{on: "attack", text: "Or grapple or shove instead: your Strength (Athletics) check against the target's Strength (Athletics) or Dexterity (Acrobatics) check, whichever it chooses", from: wrestle}], trained: true};
	}
	return {id: "unarmed", name: "Unarmed Strike", kind: "unarmed", ability, reach: 5, hit, damage, extras: extras.filter(x => x.when), properties: [], notes: [{on: "attack", text: `Or grapple or shove instead: the target saves against DC ${b.dc(b.flags.has("grapple with other ability") ? ability : "str").value + more}`, from: src}], trained: true};
}

export const damageText = (d: Damage): string => `${d.dice}${d.dice ? (d.bonus.value ? ` ${signed(d.bonus.value).replace(/^([+−])/, "$1 ")}` : "") : Math.max(0, d.bonus.value)}`;
export {num};
