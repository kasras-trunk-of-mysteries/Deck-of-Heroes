// Resolves `_copy` and `_versions` in the rules data.
// Follows the behaviour of 5etools' DataUtil.generic (MIT licence, (c) TheGiddyLimit and contributors).
// tests/loader-parity.test.ts compares the result with 5etools' own code, entry by entry.

import {ALL_ENTRIES, creatureMod, fillBlanks, PRESERVE_ONLY_CREATURE, useTemplates} from "./creatures.ts";

export type Ent = Record<string, any>;

export const clone = <T>(v: T): T => (v === undefined ? v : structuredClone(v));

/** Fields that belong to the printed original, and are only inherited when the copy asks for them. */
const PRESERVE_ONLY = new Set([
	"page", "otherSources", "referenceSources", "srd", "srd52", "basicRules", "basicRules2024", "reprintedAs",
	"hasFluff", "hasFluffImages", "hasToken", "tokenCredit", "tokenCustom", "foundryTokenScale", "altArt", "_versions",
]);
const PRESERVE_ONLY_ITEM = new Set(["lootTables", "tier"]);
const ITEM_KINDS = new Set(["item", "itemGroup", "magicvariant"]);

const low = (v: unknown) => String(v ?? "").toLowerCase().trim();

/** The identity of an entry within its kind. */
export function identity (kind: string, e: Ent): string {
	switch (kind) {
		case "subclass": return [e.shortName || e.name, e.className, e.classSource, e.source].map(low).join("|");
		case "classFeature": return [e.name, e.className, e.classSource, e.level, e.source].map(low).join("|");
		case "subclassFeature": return [e.name, e.className, e.classSource, e.subclassShortName, e.subclassSource, e.level, e.source].map(low).join("|");
		case "subrace": return [e.name, e.source, e.raceName, e.raceSource].map(low).join("|");
		case "deity": return [e.name, e.pantheon, e.source].map(low).join("|");
		case "card": return [e.name, e.set, e.source].map(low).join("|");
		// Many tables of one book share a name such as "Random Encounters"
		case "table": return [e.name, e.source, ...(e._nth ? [String(e._nth)] : [])].map(low).join("|");
		case "itemType":
		case "itemProperty": return [e.abbreviation, e.source].map(low).join("|");
		default: return [e.name, e.source ?? e.inherits?.source].map(low).join("|");
	}
}

/** Splits text into plain runs and `{@tag ...}` runs, so edits to prose never touch a tag. */
export function splitByTags (str: string): string[] {
	const out: string[] = [];
	let depth = 0;
	let cur = "";
	for (let i = 0; i < str.length; ++i) {
		const c = str[i];
		if (c === "{" && (str[i + 1] === "@" || str[i + 1] === "=")) {
			if (depth++ === 0) { if (cur) out.push(cur); cur = ""; }
			cur += c;
		} else if (c === "}") {
			cur += c;
			if (depth !== 0 && --depth === 0) { out.push(cur); cur = ""; }
		} else cur += c;
	}
	if (cur) out.push(cur);
	return out;
}

export function mapStrings (v: any, fn: (s: string) => string): any {
	if (typeof v === "string") return fn(v);
	if (Array.isArray(v)) return v.map(x => mapStrings(x, fn));
	if (v && typeof v === "object") {
		for (const k of Object.keys(v)) v[k] = mapStrings(v[k], fn);
		return v;
	}
	return v;
}

const getAt = (o: any, path: string[]) => path.reduce((a, k) => a?.[k], o);
const setAt = (o: any, path: string[], val: unknown) => {
	let cur = o;
	for (const k of path.slice(0, -1)) cur = (cur[k] ??= {});
	cur[path.at(-1)!] = val;
};
const deleteAt = (o: any, path: string[]) => {
	const parent = getAt(o, path.slice(0, -1));
	if (parent) delete parent[path.at(-1)!];
};
const asArray = (v: any): any[] => (Array.isArray(v) ? v : [v]);
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

function applyMod (to: Ent, prop: string, mod: any, where: string): void {
	const path = prop.split(".");
	if (mod === "remove") return deleteAt(to, path);
	if (typeof mod === "string") throw new Error(`${where}: unknown edit "${mod}"`);

	if (creatureMod(to, prop === "_" ? null : path, mod, where)) return;
	const existing = getAt(to, path);
	const items = mod.items === undefined ? [] : asArray(mod.items);

	const replace = (mustExist: boolean): boolean => {
		if (!existing) {
			if (mustExist) throw new Error(`${where}: no "${prop}" to edit`);
			return false;
		}
		let ix: number;
		if (mod.replace?.regex) {
			const re = new RegExp(mod.replace.regex, mod.replace.flags || "");
			ix = existing.findIndex((it: any) => (it.name ? re.test(it.name) : typeof it === "string" ? re.test(it) : false));
		} else if (mod.replace?.index != null) ix = mod.replace.index;
		else ix = existing.findIndex((it: any) => (it.name ? it.name === mod.replace : it === mod.replace));
		if (ix < 0) {
			if (mustExist) throw new Error(`${where}: "${JSON.stringify(mod.replace)}" not found in "${prop}"`);
			return false;
		}
		existing.splice(ix, 1, ...items);
		return true;
	};
	const append = () => setAt(to, path, existing ? existing.concat(items) : items);
	const editText = (str: string) => {
		const re = new RegExp(mod.replace, `g${mod.flags || ""}`);
		if (mod.tagInsensitive) return str.replace(re, mod.with);
		return splitByTags(str).map(p => (p.startsWith("{@") ? p : p.replace(re, mod.with))).join("");
	};

	switch (mod.mode) {
		case "appendStr": return setAt(to, path, existing ? `${existing}${mod.joiner || ""}${mod.str}` : mod.str);
		case "replaceName":
			for (const e of existing || []) if (e.name) e.name = editText(e.name);
			return;
		case "replaceTxt": {
			if (!existing) return;
			const props: (string | null)[] = mod.props || [null, "entries", "headerEntries", "footerEntries"];
			const next = props.includes(null) ? existing.map((it: any) => (typeof it === "string" ? editText(it) : it)) : existing;
			for (const e of next) for (const p of props) if (p != null && e?.[p]) e[p] = mapStrings(e[p], editText);
			return setAt(to, path, next);
		}
		case "prependArr": return setAt(to, path, existing ? items.concat(existing) : items);
		case "appendArr": return append();
		case "appendIfNotExistsArr": return setAt(to, path, existing ? existing.concat(items.filter(it => !existing.some((x: any) => same(it, x)))) : items);
		case "replaceArr": replace(true); return;
		case "replaceOrAppendArr": if (!replace(false)) append(); return;
		case "insertArr":
			if (!existing) throw new Error(`${where}: no "${prop}" to insert into`);
			existing.splice(mod.index === -1 ? existing.length : mod.index, 0, ...items);
			return;
		case "removeArr": {
			if (!mod.names && !mod.items) throw new Error(`${where}: nothing named to remove from "${prop}"`);
			for (const name of mod.names ? asArray(mod.names) : items) {
				const ix = existing.findIndex((it: any) => (mod.names ? it.name === name : it === name));
				if (ix >= 0) existing.splice(ix, 1);
				else if (!mod.force) throw new Error(`${where}: "${name}" not found in "${prop}"`);
			}
			return;
		}
		case "renameArr":
			for (const r of asArray(mod.renames)) {
				const e = existing?.find((x: any) => x?.name === r.rename);
				if (!e) throw new Error(`${where}: "${r.rename}" not found in "${prop}"`);
				e.name = r.with;
			}
			return;
		case "setProp": return setAt(to, [...(prop === "*" || prop === "_" ? [] : path), ...(mod.prop ? mod.prop.split(".") : [])], clone(mod.value));
		case "scalarAddProp":
		case "scalarMultProp": {
			if (!existing) return;
			for (const k of mod.prop === "*" ? Object.keys(existing) : [mod.prop]) {
				let n = mod.mode === "scalarAddProp" ? Number(existing[k]) + mod.scalar : Number(existing[k]) * mod.scalar;
				if (mod.floor) n = Math.floor(n);
				existing[k] = typeof existing[k] === "string" ? `${n >= 0 ? "+" : ""}${n}` : n;
			}
			return;
		}
		default: throw new Error(`${where}: unknown edit mode "${mod.mode}"`);
	}
}

/** Fills `to` from `from`, then applies `to._copy._mod`. Mutates and returns `to`. */
export function applyCopy (kind: string, from: Ent, to: Ent, templates: Ent[] = []): Ent {
	const meta = to._copy || {};
	const own = new Set(Object.keys(to));
	const roots = meta._templates?.length ? useTemplates(to, templates) : [];
	const base = clone(from);
	const keep = meta._preserve || {};

	for (const k of Object.keys(base)) {
		if (to[k] === null) { delete to[k]; continue; }
		if (to[k] !== undefined) continue;
		if ((PRESERVE_ONLY.has(k) || (ITEM_KINDS.has(kind) && PRESERVE_ONLY_ITEM.has(k)) || (kind === "creature" && PRESERVE_ONLY_CREATURE.has(k))) && !keep["*"] && !keep[k]) continue;
		to[k] = base[k];
	}

	for (const r of roots) for (const [k, v] of Object.entries(r)) if (!own.has(k)) to[k] = v;

	if (meta._mod) {
		const where = `${kind} ${to.name} (${to.source})`;
		const mods = kind === "creature" ? fillBlanks(clone(meta._mod), to) : mapStrings(clone(meta._mod), s => s.replace(/<\$name\$>/g, () => to.name));
		// Catch-all edits run last, as in 5etools
		const rank = (p: string) => ["_", "*"].indexOf(p);
		for (const prop of Object.keys(mods).sort((a, b) => rank(a) - rank(b))) {
			for (const p of prop === "*" && kind === "creature" ? ALL_ENTRIES : [prop]) for (const m of asArray(mods[prop])) applyMod(to, p, m, where);
		}
	}
	delete to._copy;
	to._isCopy = true;
	return to;
}

/** Resolves every `_copy` in `list`, in place. `pool` is where originals are looked up (defaults to the list). */
export function resolveCopies (kind: string, list: Ent[], pool: Ent[] = list, templates: Ent[] = []): void {
	const index = new Map<string, Ent>();
	for (const e of pool) {
		const id = identity(kind, e);
		if (!index.has(id)) index.set(id, e);
	}
	const resolve = (e: Ent, trail: Set<Ent>) => {
		if (!e._copy) return;
		if (trail.has(e)) throw new Error(`${kind} ${e.name} (${e.source}) copies itself`);
		trail.add(e);
		const parent = index.get(identity(kind, e._copy));
		if (!parent) throw new Error(`${kind} ${e.name} (${e.source}): original "${identity(kind, e._copy)}" not found`);
		resolve(parent, trail);
		applyCopy(kind, parent, e, templates);
	};
	for (const e of list) resolve(e, new Set());
}

/** Expands `_versions` (lineages, feat variants) into full entries. The parent itself is not included. */
export function getVersions (kind: string, parent: Ent, templates: Ent[] = []): Ent[] {
	const toCopyShape = (e: Ent) => {
		e._copy = {_mod: e._mod, _templates: e._templates, _preserve: e._preserve || {"*": true}};
		delete e._mod;
		delete e._preserve;
		return e;
	};
	const raw: Ent[] = (parent._versions || []).flatMap((ver: Ent) => {
		if (!ver._abstract || !ver._implementations?.length) return [toCopyShape(clone(ver))];
		return ver._implementations.map((impl: Ent) => {
			const {_variables: vars, ...rest} = clone(impl);
			let tpl = toCopyShape(clone(ver._abstract));
			if (vars) tpl = mapStrings(tpl, s => s.replace(/\{\{([^}]+)\}\}/g, (_, k) => vars[k]));
			return Object.assign(tpl, rest);
		});
	});

	return raw.map(ver => {
		const base = clone(parent);
		for (const k of ["_versions", "hasToken", "hasFluff", "hasFluffImages"]) delete base[k];
		for (const k of ["additionalSources", "otherSources", "referenceSources"]) {
			if (base[k]?.length) base[k] = base[k].filter((s: any) => s.source !== ver.source);
			if (!base[k]?.length) delete base[k];
		}
		applyCopy(kind, base, ver, templates);
		ver._versionBase = {name: parent.name, source: parent.source};
		return ver;
	});
}
