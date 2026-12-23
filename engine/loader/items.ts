// Builds specific magic items ("+1 Longsword") from generic variants and base items.
// Follows 5etools' Renderer.item._createSpecificVariants (MIT licence, (c) TheGiddyLimit and contributors).
import {clone, mapStrings, type Ent} from "./copy.ts";

const isEditionMatch = (base: Ent, variant: Ent): boolean => {
	if ((base.edition ?? null) === (variant.edition ?? null)) return true;
	if (base.edition === "classic") return false;
	if (base.edition == null) return true;
	return variant.edition !== "classic";
};

function valueMatches (have: any, want: any, every: boolean): boolean {
	if (Array.isArray(want)) return Array.isArray(have) ? have.some(x => want.includes(x)) : want.includes(have);
	if (want && typeof want === "object") return matches(have, want, every);
	return Array.isArray(have) ? have.some(x => x === want) : want === have;
}
function matches (item: any, want: any, every: boolean): boolean {
	if (item == null || want == null) return false;
	for (const k in want) {
		const ok = valueMatches(item[k], want[k], every);
		if (every && !ok) return false;
		if (!every && ok) return true;
	}
	return every;
}

const NOT_ON_SELF = new Set(["entries", "propertyAdd", "propertyRemove", "namePrefix", "nameSuffix"]);

/** A generic variant ("+1 Weapon") shows the properties it hands down. */
export function selfInherit (variant: Ent): void {
	const inh = variant.inherits;
	for (const [k, v] of Object.entries<any>(inh)) {
		if (NOT_ON_SELF.has(k)) continue;
		if (v == null) delete variant[k];
		else if (Array.isArray(variant[k]) && Array.isArray(v)) variant[k] = variant[k].concat(clone(v));
		else variant[k] = clone(v);
	}
	if (!variant.entries && inh.entries) variant.entries = mapStrings(clone(inh.entries), s => fillProps(s, inh));
	if (inh.propertyAdd) variant.property = [...(variant.property || []), ...inh.propertyAdd];
}

const DAMAGE: Record<string, string> = {
	A: "Acid", B: "Bludgeoning", C: "Cold", F: "Fire", O: "Force", L: "Lightning", N: "Necrotic",
	P: "Piercing", I: "Poison", Y: "Psychic", R: "Radiant", S: "Slashing", T: "Thunder",
};

/** Fills `{=bonusWeapon}`-style blanks in variant text. */
function fillProps (s: string, props: Ent): string {
	return s.replace(/\{=([^}]+)\}/g, (_, expr: string) => {
		const [prop, mods = ""] = expr.split("/");
		if (props[prop] == null) {
			if (!mods) return String(props[prop]);
			throw new Error(`Variant text uses "${prop}", which has no value`);
		}
		let txt = String(props[prop]);
		for (const m of mods) {
			if (m === "a") txt = /^[aeiou]/i.test(txt) ? "an" : "a";
			else if (m === "l") txt = txt.toLowerCase();
			else if (m === "t") txt = txt.replace(/\b[a-z]/g, c => c.toUpperCase());
			else if (m === "u") txt = txt.toUpperCase();
			else throw new Error(`Variant text uses unknown code "${m}"`);
		}
		return txt;
	});
}
const VRI = ["vulnerable", "resist", "immune"];

const uidOf = (p: any) => p?.uid || p;

function createVariant (base: Ent, variant: Ent): Ent {
	const inh = variant.inherits;
	const out = clone(base);
	for (const k of ["_isBase", "value", "srd", "srd52", "basicRules", "basicRules2024", "page", "reprintedAs", "referenceSources", "hasFluff", "hasFluffImages"]) delete out[k];
	out._baseName = base.name;
	out._baseSource = base.source;
	out._variantName = variant.name;
	out.baseItem = `${base.name}|${base.source}`.toLowerCase();
	out.genericVariant = {name: variant.name, source: variant.source ?? inh.source};

	const blanks = {...inh, baseName: base.name, dmgType: base.dmgType ? DAMAGE[base.dmgType] : null};

	const keys = Object.keys(inh).sort((a, b) => Number(b.includes("Remove")) - Number(a.includes("Remove")));
	for (const k of keys) {
		const val = clone(inh[k]);
		switch (k) {
			case "namePrefix": out.name = `${val}${out.name}`; break;
			case "nameSuffix": out.name = `${out.name}${val}`; break;
			case "nameRemove": out.name = out.name.split(val).join(""); break;
			case "entries": out.entries = [...mapStrings(val, s => fillProps(s, blanks)), ...(out.entries || [])]; break;
			case "vulnerable": case "resist": case "immune": break;
			case "conditionImmune": out[k] = [...new Set([...(out[k] || []), ...val])]; break;
			case "weightExpression":
			case "valueExpression": {
				let known = true;
				const expr = String(val).replace(/\[\[([^\]]+)]]/g, (_, p: string) => {
					const path = p.split(".");
					const src = path[0] === "baseItem" ? base : out;
					const n = (path[0] === "baseItem" || path[0] === "item" ? path.slice(1) : path).reduce((a: any, s) => a?.[s], src);
					if (n == null) known = false;
					return String(n);
				});
				// No price or weight in the book means none here either
				if (known) out[k === "weightExpression" ? "weight" : "value"] = evalArithmetic(expr);
				break;
			}
			case "barding": out.bardingType = base.type; break;
			case "propertyAdd": out.property = [...(out.property || []), ...val.filter((p: any) => !(out.property || []).some((q: any) => uidOf(q) === uidOf(p)))]; break;
			case "propertyRemove":
				if (out.property) {
					out.property = out.property.filter((p: any) => !val.includes(uidOf(p)));
					if (!out.property.length) delete out.property;
				}
				break;
			default: out[k] = val;
		}
	}

	// A damage type belongs to one of the three lists only; the variant wins over the base item
	for (const k of VRI) {
		if (inh[k] === undefined) continue;
		if (inh[k] === null) { delete out[k]; continue; }
		for (const other of VRI) if (other !== k && out[other]) out[other] = out[other].filter((x: any) => !inh[k].includes(x));
	}
	for (const k of VRI) if (inh[k]) out[k] = [...new Set([...(out[k] || []), ...inh[k]])];
	for (const k of VRI) if (out[k] && !out[k].length) delete out[k];
	return out;
}

/** Plain + - * / with brackets. Weight and price formulas in the data use nothing else. */
export function evalArithmetic (expr: string): number {
	const t = expr.replace(/\s+/g, "").match(/\d*\.?\d+|[-+*/()]/g) || [];
	let i = 0;
	const atom = (): number => {
		if (t[i] === "(") { i++; const v = sum(); if (t[i++] !== ")") throw new Error(`Bad formula "${expr}"`); return v; }
		if (t[i] === "-") { i++; return -atom(); }
		const n = Number(t[i++]);
		if (Number.isNaN(n)) throw new Error(`Bad formula "${expr}"`);
		return n;
	};
	const product = (): number => { let v = atom(); while (t[i] === "*" || t[i] === "/") v = t[i++] === "*" ? v * atom() : v / atom(); return v; };
	const sum = (): number => { let v = product(); while (t[i] === "+" || t[i] === "-") v = t[i++] === "+" ? v + product() : v - product(); return v; };
	const v = sum();
	if (i !== t.length) throw new Error(`Bad formula "${expr}"`);
	return v;
}

export function createVariants (baseItems: Ent[], variants: Ent[]): Ent[] {
	const out: Ent[] = [];
	for (const base of baseItems) {
		if (base.packContents) continue;
		for (const v of variants) {
			if (!isEditionMatch(base, v)) continue;
			if (!v.requires.some((r: any) => matches(base, r, true))) continue;
			if (matches(base, v.excludes, false)) continue;
			out.push(createVariant(base, v));
		}
	}
	return out;
}
