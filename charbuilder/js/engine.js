// Rules engine: turns a saved character (choices only) into a fully derived state.
// Pure with respect to the DOM. Uses the Database from data.js.
import {ABILS, SKILLS, SKILL_LIST, ALL_TOOLS, ARTISAN_TOOLS, INSTRUMENTS, GAMING_SETS, mod, pbForLevel, uid, entUid, parseRef, stripTags, hdAverage, cap} from "./util.js";
import {applyEffects, featureCountsFor} from "./effects.js";

export const SCHEMA = 1;

export function newCharacter () {
	return {
		schema: SCHEMA,
		id: `c${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`,
		name: "New Character", player: "", alignment: "", notes: "", appearance: "",
		abilityMethod: "pointbuy",
		baseScores: {str: 8, dex: 8, con: 8, int: 8, wis: 8, cha: 8},
		species: null, background: null,
		levels: [],            // [{cls:{name,source}, hp:null|number}] in the order levels were taken
		subclasses: {},        // classUid -> {name, source}
		choices: {},           // choiceId -> array of values
		spells: {},            // casterKey -> {cantrips:[], known:[], prepared:[], book:[], arcanum:{}}
		inventory: [],         // [{name, source, qty, equipped, attuned, notes}]
		currency: {cp: 0, sp: 0, ep: 0, gp: 0, pp: 0},
		hpMethod: "average",
		flags: {tceOrigin: false, optionalClassFeatures: false},
		overrides: {
			abilityBonus: {str: 0, dex: 0, con: 0, int: 0, wis: 0, cha: 0},
			skillProf: [], skillExpert: [], saves: [], armor: [], weapons: [], tools: [], languages: [],
			acBonus: 0, hpBonus: 0, hpPerLevel: 0, speedBonus: 0, initBonus: 0, saveBonus: 0,
			resist: [], features: "",
		},
		created: Date.now(), updated: Date.now(),
	};
}

/** Bring older/partial saved characters up to the current shape. */
export function migrate (c) {
	const base = newCharacter();
	const out = {...base, ...c};
	out.overrides = {...base.overrides, ...(c.overrides || {}), abilityBonus: {...base.overrides.abilityBonus, ...(c.overrides?.abilityBonus || {})}};
	out.flags = {...base.flags, ...(c.flags || {})};
	out.currency = {...base.currency, ...(c.currency || {})};
	return out;
}

// ---------------------------------------------------------------------------------------------

const PROF_LABEL = {skill: "Skill", tool: "Tool", lang: "Language", weapon: "Weapon", armor: "Armor", save: "Saving throw", expertise: "Expertise"};

class Ctx {
	constructor (char, db) {
		this.char = char; this.db = db;
		this.choices = []; this.choiceMap = new Map();
		this.features = []; this.feats = []; this.optFeatures = [];
		this.warnings = []; this.notes = [];
		this.ability = {}; for (const a of ABILS) this.ability[a] = {base: char.baseScores?.[a] ?? 10, bonuses: [], max: 20};
		this.profs = {save: new Map(), skill: new Map(), tool: new Map(), lang: new Map(), weapon: new Map(), armor: new Map()};
		this.expertise = new Map(); // skill/tool -> source
		this.resist = new Map(); this.immune = new Map(); this.vulnerable = new Map(); this.condImmune = new Map();
		this.senses = {}; this.speed = {}; this.size = null; this.creatureType = null;
		this.extraSpells = []; // {spell, from, type, uses, ability, casterKey?}
		this.casters = new Map();
		this.mods = {ac: [], acFormulas: [], hpPerLevel: [], hpFlat: [], speed: [], init: [], saves: [], passive: [], attack: [], damage: [], skillBonus: [], checkHalfPb: [], dexCapMedium: 2};
		this.classLevels = [];
		this.totalLevel = (char.levels || []).length;
	}

	val (id) { return Array.isArray(this.char.choices?.[id]) ? this.char.choices[id] : (this.char.choices?.[id] != null ? [this.char.choices[id]] : []); }

	/** Register a choice; returns the currently selected values (only those that are valid options). */
	choice (spec) {
		const c = {count: 1, section: "other", type: "multi", ...spec};
		const raw = this.val(c.id);
		const valid = new Set(c.options.filter(o => !o.invalid).map(o => o.v));
		c.value = raw.filter(v => valid.has(v)).slice(0, c.count);
		c.stale = raw.filter(v => !valid.has(v));
		c.pending = c.value.length < Math.min(c.count, c.options.filter(o => !o.disabled).length);
		if (this.choiceMap.has(c.id)) return this.choiceMap.get(c.id).value; // defensive: same id twice
		this.choices.push(c); this.choiceMap.set(c.id, c);
		return c.value;
	}

	grant (kind, name, from) {
		const key = String(name).toLowerCase().trim();
		if (!key) return;
		if (!this.profs[kind].has(key)) this.profs[kind].set(key, from);
	}
	addAbility (abil, amount, from) { this.ability[abil].bonuses.push({amount, from}); }
	abilityScore (a) {
		const v = Math.min(30, this.ability[a].base + this.ability[a].bonuses.reduce((s, b) => s + b.amount, 0) + (this.char.overrides?.abilityBonus?.[a] || 0));
		const st = this.itemStatic?.[a];
		return st && st.value > v ? st.value : v;
	}
	abilityMod (a) { return mod(this.abilityScore(a)); }
	feature (f) { this.features.push(f); }
	hasFeature (name) { const n = name.toLowerCase(); return this.features.some(f => f.name.toLowerCase() === n || f._nested?.includes(n)); }
	classLevel (className) { return this.classLevels.filter(c => c.cls.name.toLowerCase() === String(className).toLowerCase()).reduce((s, c) => s + c.level, 0); }
}

// ---------------------------------------------------------------------------------------------
// Proficiency blocks (skillProficiencies, toolProficiencies, languageProficiencies, weaponProficiencies, armorProficiencies,
// savingThrowProficiencies, expertise)

function optionsFor (ctx, kind, key) {
	const db = ctx.db;
	if (kind === "skill") return SKILL_LIST;
	if (kind === "save") return ABILS;
	if (kind === "armor") return ["light", "medium", "heavy", "shield"];
	if (kind === "lang") {
		if (key === "anyStandard") return db.standardLanguages();
		if (key === "anyExotic") return db.exoticLanguages();
		return db.allLanguageNames();
	}
	if (kind === "tool") {
		if (key === "anyArtisansTool") return ARTISAN_TOOLS;
		if (key === "anyMusicalInstrument") return INSTRUMENTS;
		if (key === "anyGamingSet") return GAMING_SETS;
		return ALL_TOOLS;
	}
	if (kind === "weapon") return [...new Set(db.items.filter(i => i._isBaseItem && i.weapon).map(i => i.name.toLowerCase()))].sort();
	return [];
}

function cleanProfName (k) { return stripTags(k.split("|")[0]).toLowerCase(); }

function profOptions (ctx, kind, list, id) {
	const cur = new Set(ctx.val(id));
	const map = kind === "expertise" ? ctx.expertise : ctx.profs[kind];
	for (const x of cur) if (map?.has(x) && list.includes(x)) ctx.warnings.push(`${cap(x)} is already granted by ${map.get(x)}; pick a different option`);
	return list.map(x => {
		const had = map?.has(x) && !cur.has(x);
		return {v: x, label: cap(x), disabled: had, note: had ? `already from ${map.get(x)}` : ""};
	});
}

function applyProfBlocks (ctx, owner, kind, arr, {label, section}) {
	if (!arr?.length) return;
	let block = arr[0];
	if (arr.length > 1) {
		const opts = arr.map((b, i) => ({v: String(i), label: describeProfBlock(b, kind)}));
		const sel = ctx.choice({id: `${owner}:${kind}:alt`, label: `${label}: ${PROF_LABEL[kind]} option`, section, type: "select", options: opts, count: 1});
		block = arr[Number(sel[0] ?? 0)] || arr[0];
	}
	if (typeof block !== "object") return;
	let n = 0;
	for (const [k, v] of Object.entries(block)) {
		if (k === "choose") {
			const chooses = Array.isArray(v) ? v : [v];
			for (const ch of chooses) {
				let from = ch.from || [];
				if (ch.fromFilter) from = ctx.db.filterItems(ch.fromFilter).map(i => i.name.toLowerCase());
				from = from.map(x => typeof x === "string" ? cleanProfName(x) : null).filter(Boolean);
				// expand "anySkill" style tokens
				from = from.flatMap(x => x === "anyskill" ? SKILL_LIST : [x]);
				const id = `${owner}:${kind}:c${n++}`;
				const sel = ctx.choice({id, label: `${label}: choose ${ch.count || 1} ${(PROF_LABEL[kind] || "expertise").toLowerCase()}${(ch.count || 1) > 1 ? "s" : ""}`, section, kind, options: profOptions(ctx, kind, from, id), count: ch.count || 1});
				for (const s of sel) grantOrExpert(ctx, kind, s, label);
			}
		} else if (typeof v === "number" && /^any/.test(k)) {
			const id = `${owner}:${kind}:${k}`;
			let from = optionsFor(ctx, kind, k);
			if (k === "anyProficientSkill") from = [...ctx.profs.skill.keys()];
			if (k === "anyProficientTool") from = [...ctx.profs.tool.keys()];
			const what = k === "anyProficientSkill" ? "proficient skill" : k === "anyProficientTool" ? "proficient tool" : k === "anyStandard" ? "standard language" : k === "anyExotic" ? "exotic language" : k === "anyArtisansTool" ? "artisan's tool" : k === "anyMusicalInstrument" ? "musical instrument" : k === "anyGamingSet" ? "gaming set" : PROF_LABEL[kind].toLowerCase();
			const sel = ctx.choice({id, label: `${label}: choose ${v} ${what}${v > 1 ? "s" : ""}`, section, kind, options: profOptions(ctx, kind === "expertise" ? "expertise" : kind, from, id), count: v});
			for (const s of sel) grantOrExpert(ctx, kind, s, label);
		} else if (v === true) {
			grantOrExpert(ctx, kind, cleanProfName(k), label);
		} else if (k === "other" || k === "otherOptions") {
			ctx.notes.push(`${label}: ${PROF_LABEL[kind]} (see description)`);
		}
	}
}

function grantOrExpert (ctx, kind, name, from) {
	if (kind === "expertise") {
		ctx.expertise.set(name, from);
		if (ALL_TOOLS.includes(name) || name.includes("tools")) ctx.grant("tool", name, from); else ctx.grant("skill", name, from);
		return;
	}
	ctx.grant(kind, name, from);
}

function describeProfBlock (b, kind) {
	if (typeof b !== "object") return String(b);
	return Object.entries(b).map(([k, v]) => {
		if (k === "choose") return `choose ${(v.count || 1)} from ${(v.from || []).map(cleanProfName).join(", ") || "list"}`;
		if (typeof v === "number") return `${v} × ${k.replace(/^any/, "any ")}`;
		return cleanProfName(k);
	}).join(", ");
}

// "skillToolLanguageProficiencies": [{choose:[{from:["anySkill","anyTool","anyLanguage"], count:2}]}]
function applySkillToolLang (ctx, owner, arr, {label, section}) {
	if (!arr?.length) return;
	const block = arr[0];
	let n = 0;
	for (const ch of (block.choose || [])) {
		const opts = [];
		for (const f of ch.from || []) {
			if (f === "anySkill") SKILL_LIST.forEach(s => opts.push({v: `skill:${s}`, label: `Skill: ${cap(s)}`}));
			else if (f === "anyTool") ALL_TOOLS.forEach(s => opts.push({v: `tool:${s}`, label: `Tool: ${cap(s)}`}));
			else if (f === "anyLanguage") ctx.db.allLanguageNames().forEach(s => opts.push({v: `lang:${s.toLowerCase()}`, label: `Language: ${s}`}));
			else if (f === "anyArtisansTool") ARTISAN_TOOLS.forEach(s => opts.push({v: `tool:${s}`, label: `Tool: ${cap(s)}`}));
		}
		const sel = ctx.choice({id: `${owner}:stl:${n++}`, label: `${label}: choose ${ch.count || 1} skill/tool/language`, section, options: opts, count: ch.count || 1});
		for (const s of sel) { const [kind, name] = s.split(":"); ctx.grant(kind, name, label); }
	}
	for (const [k, v] of Object.entries(block)) {
		if (v === true) ctx.grant("skill", cleanProfName(k), label);
	}
}

// ---------------------------------------------------------------------------------------------
// Ability score blocks

/** Ability options for an increase: an option is unavailable if it would push the score above its maximum. */
function abilOpts (ctx, from, amount, id, extra = () => ({})) {
	const cur = ctx.val(id);
	return from.map(a => {
		const over = ctx.abilityScore(a) + amount > ctx.ability[a].max && !cur.includes(a);
		return {v: a, label: a.toUpperCase(), note: over ? `already ${ctx.abilityScore(a)}` : "", disabled: over, ...extra(a)};
	});
}

function describeAbilityBlock (b) {
	if (b.choose?.weighted) return `${b.choose.weighted.weights.map(w => `+${w}`).join(" / ")} among ${b.choose.weighted.from.map(a => a.toUpperCase()).join(", ")}`;
	const parts = [];
	for (const a of ABILS) if (b[a]) parts.push(`${a.toUpperCase()} ${b[a] > 0 ? "+" : ""}${b[a]}`);
	if (b.choose) parts.push(`+${b.choose.amount || 1} to ${b.choose.count || 1} of ${(b.choose.from || ABILS).map(a => a.toUpperCase()).join(", ")}`);
	return parts.join(", ") || "none";
}

function applyAbilityBlocks (ctx, owner, arr, {label, section, tceCustomize = false}) {
	if (!arr?.length) return [];
	let block = arr[0];
	if (arr.length > 1) {
		const opts = arr.map((b, i) => ({v: String(i), label: describeAbilityBlock(b)}));
		const sel = ctx.choice({id: `${owner}:abil:alt`, label: `${label}: ability score increase`, section, type: "select", options: opts, count: 1});
		block = arr[Number(sel[0] ?? 0)] || arr[0];
	}
	const touched = [];
	if (tceCustomize) {
		// Tasha's "Customizing Your Origin": move each fixed bonus to any ability
		const fixed = ABILS.filter(a => block[a] > 0).map(a => block[a]).sort((x, y) => y - x);
		if (block.choose) for (let i = 0; i < (block.choose.count || 1); i++) fixed.push(block.choose.amount || 1);
		const used = [];
		fixed.forEach((amt, i) => {
			const id = `${owner}:abil:tce${i}`;
			const cur = ctx.val(id)[0];
			const sel = ctx.choice({id, label: `${label}: +${amt} to (customized origin)`, section, kind: "ability", type: "select",
				options: ABILS.map(a => ({v: a, label: a.toUpperCase(), disabled: used.includes(a), invalid: used.includes(a)})), count: 1});
			if (sel[0]) { ctx.addAbility(sel[0], amt, label); used.push(sel[0]); touched.push(sel[0]); }
		});
		return touched;
	}
	for (const a of ABILS) if (typeof block[a] === "number") { ctx.addAbility(a, block[a], label); touched.push(a); }
	if (block.choose?.weighted) {
		const {from, weights} = block.choose.weighted;
		const used = [];
		weights.forEach((w, i) => {
			const id = `${owner}:abil:w${i}`;
			const cur = ctx.val(id)[0];
			const sel = ctx.choice({id, label: `${label}: +${w} to`, section, kind: "ability", type: "select",
				options: from.map(a => ({v: a, label: a.toUpperCase(), disabled: used.includes(a), invalid: used.includes(a)})), count: 1});
			if (sel[0]) { ctx.addAbility(sel[0], w, label); used.push(sel[0]); touched.push(sel[0]); }
		});
	} else if (block.choose) {
		const {from = ABILS, count = 1, amount = 1} = block.choose;
		const cid = `${owner}:abil:choose`;
		const sel = ctx.choice({id: cid, label: `${label}: +${amount} to ${count} abilit${count > 1 ? "ies" : "y"}`, section, kind: "ability",
			options: abilOpts(ctx, from, amount, cid), count});
		for (const a of sel) { ctx.addAbility(a, amount, label); touched.push(a); }
	}
	if (block.max) for (const a of ABILS) ctx.ability[a].max = Math.max(ctx.ability[a].max, block.max);
	return touched;
}

// ---------------------------------------------------------------------------------------------
// Feats

export function checkPrereq (ctx, prereqs, {forOptFeature = null} = {}) {
	if (!prereqs?.length) return {ok: true, text: ""};
	let text = "";
	try { text = Renderer.utils.prerequisite.getHtml(prereqs, {isTextOnly: true, isSkipPrefix: true}); } catch { text = ""; }
	const okAny = prereqs.some(p => {
		for (const [k, v] of Object.entries(p)) {
			if (k === "level") {
				if (typeof v === "number") { if (ctx.totalLevel < v) return false; } else {
					const lvl = v.class ? ctx.classLevel(v.class.name) : ctx.totalLevel;
					if (lvl < v.level) return false;
				}
			} else if (k === "ability") {
				if (!v.some(o => Object.entries(o).every(([a, n]) => ctx.abilityScore(a) >= n))) return false;
			} else if (k === "race") {
				const r = ctx.char.species; if (!r) return false;
				const rn = (ctx.speciesEnt?._baseName || ctx.speciesEnt?.raceName || ctx.speciesEnt?.name || "").toLowerCase();
				if (!v.some(o => rn.includes(String(o.name).toLowerCase()))) return false;
			} else if (k === "spellcasting" || k === "spellcasting2020" || k === "spellcastingFeature" || k === "spellcastingPrepared") {
				if (!ctx.classLevels.some(c => c.casterInfo) && !ctx.extraSpells.length) return false;
			} else if (k === "proficiency") {
				if (!v.some(o => (o.armor ? ctx.profs.armor.has(o.armor) : true) && (o.weapon ? ctx.profs.weapon.has(o.weapon) || ctx.profs.weapon.has(`${o.weapon} weapons`) : true))) return false;
			} else if (k === "feat") {
				if (!v.every(f => ctx.feats.some(x => x.ent.name.toLowerCase() === parseRef(f).name.toLowerCase()))) return false;
			} else if (k === "background") {
				const bn = (ctx.char.background?.name || "").toLowerCase();
				if (!v.some(o => bn === String(o.name).toLowerCase())) return false;
			} else if (k === "feature") {
				if (!v.every(f => ctx.hasFeature(String(f)))) return false;
			} else if (k === "pact") {
				const pacts = ctx.optFeatures.map(o => o.ent.name.toLowerCase());
				if (!pacts.some(n => n.includes(`pact of the ${String(v).toLowerCase()}`))) return false;
			} else if (k === "optionalfeature") {
				if (!v.every(f => ctx.optFeatures.some(o => o.ent.name.toLowerCase() === parseRef(f).name.toLowerCase()))) return false;
			} else if (k === "spell") {
				const known = knownSpellNames(ctx);
				const ok = v.some(s => {
					if (typeof s === "string") return known.has(parseRef(s).name.toLowerCase());
					if (s.choose) { const pool = ctx.db.filterSpells(s.choose).map(x => x.name.toLowerCase()); return pool.some(n => known.has(n)); }
					return true;
				});
				if (!ok) return false;
			}
			// campaign, other, otherSummary, featCategory, exclusiveFeatCategory, item: not enforced
		}
		return true;
	});
	return {ok: okAny, text};
}

function knownSpellNames (ctx) {
	const s = new Set();
	for (const sp of Object.values(ctx.char.spells || {})) for (const k of ["cantrips", "known", "prepared", "book"]) for (const u of sp?.[k] || []) s.add(u.split("|")[0]);
	for (const e of ctx.extraSpells) s.add(e.spell.name.toLowerCase());
	return s;
}

function featOptions (ctx, list, {currentUid} = {}) {
	const taken = new Set(ctx.feats.map(f => entUid(f.ent)));
	const takenNames = new Set(ctx.feats.map(f => (f.ent._versionBaseName || f.ent.name).toLowerCase()));
	const curName = currentUid ? (ctx.db.idx.feat.get(currentUid)?._versionBaseName || ctx.db.idx.feat.get(currentUid)?.name || "").toLowerCase() : "";
	return list
		.filter(f => !f._hasVersions || true)
		.map(f => {
			const pr = checkPrereq(ctx, f.prerequisite);
			const nm = (f._versionBaseName || f.name).toLowerCase();
			const dup = !f.repeatable && entUid(f) !== currentUid && (taken.has(entUid(f)) || (takenNames.has(nm) && nm !== curName));
			return {v: entUid(f), label: f.name, src: f.source, note: pr.text, disabled: (!pr.ok && !ctx.db.settings.ignorePrereqs) || dup, unmet: !pr.ok, ent: f};
		})
		.sort((a, b) => a.label.localeCompare(b.label));
}

function applyFeatGrants (ctx, owner, arr, {label, section}) {
	if (!arr?.length) return;
	arr.forEach((block, bi) => {
		for (const [k, v] of Object.entries(block)) {
			if (v === true) {
				const ent = ctx.db.find("feat", k);
				if (ent) applyFeat(ctx, `${owner}:feat${bi}`, ent, {via: label, section});
				else ctx.warnings.push(`${label}: feat "${k}" not found in enabled sources`);
			} else if (k === "any" || k === "anyFromCategory") {
				const count = k === "any" ? v : (v.count || 1);
				const list = k === "any" ? ctx.db.feats : ctx.db.featsByCategory(v.category);
				for (let i = 0; i < count; i++) {
					const id = `${owner}:feat${bi}:${i}`;
					const cur = ctx.val(id)[0];
					const sel = ctx.choice({id, label: `${label}: feat${k === "anyFromCategory" ? ` (${v.category.map(featCategoryName).join("/")})` : ""}`, section, kind: "feat", type: "select", options: featOptions(ctx, list, {currentUid: cur}), count: 1});
					if (sel[0]) applyFeat(ctx, id, ctx.db.idx.feat.get(sel[0]), {via: label, section});
				}
			}
		}
	});
}

export function featCategoryName (c) {
	return {O: "Origin", G: "General", FS: "Fighting Style", "FS:P": "Fighting Style (Paladin)", "FS:R": "Fighting Style (Ranger)", EB: "Epic Boon", D: "Dragonmark", DG: "Dark Gift"}[c] || c || "Feat";
}

export function applyFeat (ctx, owner, ent, {via, section = "feats"} = {}) {
	if (!ent) return;
	const o = `${owner}>${entUid(ent)}`;
	ctx.feats.push({ent, via, owner: o});
	const label = `${ent.name}${ent.source ? "" : ""}`;
	ctx.feature({name: ent.name, source: ent.source, from: `Feat${via ? ` (${via})` : ""}`, entries: ent.entries, kind: "feat", ent});
	applyEntityGrants(ctx, o, ent, {label, section, levelMode: "char"});
}

// ---------------------------------------------------------------------------------------------
// Additional spells (species traits, feats, subclass domain/patron lists, backgrounds)

function spellItemsToList (ctx, items, {owner, label, section, type, uses, ability, casterKey, levelKey}) {
	(Array.isArray(items) ? items : [items]).forEach((it, i) => {
		if (typeof it === "string") {
			const ref = parseRef(it.split("#")[0]);
			const sp = ctx.db.find("spell", ref, "PHB");
			if (sp) ctx.extraSpells.push({spell: sp, from: label, type, uses, ability, casterKey, cantripCast: it.includes("#c")});
		} else if (it?.choose) {
			const id = `${owner}:spell:${type}:${levelKey}:${i}`;
			const count = it.count || 1;
			const pool = ctx.db.filterSpells(it.choose);
			const curNames = new Set(ctx.val(id).map(v => v.split("|")[0]));
			const sel = ctx.choice({id, label: `${label}: choose ${count} spell${count > 1 ? "s" : ""} (${describeSpellFilter(it.choose)})`, section, kind: "spell", options: pool.map(sp => ({v: entUid(sp), label: sp.name, src: sp.source, note: spellLevelName(sp.level), disabled: curNames.has(sp.name.toLowerCase()) && !ctx.val(id).includes(entUid(sp))})).sort((a, b) => a.label.localeCompare(b.label)), count});
			for (const s of sel) { const sp = ctx.db.idx.spell.get(s); if (sp) ctx.extraSpells.push({spell: sp, from: label, type, uses, ability, casterKey}); }
		} else if (it?.all) {
			for (const sp of ctx.db.filterSpells(it.all)) ctx.extraSpells.push({spell: sp, from: label, type, uses, ability, casterKey});
		}
	});
}

export function spellLevelName (l) { return l === 0 ? "Cantrip" : `Level ${l}`; }
function describeSpellFilter (f) {
	return String(f).split("|").map(p => { const [k, v] = p.split("="); if (k === "level") return v.split(";").map(x => x === "0" ? "cantrip" : `level ${x}`).join("/"); if (k === "school") return v.split(";").map(s => { try { return Parser.spSchoolAbvToFull(s); } catch { return s; } }).join("/"); return v; }).join(", ");
}

function applyAdditionalSpells (ctx, owner, arr, {label, section, level, casterKey = null, abilityHint = null}) {
	if (!arr?.length) return;
	let block = arr[0];
	if (arr.length > 1) {
		const opts = arr.map((b, i) => ({v: String(i), label: b.name || `Option ${i + 1}`}));
		const sel = ctx.choice({id: `${owner}:spells:alt`, label: `${label}: spell option`, section, type: "select", options: opts, count: 1});
		block = arr[Number(sel[0] ?? 0)] || arr[0];
	}
	let ability = null;
	if (typeof block.ability === "string" && block.ability !== "inherit") ability = block.ability;
	else if (block.ability === "inherit") ability = abilityHint;
	else if (block.ability?.choose) {
		const sel = ctx.choice({id: `${owner}:spells:ability`, label: `${label}: spellcasting ability`, section, kind: "ability", type: "select", options: block.ability.choose.map(a => ({v: a, label: a.toUpperCase()})), count: 1});
		ability = sel[0] || null;
	}
	const gate = k => k === "_" || /^s\d$/.test(k) || (Number(k) || 0) <= level;
	const lvlKeys = obj => Object.keys(obj || {}).filter(gate);
	for (const k of lvlKeys(block.known)) {
		const v = block.known[k];
		if (Array.isArray(v)) spellItemsToList(ctx, v, {owner, label, section, type: "known", ability, casterKey, levelKey: k});
		else for (const [sk, sv] of Object.entries(v)) spellItemsToList(ctx, sv, {owner, label, section, type: "known", ability, casterKey, levelKey: `${k}.${sk}`});
	}
	for (const k of lvlKeys(block.prepared)) spellItemsToList(ctx, block.prepared[k], {owner, label, section, type: "prepared", ability, casterKey, levelKey: k});
	for (const k of lvlKeys(block.expanded)) spellItemsToList(ctx, block.expanded[k], {owner, label, section, type: "expanded", ability, casterKey, levelKey: k});
	for (const k of lvlKeys(block.innate)) {
		const v = block.innate[k];
		if (Array.isArray(v)) { spellItemsToList(ctx, v, {owner, label, section, type: "innate", uses: "at will", ability, casterKey, levelKey: k}); continue; }
		for (const [freq, inner] of Object.entries(v)) {
			if (Array.isArray(inner)) spellItemsToList(ctx, inner, {owner, label, section, type: "innate", uses: freq === "will" ? "at will" : freq === "ritual" ? "ritual" : freq, ability, casterKey, levelKey: `${k}.${freq}`});
			else for (const [n, list] of Object.entries(inner)) {
				const each = n.endsWith("e");
				const num = /^\d/.test(n) ? String(parseInt(n)) : `${n.replace(/e$/, "").toUpperCase()} mod`;
				const uses = `${num}/${freq === "daily" ? "day" : freq === "rest" ? "short rest" : freq === "long" ? "long rest" : freq}${each ? " each" : ""}`;
				spellItemsToList(ctx, list, {owner, label, section, type: "innate", uses, ability, casterKey, levelKey: `${k}.${freq}.${n}`});
			}
		}
	}
}

// ---------------------------------------------------------------------------------------------
// Generic "entity grants" (species, background, feat, optional feature, chosen class feature option)

function applyEntityGrants (ctx, owner, ent, {label, section, levelMode = "char", classLevel = 0, casterKey = null, tceCustomize = false}) {
	const lvl = levelMode === "char" ? ctx.totalLevel : classLevel;
	const touched = applyAbilityBlocks(ctx, owner, ent.ability, {label, section, tceCustomize});
	applyProfBlocks(ctx, owner, "skill", ent.skillProficiencies, {label, section});
	applyProfBlocks(ctx, owner, "tool", ent.toolProficiencies, {label, section});
	applyProfBlocks(ctx, owner, "lang", ent.languageProficiencies, {label, section});
	applyProfBlocks(ctx, owner, "weapon", ent.weaponProficiencies, {label, section});
	applyProfBlocks(ctx, owner, "armor", ent.armorProficiencies, {label, section});
	applyProfBlocks(ctx, owner, "save", ent.savingThrowProficiencies, {label, section});
	applyProfBlocks(ctx, owner, "expertise", ent.expertise, {label, section});
	applySkillToolLang(ctx, owner, ent.skillToolLanguageProficiencies, {label, section});
	for (const [prop, map] of [["resist", ctx.resist], ["immune", ctx.immune], ["vulnerable", ctx.vulnerable], ["conditionImmune", ctx.condImmune]]) {
		for (const r of ent[prop] || []) {
			if (typeof r === "string") map.set(r, label);
			else if (r?.choose) {
				const sel = ctx.choice({id: `${owner}:${prop}`, label: `${label}: choose ${prop === "resist" ? "resistance" : prop}`, section, type: "select", options: r.choose.from.map(x => ({v: x, label: cap(x)})), count: r.choose.count || 1});
				sel.forEach(s => map.set(s, label));
			} else if (r?.[prop]) r[prop].forEach(x => typeof x === "string" && map.set(x, label));
		}
	}
	if (ent.darkvision) ctx.senses.darkvision = Math.max(ctx.senses.darkvision || 0, ent.darkvision);
	if (ent.blindsight) ctx.senses.blindsight = Math.max(ctx.senses.blindsight || 0, ent.blindsight);
	for (const s of ent.senses || []) for (const [k, v] of Object.entries(s)) if (typeof v === "number") ctx.senses[k] = Math.max(ctx.senses[k] || 0, v);
	if (ent.feats) applyFeatGrants(ctx, owner, ent.feats, {label, section});
	if (ent.additionalSpells) applyAdditionalSpells(ctx, owner, ent.additionalSpells, {label, section, level: lvl, casterKey, abilityHint: touched[0] || null});
	if (ent.optionalfeatureProgression) for (const p of ent.optionalfeatureProgression) applyOptFeatureProgression(ctx, `${owner}:ofp:${p.name}`, p, {label, section, level: lvl});
}

// ---------------------------------------------------------------------------------------------
// Optional features (invocations, metamagic, maneuvers, fighting styles, infusions...)

function progressionCount (prog, level) {
	if (Array.isArray(prog)) return prog[Math.min(level, prog.length) - 1] || 0;
	let n = 0; for (const [k, v] of Object.entries(prog || {})) if (Number(k) <= level) n += v; return n;
}

export const FEATURE_TYPE_NAME = {EI: "Eldritch Invocation", MM: "Metamagic", "MV:B": "Maneuver", "MV": "Maneuver", AI: "Artificer Infusion", "FS:F": "Fighting Style", "FS:R": "Fighting Style", "FS:P": "Fighting Style", "FS:B": "Fighting Style", AS: "Arcane Shot", ED: "Elemental Discipline", PB: "Pact Boon", RN: "Rune", RP: "Psionic Power", OR: "Onomancy Resonant", TT: "Traveler's Trick", AF: "Alchemical Formula"};

function applyOptFeatureProgression (ctx, id, prog, {label, section, level}) {
	const count = progressionCount(prog.progression, level);
	if (!count) return;
	const pool = ctx.db.optFeaturesByType(prog.featureType);
	const cur = new Set(ctx.val(id));
	const opts = pool.map(o => {
		const pr = checkPrereq(ctx, o.prerequisite, {forOptFeature: true});
		return {v: entUid(o), label: o.name, src: o.source, note: pr.text, disabled: !pr.ok && !ctx.db.settings.ignorePrereqs && !cur.has(entUid(o)), unmet: !pr.ok, ent: o};
	}).sort((a, b) => a.label.localeCompare(b.label));
	const sel = ctx.choice({id, label: `${label}: ${prog.name} (${count})`, section, kind: "optfeature", options: opts, count});
	for (const s of sel) {
		const ent = ctx.db.idx.optfeature.get(s);
		if (!ent) continue;
		ctx.optFeatures.push({ent, via: label});
		ctx.feature({name: ent.name, source: ent.source, from: `${prog.name} (${label})`, entries: ent.entries, kind: "optfeature", ent});
		applyEntityGrants(ctx, `${id}>${s}`, ent, {label: ent.name, section, levelMode: "char"});
	}
}

// ---------------------------------------------------------------------------------------------
// Classes

function collectNestedNames (entries, out = []) {
	for (const e of entries || []) {
		if (e && typeof e === "object") {
			if (e.name && e.type !== "options") out.push(String(e.name).toLowerCase());
			if (e.entries && e.type !== "options") collectNestedNames(e.entries, out);
		}
	}
	return out;
}

function findOptionsBlocks (entries, out = []) {
	for (const e of entries || []) {
		if (e && typeof e === "object") {
			if (e.type === "options") out.push(e);
			else if (e.entries) findOptionsBlocks(e.entries, out);
		}
	}
	return out;
}

function featuresAtLevel (cls, lvl) { return (cls.classFeatures?.[lvl - 1] || []); }
function subclassFeaturesAtLevel (sub, lvl) {
	const out = [];
	for (const group of sub?.subclassFeatures || []) for (const f of group) {
		if (f.level !== lvl) continue;
		if (f.name) { out.push(f); continue; }
		for (const e of f.entries || []) if (e && typeof e === "object" && e.name) out.push({...e, level: e.level ?? lvl, className: e.className || f.className});
	}
	return out;
}

function casterInfoFor (cls, sub) {
	if (cls.casterProgression) return {src: cls, by: "class", progression: cls.casterProgression, ability: cls.spellcastingAbility};
	if (sub?.casterProgression) return {src: sub, by: "subclass", progression: sub.casterProgression, ability: sub.spellcastingAbility};
	return null;
}

function processFeature (ctx, f, {cls, clsKey, lvl, label, owner, coveredTypes, coveredFeatCats}) {
	if (f.isClassFeatureVariant && !ctx.char.flags?.optionalClassFeatures) return;
	const nested = collectNestedNames(f.entries);
	ctx.feature({name: f.name, source: f.source, from: label, level: lvl, entries: f.entries, kind: "class", _nested: nested, className: cls.name, ent: f});
	// structured grants carried on features (rare but present)
	applyEntityGrants(ctx, `${owner}:${f.name}`, f, {label: f.name, section: "class", levelMode: "class", classLevel: ctx.curClassLevel, casterKey: clsKey});

	// Ability Score Improvement
	if (/^Ability Score Improvement/i.test(f.name)) applyAsi(ctx, `${owner}:asi`, {label: `${label} ASI`, is2024: cls.edition === "one" || cls.source === "XPHB"});

	// Expertise-style features (prose only in the data)
	const exp = featureCountsFor(f, cls);
	if (exp) {
		if (exp.expertise) {
			const pool = exp.from ? exp.from.filter(s => ctx.profs.skill.has(s)) : [...ctx.profs.skill.keys(), ...(exp.tools ? [...ctx.profs.tool.keys()] : [])];
			const eid = `${owner}:${f.name}:exp`;
			const sel = ctx.choice({id: eid, label: `${label} ${f.name}: expertise in ${exp.expertise}`, section: "class", kind: "skill", options: profOptions(ctx, "expertise", pool, eid), count: exp.expertise});
			sel.forEach(s => ctx.expertise.set(s, f.name));
		}
		if (exp.languages) {
			const sel = ctx.choice({id: `${owner}:${f.name}:lang`, label: `${label} ${f.name}: ${exp.languages} languages`, section: "class", kind: "lang", options: ctx.db.allLanguageNames().map(s => ({v: s.toLowerCase(), label: s})), count: exp.languages});
			sel.forEach(s => ctx.grant("lang", s, f.name));
		}
		if (exp.skills) {
			const sid = `${owner}:${f.name}:skill`;
			const sel = ctx.choice({id: sid, label: `${label} ${f.name}: ${exp.skills} skill proficienc${exp.skills > 1 ? "ies" : "y"}`, section: "class", kind: "skill", options: profOptions(ctx, "skill", exp.skillFrom || SKILL_LIST, sid), count: exp.skills});
			sel.forEach(s => { ctx.grant("skill", s, f.name); if (/blessings of knowledge/i.test(f.name)) ctx.expertise.set(s, f.name); });
		}
	}

	// In-feature options (Divine Order, Totem animal, Draconic ancestry, Hunter's Prey...)
	findOptionsBlocks(f.entries).forEach((ob, bi) => {
		const opts = (ob.entries || []).filter(e => e && typeof e === "object" && e.name);
		if (!opts.length) return;
		// skip when an optional-feature or feat progression already covers these options
		const covered = opts.every(o => {
			const of = ctx.db.idx.optfeature.get(entUid(o));
			if (of && (of.featureType || []).some(t => coveredTypes.has(t))) return true;
			const ft = ctx.db.idx.feat.get(entUid(o));
			if (ft && coveredFeatCats.has(ft.category)) return true;
			return false;
		});
		if (covered) return;
		const id = `${owner}:${f.name}:opt${bi}`;
		const sel = ctx.choice({id, label: `${label} ${f.name}: choose ${ob.count || 1}`, section: "class", kind: "featureopt",
			options: opts.map(o => ({v: `${o.name}|${o.source || ""}`, label: o.name, src: o.source, ent: o})), count: ob.count || 1});
		for (const s of sel) {
			const o = opts.find(x => `${x.name}|${x.source || ""}` === s);
			if (!o) continue;
			const of = ctx.db.idx.optfeature.get(entUid(o));
			if (of) ctx.optFeatures.push({ent: of, via: label});
			ctx.feature({name: o.name, source: o.source, from: `${f.name} (${label})`, level: lvl, entries: o.entries, kind: "featureopt", className: cls.name, ent: o, _nested: collectNestedNames(o.entries)});
			applyEntityGrants(ctx, `${id}>${s}`, of || o, {label: o.name, section: "class", levelMode: "class", classLevel: ctx.curClassLevel, casterKey: clsKey});
		}
	});
}

function applyAsi (ctx, id, {label, is2024}) {
	// Option: ASI (+2 / +1+1) or a feat. In 2024 this is the "Ability Score Improvement" feat or another General feat.
	const featList = is2024 ? ctx.db.feats.filter(f => f.category === "G" || !f.category) : ctx.db.feats;
	const cur = ctx.val(id)[0];
	const opts = [{v: "asi", label: "Ability Score Improvement (+2 to one, or +1 to two)"}, ...featOptions(ctx, featList.filter(f => !/^Ability Score Improvement$/.test(f.name)), {currentUid: cur})];
	const sel = ctx.choice({id, label: `${label}: ability score improvement or feat`, section: "asi", kind: "feat", type: "select", options: opts, count: 1});
	if (sel[0] === "asi") {
		const mode = ctx.choice({id: `${id}:mode`, label: `${label}: ASI mode`, section: "asi", type: "select", options: [{v: "2", label: "+2 to one ability"}, {v: "11", label: "+1 to two abilities"}], count: 1})[0] || "2";
		if (mode === "2") {
			const a = ctx.choice({id: `${id}:a2`, label: `${label}: +2 to`, section: "asi", kind: "ability", type: "select", options: abilOpts(ctx, ABILS, 2, `${id}:a2`), count: 1});
			a.forEach(x => ctx.addAbility(x, 2, label));
		} else {
			const a = ctx.choice({id: `${id}:a11`, label: `${label}: +1 to two`, section: "asi", kind: "ability", options: abilOpts(ctx, ABILS, 1, `${id}:a11`), count: 2});
			a.forEach(x => ctx.addAbility(x, 1, label));
		}
		ctx.feature({name: "Ability Score Improvement", source: "", from: label, entries: [], kind: "asi"});
	} else if (sel[0]) {
		applyFeat(ctx, id, ctx.db.idx.feat.get(sel[0]), {via: label, section: "asi"});
	}
}

function applyClasses (ctx) {
	const char = ctx.char, db = ctx.db;
	const counter = new Map(); // classUid -> current level
	const firstClassUid = char.levels[0] ? uid(char.levels[0].cls.name, char.levels[0].cls.source) : null;
	ctx.hpLevels = [];

	// first pass: totals per class so we know final class levels
	const totals = new Map();
	for (const l of char.levels) { const k = uid(l.cls.name, l.cls.source); totals.set(k, (totals.get(k) || 0) + 1); }
	ctx.classLevels = [];
	for (const [k, level] of totals) {
		const ent = db.idx.class.get(k);
		if (!ent) { ctx.warnings.push(`Class ${k} not found`); continue; }
		const subRef = char.subclasses?.[k];
		const subEnt = subRef ? db.getSubclass(subRef.name, subRef.source, ent) : null;
		ctx.classLevels.push({key: k, cls: ent, level, subEnt, casterInfo: casterInfoFor(ent, subEnt), primary: k === firstClassUid});
	}

	char.levels.forEach((lv, i) => {
		const k = uid(lv.cls.name, lv.cls.source);
		const cl = ctx.classLevels.find(c => c.key === k);
		if (!cl) return;
		const cls = cl.cls;
		const n = (counter.get(k) || 0) + 1; counter.set(k, n);
		ctx.curClassLevel = n;
		const owner = `c:${k}:L${n}`;
		const label = `${cls.name} ${n}`;
		ctx.hpLevels.push({charLevel: i + 1, cls, classLevel: n, faces: cls.hd?.faces || 8, rolled: lv.hp, first: i === 0});

		if (n === 1) {
			if (i === 0) {
				const sp = cls.startingProficiencies || {};
				for (const a of cls.proficiency || []) ctx.grant("save", a, cls.name);
				applyClassProfs(ctx, `c:${k}:start`, sp, cls.name);
			} else {
				const mc = cls.multiclassing || {};
				if (mc.requirements) {
					const ok = checkMulticlassReq(ctx, mc.requirements);
					if (!ok) ctx.warnings.push(`${cls.name}: multiclass requirement not met (${describeReq(mc.requirements)})`);
				}
				applyClassProfs(ctx, `c:${k}:mc`, mc.proficienciesGained || {}, `${cls.name} (multiclass)`);
			}
		}

		const coveredTypes = new Set([...(cls.optionalfeatureProgression || []), ...(cl.subEnt?.optionalfeatureProgression || [])].flatMap(p => p.featureType));
		const coveredFeatCats = new Set([...(cls.featProgression || []), ...(cl.subEnt?.featProgression || [])].flatMap(p => p.category));

		for (const f of featuresAtLevel(cls, n)) {
			if (f.gainSubclassFeature && !cl.subclassChoiceMade) {
				cl.subclassChoiceMade = true;
				cl.subclassLevel = n;
			}
			processFeature(ctx, f, {cls, clsKey: k, lvl: n, label, owner, coveredTypes, coveredFeatCats});
		}
		if (cl.subEnt) {
			for (const f of subclassFeaturesAtLevel(cl.subEnt, n)) processFeature(ctx, f, {cls, clsKey: k, lvl: n, label: `${cl.subEnt.shortName || cl.subEnt.name} ${n}`, owner: `${owner}:sub`, coveredTypes, coveredFeatCats});
			if (n === cl.subclassLevel || (n === 1 && !cl.subclassLevel)) { /* noop */ }
		}

		// Weapon mastery picks (2024) from the class table column
		const wm = classTableValue(cls, "Weapon Mastery", n) ?? (/Weapon Mastery/.test(featuresAtLevel(cls, 1).map(f => f.name).join()) && n === 1 ? 2 : null);
		if (n === cl.level && wm) {
			const pool = db.items.filter(it => it._isBaseItem && it.weapon && it.mastery?.length);
			const names = [...new Map(pool.map(p => [p.name.toLowerCase(), p])).values()];
			const sel = ctx.choice({id: `c:${k}:mastery`, label: `${cls.name}: Weapon Mastery (${wm} weapons)`, section: "class", kind: "weapon", options: names.filter(p => ["simple", "martial"].includes(p.weaponCategory)).map(p => ({v: p.name.toLowerCase(), label: p.name, note: `${p.weaponCategory}; ${(p.mastery || []).map(m => parseRef(m).name).join(", ")}`})).sort((a, b) => a.label.localeCompare(b.label)), count: wm});
			ctx.masteries = (ctx.masteries || []).concat(sel);
		}
	});

	// Subclass selection + progressions at the class's final level
	for (const cl of ctx.classLevels) {
		const {cls, level, key} = cl;
		const subLevel = (cls.classFeatures || []).findIndex(fs => fs.some(f => f.gainSubclassFeature)) + 1;
		cl.subclassLevel = subLevel || null;
		if (subLevel && level >= subLevel) cl.needsSubclass = !cl.subEnt;
		for (const p of cls.optionalfeatureProgression || []) applyOptFeatureProgression(ctx, `c:${key}:ofp:${p.name}`, p, {label: cls.name, section: "class", level});
		for (const p of cls.featProgression || []) applyFeatProgression(ctx, `c:${key}:fp:${p.name}`, p, {label: cls.name, level});
		if (cl.subEnt) {
			for (const p of cl.subEnt.optionalfeatureProgression || []) applyOptFeatureProgression(ctx, `c:${key}:sub:ofp:${p.name}`, p, {label: cl.subEnt.name, section: "class", level});
			for (const p of cl.subEnt.featProgression || []) applyFeatProgression(ctx, `c:${key}:sub:fp:${p.name}`, p, {label: cl.subEnt.name, level});
			// subclass spells (domain/oath/patron lists): gated by class level
			if (cl.subEnt.additionalSpells) applyAdditionalSpells(ctx, `c:${key}:sub:spells`, cl.subEnt.additionalSpells, {label: cl.subEnt.name, section: "class", level, casterKey: key});
		}
	}
}

function applyFeatProgression (ctx, id, p, {label, level}) {
	const count = progressionCount(p.progression, level);
	for (let i = 0; i < count; i++) {
		const cid = `${id}:${i}`;
		const cur = ctx.val(cid)[0];
		const sel = ctx.choice({id: cid, label: `${label}: ${p.name}${count > 1 ? ` #${i + 1}` : ""}`, section: "class", kind: "feat", type: "select", options: featOptions(ctx, ctx.db.featsByCategory(p.category), {currentUid: cur}), count: 1});
		if (sel[0]) applyFeat(ctx, cid, ctx.db.idx.feat.get(sel[0]), {via: label, section: "class"});
	}
}

function applyClassProfs (ctx, owner, sp, label) {
	if (sp.armorProficiencies) applyProfBlocks(ctx, owner, "armor", sp.armorProficiencies, {label, section: "class"});
	else for (const a of sp.armor || []) ctx.grant("armor", typeof a === "string" ? stripTags(a).replace(/ armor$/, "") : a.proficiency, label);
	if (sp.weaponProficiencies) applyProfBlocks(ctx, owner, "weapon", sp.weaponProficiencies, {label, section: "class"});
	else for (const w of sp.weapons || []) ctx.grant("weapon", stripTags(typeof w === "string" ? w : w.proficiency).replace(/s$/, "").replace(/ weapon$/, ""), label);
	if (sp.toolProficiencies) applyProfBlocks(ctx, owner, "tool", sp.toolProficiencies, {label, section: "class"});
	if (sp.skills) applyProfBlocks(ctx, owner, "skill", sp.skills, {label, section: "class"});
}

function checkMulticlassReq (ctx, req) {
	// {"or":[{str:13, dex:13}]} means STR 13 or DEX 13; other keys must all be met
	const orOk = !req.or || req.or.some(r => Object.entries(r).some(([a, n]) => ctx.abilityScore(a) >= n));
	if (!orOk) return false;
	return Object.entries(req).every(([a, n]) => ABILS.includes(a) ? ctx.abilityScore(a) >= n : true);
}
function describeReq (req) {
	const parts = [];
	if (req.or) parts.push(req.or.map(r => Object.entries(r).map(([a, n]) => `${a.toUpperCase()} ${n}`).join(" or ")).join("; "));
	const rest = Object.entries(req).filter(([a]) => ABILS.includes(a)).map(([a, n]) => `${a.toUpperCase()} ${n}`).join(", ");
	if (rest) parts.push(rest);
	return parts.join(", ");
}
export function multiclassReqText (cls) { return cls.multiclassing?.requirements ? describeReq(cls.multiclassing.requirements) : ""; }
export function canMulticlassInto (state, cls) {
	const req = cls.multiclassing?.requirements;
	if (!req) return true;
	const fake = {abilityScore: a => state.abilities[a].total};
	return checkMulticlassReq(fake, req);
}

/** Text of a class-table cell (numbers, dice objects, bonus speed objects, tagged strings). */
export function cellText (v) {
	if (v == null) return "";
	if (typeof v === "number") return String(v);
	if (typeof v === "string") return stripTags(v);
	if (v.type === "dice" && Array.isArray(v.toRoll)) return v.toRoll.map(r => `${r.number}d${r.faces}${r.modifier ? (r.modifier > 0 ? `+${r.modifier}` : r.modifier) : ""}`).join(" + ");
	if (v.type === "bonusSpeed") return `+${v.value} ft.`;
	if (v.type === "bonus") return `+${v.value}`;
	if (v.value != null) return String(v.value);
	return stripTags(JSON.stringify(v));
}
export function classTableText (cls, colName, level) {
	for (const g of cls.classTableGroups || []) {
		const i = (g.colLabels || []).findIndex(l => stripTags(l).toLowerCase() === colName.toLowerCase());
		if (i >= 0 && g.rows) return cellText(g.rows[level - 1]?.[i]);
	}
	return null;
}

/** Read a numeric column (e.g. "Weapon Mastery", "Rages") from a class table for a level. */
export function classTableValue (cls, colName, level) {
	for (const g of cls.classTableGroups || []) {
		const i = (g.colLabels || []).findIndex(l => stripTags(l).toLowerCase() === colName.toLowerCase());
		if (i >= 0 && g.rows) {
			const n = parseInt(cellText(g.rows[level - 1]?.[i]).replace(/^\+/, ""));
			return Number.isFinite(n) ? n : null;
		}
	}
	return null;
}

// ---------------------------------------------------------------------------------------------
// Spellcasting

const FULL_SLOTS = [
	[], [2], [3], [4, 2], [4, 3], [4, 3, 2], [4, 3, 3], [4, 3, 3, 1], [4, 3, 3, 2], [4, 3, 3, 3, 1], [4, 3, 3, 3, 2],
	[4, 3, 3, 3, 2, 1], [4, 3, 3, 3, 2, 1], [4, 3, 3, 3, 2, 1, 1], [4, 3, 3, 3, 2, 1, 1], [4, 3, 3, 3, 2, 1, 1, 1], [4, 3, 3, 3, 2, 1, 1, 1],
	[4, 3, 3, 3, 2, 1, 1, 1, 1], [4, 3, 3, 3, 3, 1, 1, 1, 1], [4, 3, 3, 3, 3, 2, 1, 1, 1], [4, 3, 3, 3, 3, 2, 2, 1, 1],
];

function casterLevelContribution (prog, lvl) {
	if (prog === "full") return lvl;
	if (prog === "1/2") return Math.floor(lvl / 2);
	if (prog === "artificer") return Math.ceil(lvl / 2);
	if (prog === "1/3") return Math.floor(lvl / 3);
	return 0;
}

/** Spell slots from the class's own table (single-class), falling back to the formula. */
function ownTableSlots (src, lvl) {
	for (const g of src.classTableGroups || src.subclassTableGroups || []) {
		if (g.rowsSpellProgression) return (g.rowsSpellProgression[lvl - 1] || []).slice();
	}
	return null;
}

function pactSlots (cls, lvl) {
	let count = null, level = null;
	for (const g of cls.classTableGroups || []) {
		(g.colLabels || []).forEach((l, i) => {
			const t = stripTags(l).toLowerCase();
			const s = cellText(g.rows?.[lvl - 1]?.[i]);
			if (t === "spell slots") count = parseInt(s);
			if (t === "slot level") level = parseInt(s);
		});
	}
	if (count == null) { count = lvl === 1 ? 1 : lvl < 11 ? 2 : lvl < 17 ? 3 : 4; level = Math.min(5, Math.ceil(lvl / 2)); }
	return {count, level};
}

function evalPreparedFormula (f, lvl, ctx) {
	let expr = String(f).replace(/<\$level\$>/g, String(lvl));
	for (const a of ABILS) expr = expr.replace(new RegExp(`<\\$${a}_mod\\$>`, "g"), String(ctx.abilityMod(a)));
	if (!/^[\d\s+\-*/().]+$/.test(expr)) return 1;
	// floor each division the way the PHB does ("half your level, rounded down")
	const v = Function(`"use strict"; return (${expr.replace(/(\d+)\s*\/\s*(\d+)/g, "Math.floor($1/$2)")});`)();
	return Math.max(1, Math.floor(v));
}

function computeSpellcasting (ctx) {
	const casters = [];
	const contributing = ctx.classLevels.filter(c => c.casterInfo && c.casterInfo.progression !== "pact");
	let slots;
	if (contributing.length === 1) {
		const c = contributing[0];
		slots = ownTableSlots(c.casterInfo.src, c.level) || FULL_SLOTS[casterLevelContribution(c.casterInfo.progression, c.level)] || [];
	} else {
		const cl = contributing.reduce((s, c) => s + casterLevelContribution(c.casterInfo.progression, c.level), 0);
		slots = FULL_SLOTS[Math.min(20, cl)] || [];
	}
	let pact = null;
	for (const c of ctx.classLevels) {
		if (!c.casterInfo) continue;
		const {src, progression, ability, by} = c.casterInfo;
		const lvl = c.level;
		const info = {key: c.key, label: c.cls.name + (by === "subclass" ? ` (${c.subEnt.shortName || c.subEnt.name})` : ""), className: c.cls.name, cls: c.cls, ability, progression, level: lvl};
		info.cantrips = ((src.cantripProgression || [])[lvl - 1] || 0) + (by === "class" ? (ctx.mods.extraCantrips?.[c.cls.name] || 0) : 0);
		if (src.spellsKnownProgression) { info.mode = "known"; info.count = src.spellsKnownProgression[lvl - 1] || 0; }
		if (src.preparedSpellsProgression) { info.mode = "prepared"; info.count = src.preparedSpellsProgression[lvl - 1] || 0; }
		else if (src.preparedSpells) { info.mode = "prepared"; info.count = evalPreparedFormula(src.preparedSpells, lvl, ctx); }
		if (src.spellsKnownProgressionFixed) { info.book = src.spellsKnownProgressionFixed.slice(0, lvl).reduce((a, b) => a + b, 0); info.mode = info.mode === "prepared" ? "book" : "book"; if (!src.preparedSpellsProgression && !src.preparedSpells) info.count = info.count || 0; }
		if (src.spellsKnownProgressionFixedByLevel) {
			info.arcanum = {};
			for (const [l, obj] of Object.entries(src.spellsKnownProgressionFixedByLevel)) if (Number(l) <= lvl) for (const [sl, n] of Object.entries(obj)) info.arcanum[sl] = (info.arcanum[sl] || 0) + n;
		}
		// highest spell level this class alone can prepare/learn
		if (progression === "pact") {
			pact = pactSlots(c.cls, lvl);
			info.maxLevel = pact.level;
		} else {
			const own = ownTableSlots(src, lvl) || FULL_SLOTS[casterLevelContribution(progression, lvl)] || [];
			info.maxLevel = own.reduce((m, n, i) => n > 0 ? i + 1 : m, 0);
		}
		const mod = ability ? ctx.abilityMod(ability) : 0;
		info.dc = 8 + ctx.pb + mod + (ctx.mods.spellDc || []).reduce((t, x) => t + x.value, 0);
		info.attack = ctx.pb + mod + (ctx.mods.spellAttack || []).reduce((t, x) => t + x.value, 0);
		// spell list: class list (+ subclass expanded) or, for subclass casters, their expanded list
		const expanded = ctx.extraSpells.filter(e => e.casterKey === c.key && e.type === "expanded").map(e => e.spell);
		info.alwaysPrepared = ctx.extraSpells.filter(e => e.casterKey === c.key && e.type === "prepared").map(e => e.spell);
		if (by === "subclass" && expanded.length) {
			// e.g. Eldritch Knight / Arcane Trickster: Wizard list, filtered by expanded rules
			info.list = [...new Map([...ctx.db.spellsForClass("Wizard"), ...expanded].map(s => [entUid(s), s])).values()];
		} else {
			info.list = [...new Map([...ctx.db.spellsForClass(c.cls.name), ...expanded].map(s => [entUid(s), s])).values()];
		}
		info.expandedUids = new Set(expanded.map(entUid));
		casters.push(info);
	}
	return {slots: slots.map(n => n || 0), pact, casters};
}

// ---------------------------------------------------------------------------------------------
// Main entry point

export function derive (char, db) {
	const ctx = new Ctx(char, db);
	ctx.pb = pbForLevel(ctx.totalLevel || 1);

	// Species
	const speciesEnt = char.species ? db.find("race", char.species) : null;
	ctx.speciesEnt = speciesEnt;
	if (char.species && !speciesEnt) ctx.warnings.push(`Species "${char.species.name}" not found in the data`);
	if (speciesEnt) {
		ctx.size = speciesEnt.size || ["M"];
		ctx.speed = typeof speciesEnt.speed === "number" ? {walk: speciesEnt.speed} : {...(speciesEnt.speed || {walk: 30})};
		for (const [k, v] of Object.entries(ctx.speed)) if (v === true) ctx.speed[k] = ctx.speed.walk;
		if (Array.isArray(ctx.size) && ctx.size.length > 1) {
			const sel = ctx.choice({id: "sp:size", label: `${speciesEnt.name}: size`, section: "species", type: "select", options: ctx.size.map(s => ({v: s, label: sizeName(s)})), count: 1});
			ctx.size = [sel[0] || ctx.size[ctx.size.length - 1]];
		}
		ctx.creatureType = (speciesEnt.creatureTypes || ["humanoid"]).join(", ");
		ctx.feature({name: speciesEnt.name, source: speciesEnt.source, from: "Species", entries: speciesEnt.entries, kind: "species", ent: speciesEnt, _nested: collectNestedNames(speciesEnt.entries)});
		applyEntityGrants(ctx, "sp", speciesEnt, {label: speciesEnt.name, section: "species", levelMode: "char", tceCustomize: !!char.flags?.tceOrigin});
	} else {
		ctx.speed = {walk: 30};
	}

	// Background
	const bgEnt = char.background ? db.find("background", char.background) : null;
	ctx.bgEnt = bgEnt;
	if (char.background && !bgEnt) ctx.warnings.push(`Background "${char.background.name}" not found in the data`);
	if (bgEnt) {
		ctx.feature({name: bgEnt.name, source: bgEnt.source, from: "Background", entries: bgEnt.entries, kind: "background", ent: bgEnt, _nested: collectNestedNames(bgEnt.entries)});
		applyEntityGrants(ctx, "bg", bgEnt, {label: `${bgEnt.name} (background)`, section: "background", levelMode: "char"});
	}

	// Classes, subclasses, features, feats, optional features
	applyClasses(ctx);

	// Extra feats granted by the DM (rewards, epic boons, house rules)
	for (let i = 0; i < (char.extraFeats || 0); i++) {
		const id = `x:feat:${i}`;
		const cur = ctx.val(id)[0];
		const sel = ctx.choice({id, label: `Extra feat #${i + 1}`, section: "feats", kind: "feat", type: "select", options: featOptions(ctx, db.feats, {currentUid: cur}), count: 1});
		if (sel[0]) applyFeat(ctx, id, db.idx.feat.get(sel[0]), {via: "Extra feat", section: "feats"});
	}

	// Manual overrides
	const ov = char.overrides || {};
	for (const s of ov.skillProf || []) ctx.grant("skill", s, "Manual");
	for (const s of ov.skillExpert || []) { ctx.grant("skill", s, "Manual"); ctx.expertise.set(s, "Manual"); }
	for (const s of ov.saves || []) ctx.grant("save", s, "Manual");
	for (const s of ov.armor || []) ctx.grant("armor", s, "Manual");
	for (const s of ov.weapons || []) ctx.grant("weapon", s, "Manual");
	for (const s of ov.tools || []) ctx.grant("tool", s, "Manual");
	for (const s of ov.languages || []) ctx.grant("lang", s, "Manual");
	for (const s of ov.resist || []) ctx.resist.set(s, "Manual");

	// Hand-coded effects (features whose mechanics are only in prose)
	applyEffects(ctx);

	// Magic item bonuses (equipped, and attuned when required)
	applyItemEffects(ctx);
	ctx.pb = pbForLevel(ctx.totalLevel || 1) + ctx.mods.pbBonus;

	return finalize(ctx);
}

function activeItems (ctx) {
	return equippedItems(ctx).filter(x => !x.ent.reqAttune || x.inv.attuned);
}

function applyItemEffects (ctx) {
	const m = ctx.mods;
	m.pbBonus = 0; m.spellAttack = []; m.spellDc = [];
	ctx.itemStatic = {};
	const num = v => parseInt(v) || 0;
	for (const {ent} of activeItems(ctx)) {
		const ab = ent.ability;
		if (ab) {
			for (const [a, v] of Object.entries(ab.static || {})) if (!ctx.itemStatic[a] || ctx.itemStatic[a].value < v) ctx.itemStatic[a] = {value: v, from: ent.name};
			for (const a of ABILS) if (typeof ab[a] === "number") ctx.addAbility(a, ab[a], ent.name);
		}
		if (ent.bonusSavingThrow) m.saves.push({from: ent.name, value: num(ent.bonusSavingThrow)});
		if (ent.bonusAbilityCheck) { for (const sk of SKILL_LIST) m.skillBonus.push({skill: sk, value: num(ent.bonusAbilityCheck), from: ent.name}); m.init.push({from: ent.name, value: () => num(ent.bonusAbilityCheck)}); }
		if (ent.bonusProficiencyBonus) m.pbBonus += num(ent.bonusProficiencyBonus);
		if (ent.bonusSpellAttack) m.spellAttack.push({from: ent.name, value: num(ent.bonusSpellAttack)});
		if (ent.bonusSpellSaveDc) m.spellDc.push({from: ent.name, value: num(ent.bonusSpellSaveDc)});
		const ms = ent.modifySpeed;
		if (ms) {
			for (const [k, v] of Object.entries(ms.static || {})) ctx.speed[k] = Math.max(ctx.speed[k] || 0, v);
			for (const [k, v] of Object.entries(ms.equal || {})) ctx.speed[k] = Math.max(ctx.speed[k] || 0, ctx.speed[v] || 0);
			for (const [k, v] of Object.entries(ms.bonus || {})) {
				if (k === "*" || k === "walk") m.speed.push({from: ent.name, value: () => v});
				else if (ctx.speed[k]) ctx.speed[k] += v;
			}
			for (const [k, v] of Object.entries(ms.multiply || {})) if (k === "*" || k === "walk") m.speed.push({from: ent.name, value: () => Math.round((ctx.speed.walk || 30) * (v - 1))});
		}
	}
}

function sizeName (s) { return {T: "Tiny", S: "Small", M: "Medium", L: "Large", H: "Huge", G: "Gargantuan", V: "Varies"}[s] || s; }

function finalize (ctx) {
	const char = ctx.char, db = ctx.db, ov = char.overrides || {};
	const abilities = {};
	for (const a of ABILS) {
		const total = ctx.abilityScore(a);
		abilities[a] = {base: ctx.ability[a].base, bonuses: ctx.ability[a].bonuses, manual: ov.abilityBonus?.[a] || 0, total, mod: mod(total), setBy: ctx.itemStatic?.[a] && ctx.itemStatic[a].value === total ? ctx.itemStatic[a].from : null};
		if (total > ctx.ability[a].max && ctx.ability[a].bonuses.length) ctx.warnings.push(`${a.toUpperCase()} is ${total}, above the usual maximum of ${ctx.ability[a].max}`);
	}
	const pb = ctx.pb;
	const halfPb = ctx.mods.checkHalfPb.length ? Math.floor(pb / 2) : 0;

	const saves = {};
	const saveBonus = ctx.mods.saves.reduce((s, m) => s + m.value, 0) + (ov.saveBonus || 0);
	for (const a of ABILS) {
		const prof = ctx.profs.save.has(a);
		saves[a] = {prof, total: abilities[a].mod + (prof ? pb : 0) + saveBonus};
	}
	const skills = {};
	for (const s of SKILL_LIST) {
		const a = SKILLS[s];
		const prof = ctx.profs.skill.has(s), exp = ctx.expertise.has(s) && prof;
		const extra = ctx.mods.skillBonus.filter(m => m.skill === s).reduce((t, m) => t + m.value, 0);
		const half = !prof && halfPb ? halfPb : 0;
		skills[s] = {ability: a, prof, exp, total: abilities[a].mod + (exp ? 2 * pb : prof ? pb : half) + extra, from: ctx.profs.skill.get(s)};
	}

	// HP
	const conMod = abilities.con.mod;
	let hpMax = 0; const hpRows = [];
	for (const h of ctx.hpLevels || []) {
		const base = h.first ? h.faces : (char.hpMethod === "rolled" && h.rolled ? h.rolled : hdAverage(h.faces));
		const row = Math.max(1, base + conMod);
		hpRows.push({...h, base, total: row});
		hpMax += row;
	}
	const perLevel = ctx.mods.hpPerLevel.reduce((s, m) => s + m.value(ctx), 0);
	const flat = ctx.mods.hpFlat.reduce((s, m) => s + m.value, 0);
	hpMax += perLevel + flat + (ov.hpBonus || 0) + (ov.hpPerLevel || 0) * ctx.totalLevel;

	const spellcasting = computeSpellcasting(ctx);

	const state = {
		char, db, level: ctx.totalLevel, pb, abilities, saves, skills,
		classLevels: ctx.classLevels, choices: ctx.choices, choiceMap: ctx.choiceMap, features: ctx.features, feats: ctx.feats, optFeatures: ctx.optFeatures,
		profs: ctx.profs, expertise: ctx.expertise,
		resist: ctx.resist, immune: ctx.immune, vulnerable: ctx.vulnerable, condImmune: ctx.condImmune,
		senses: ctx.senses, size: ctx.size, creatureType: ctx.creatureType, speciesEnt: ctx.speciesEnt, bgEnt: ctx.bgEnt,
		hp: {max: hpMax, rows: hpRows, perLevelBonus: perLevel, flatBonus: flat, mods: ctx.mods.hpPerLevel.map(m => ({from: m.from, value: m.value(ctx)}))},
		spellcasting, extraSpells: ctx.extraSpells, masteries: ctx.masteries || [],
		warnings: ctx.warnings, notes: ctx.notes, mods: ctx.mods, halfPb,
	};
	state.speed = computeSpeed(ctx, state);
	state.ac = computeAc(ctx, state);
	state.initiative = abilities.dex.mod + ctx.mods.init.reduce((s, m) => s + m.value(state), 0) + (ov.initBonus || 0) + (halfPb && !ctx.mods.init.some(m => m.prof) ? halfPb : 0);
	state.initMods = ctx.mods.init.map(m => ({from: m.from, value: m.value(state)}));
	const passiveExtra = k => ctx.mods.passive.filter(m => m.skill === k).reduce((s, m) => s + m.value, 0);
	state.passive = {
		perception: 10 + skills.perception.total + passiveExtra("perception"),
		investigation: 10 + skills.investigation.total + passiveExtra("investigation"),
		insight: 10 + skills.insight.total + passiveExtra("insight"),
	};
	state.attacks = computeAttacks(ctx, state);
	state.pendingCount = state.choices.filter(c => c.pending).length + (ctx.classLevels.some(c => c.needsSubclass) ? 1 : 0);
	state.spellPending = spellPendingCount(state);
	return state;
}

function spellPendingCount (state) {
	let n = 0;
	for (const c of state.spellcasting.casters) {
		const s = state.char.spells?.[c.key] || {};
		if ((s.cantrips || []).length < c.cantrips) n++;
		if (c.mode === "known" && (s.known || []).length < c.count) n++;
		if (c.mode === "book" && (s.book || []).length < c.book) n++;
	}
	return n;
}

function computeSpeed (ctx, state) {
	const sp = {...ctx.speed};
	let bonus = ctx.mods.speed.reduce((s, m) => s + m.value(state), 0) + (ctx.char.overrides?.speedBonus || 0);
	// heavy armor without the listed Strength score: speed -10 ft.
	const heavy = equippedItems(ctx).find(x => armorKind(x.ent) === "heavy" && x.ent.strength);
	if (heavy && state.abilities.str.total < Number(heavy.ent.strength)) bonus -= 10;
	if (sp.walk != null) sp.walk += bonus;
	return {...sp, mods: ctx.mods.speed.map(m => ({from: m.from, value: m.value(state)}))};
}

function equippedItems (ctx) {
	return (ctx.char.inventory || []).filter(i => i.equipped).map(i => ({inv: i, ent: ctx.db.find("item", {name: i.name, source: i.source})})).filter(x => x.ent);
}

function armorKind (it) {
	const t = String(it.type || "").split("|")[0];
	return {LA: "light", MA: "medium", HA: "heavy", S: "shield"}[t] || null;
}

function computeAc (ctx, state) {
	const dex = state.abilities.dex.mod;
	const eq = equippedItems(ctx);
	const armors = eq.filter(x => ["light", "medium", "heavy"].includes(armorKind(x.ent)));
	const shield = eq.find(x => armorKind(x.ent) === "shield");
	const armor = armors[0];
	const out = [];
	const magicBonus = eq.filter(x => x.ent.bonusAc && (!x.ent.reqAttune || x.inv.attuned)).reduce((s, x) => s + (parseInt(x.ent.bonusAc) || 0), 0);
	const shieldVal = shield ? (shield.ent.ac || 2) : 0;
	const wearingArmor = !!armor;
	const ctxMods = ctx.mods.ac.filter(m => !m.when || m.when({wearingArmor, shield: !!shield})).reduce((s, m) => s + m.value, 0);
	const manual = ctx.char.overrides?.acBonus || 0;
	if (armor) {
		const k = armorKind(armor.ent);
		const cap = k === "light" ? 99 : k === "medium" ? ctx.mods.dexCapMedium : 0;
		const base = (armor.ent.ac || 10) + Math.min(dex, cap);
		const prof = ctx.profs.armor.has(k);
		if (!prof) ctx.warnings.push(`Not proficient with ${k} armor (${armor.ent.name})`);
		if (k === "heavy" && armor.ent.strength && state.abilities.str.total < Number(armor.ent.strength)) ctx.warnings.push(`${armor.ent.name} needs STR ${armor.ent.strength}: speed −10 ft.`);
		out.push({label: `${armor.ent.name}${k !== "heavy" ? ` + DEX${cap < 99 ? ` (max ${cap})` : ""}` : ""}`, value: base});
	} else {
		out.push({label: "Unarmored (10 + DEX)", value: 10 + dex});
		for (const f of ctx.mods.acFormulas) {
			if (f.noShield && shield) continue;
			out.push({label: f.label, value: f.base + f.abil.reduce((s, a) => s + state.abilities[a].mod, 0)});
		}
	}
	const best = out.reduce((m, o) => o.value > m.value ? o : m, out[0]);
	const total = best.value + shieldVal + magicBonus + ctxMods + manual;
	if (shield && !ctx.profs.armor.has("shield")) ctx.warnings.push("Not proficient with shields");
	return {value: total, base: best, options: out, shield: shieldVal, magic: magicBonus, mods: ctx.mods.ac.filter(m => !m.when || m.when({wearingArmor, shield: !!shield})), manual};
}

const WEAPON_PROP = {F: "finesse", L: "light", H: "heavy", R: "reach", T: "thrown", "2H": "two-handed", V: "versatile", A: "ammunition", LD: "loading", S: "special", RLD: "reload", BF: "burst fire"};

function weaponProficient (ctx, it) {
	const n = it.name.toLowerCase();
	const base = (it.baseItem ? parseRef(it.baseItem).name : it.name).toLowerCase();
	const cat = it.weaponCategory; // simple | martial
	const w = ctx.profs.weapon;
	if (w.has(n) || w.has(base) || w.has(`${base}s`)) return true;
	if (cat && (w.has(cat) || w.has(`${cat} weapon`) || w.has(`${cat} weapons`))) return true;
	// "martial weapons that have the light/finesse property" (2024 rogue/bard etc.)
	for (const k of w.keys()) {
		if (k.startsWith(`${cat}`) && /finesse|light/.test(k)) {
			const props = (it.property || []).map(p => WEAPON_PROP[parseRef(p).name] || "");
			if ((k.includes("finesse") && props.includes("finesse")) || (k.includes("light") && props.includes("light"))) return true;
		}
	}
	return false;
}

function computeAttacks (ctx, state) {
	const out = [];
	for (const {inv, ent} of equippedItems(ctx)) {
		if (!ent.weapon && !ent.dmg1) continue;
		const props = (ent.property || []).map(p => WEAPON_PROP[parseRef(p).name] || parseRef(p).name);
		const ranged = String(ent.type || "").startsWith("R");
		const str = state.abilities.str.mod, dex = state.abilities.dex.mod;
		let abilMod = ranged ? dex : str, abil = ranged ? "dex" : "str";
		if (props.includes("finesse") && dex > str) { abilMod = dex; abil = "dex"; }
		const prof = weaponProficient(ctx, ent);
		const magicAtk = (parseInt(ent.bonusWeapon) || 0) + (parseInt(ent.bonusWeaponAttack) || 0);
		const magicDmg = (parseInt(ent.bonusWeapon) || 0) + (parseInt(ent.bonusWeaponDamage) || 0);
		const ctxAtk = ctx.mods.attack.filter(m => m.when({ranged, props, ent})).reduce((s, m) => s + m.value, 0);
		const ctxDmg = ctx.mods.damage.filter(m => m.when({ranged, props, ent})).reduce((s, m) => s + m.value, 0);
		const toHit = abilMod + (prof ? state.pb : 0) + magicAtk + ctxAtk;
		const dmgMod = abilMod + magicDmg + ctxDmg;
		const dmgType = ent.dmgType ? (Parser.dmgTypeToFull ? Parser.dmgTypeToFull(ent.dmgType) : ent.dmgType) : "";
		const mastery = (ent.mastery || []).map(m => parseRef(m).name);
		const hasMastery = mastery.length && state.masteries.includes((ent.baseItem ? parseRef(ent.baseItem).name : ent.name).toLowerCase());
		out.push({
			name: inv.name, ent, prof, abil, toHit,
			damage: `${ent.dmg1 || "—"}${dmgMod ? (dmgMod > 0 ? ` + ${dmgMod}` : ` − ${-dmgMod}`) : ""} ${dmgType}`.trim(),
			versatile: ent.dmg2 ? `${ent.dmg2}${dmgMod ? (dmgMod > 0 ? ` + ${dmgMod}` : ` − ${-dmgMod}`) : ""}` : null,
			range: ent.range || (props.includes("reach") ? "10 ft." : "5 ft."),
			props, mastery: hasMastery ? mastery : [],
		});
	}
	// Unarmed strike
	const monk = ctx.classLevel("Monk");
	const str = state.abilities.str.mod, dex = state.abilities.dex.mod;
	const ua = monk ? Math.max(str, dex) : str;
	const monkCl = ctx.classLevels.find(c => c.cls.name === "Monk");
	const mdStr = monk ? (classTableText(monkCl.cls, "Martial Arts", monkCl.level) || "1d4") : null;
	out.push({name: "Unarmed Strike", prof: true, abil: monk && dex > str ? "dex" : "str", toHit: ua + state.pb, damage: monk ? `${mdStr || "1d6"} + ${ua} bludgeoning` : `${Math.max(1, 1 + str)} bludgeoning`, range: "5 ft.", props: [], mastery: []});
	return out;
}

// ---------------------------------------------------------------------------------------------
// Helpers for the UI

export function pointBuyCost (s) { return {8: 0, 9: 1, 10: 2, 11: 3, 12: 4, 13: 5, 14: 7, 15: 9}[s]; }
export const STANDARD_ARRAY = [15, 14, 13, 12, 10, 8];
