// Data layer: loads 5etools data through the site's own loaders (DataUtil, Renderer.item),
// which resolve _copy, subraces, class feature references and spell class lists.
import {uid, entUid, parseRef, SKILL_LIST} from "./util.js";

const SETTINGS_KEY = "cb.settings.v1";

export const DEFAULT_SETTINGS = {
	includeUniversesBeyond: true,   // official licensed crossovers (e.g. World of Warcraft)
	includeWebSupplements: true,    // free official WotC releases: Plane Shift, etc.
	includeSidekicks: false,        // TCE sidekick "classes"
	hideReprinted: false,           // hide 2014 items that have a 2024 reprint
	ignorePrereqs: false,           // allow picking options whose prerequisites are not met
	disabledSources: [],            // individual books switched off
};

export function loadSettings () {
	try { return {...DEFAULT_SETTINGS, ...JSON.parse(localStorage.getItem(SETTINGS_KEY) || "{}")}; } catch { return {...DEFAULT_SETTINGS}; }
}
export function saveSettings (s) {
	try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(s)); } catch { /* ignore */ }
}

/** Category of a source: official | ua | partnered | ub | web */
export function sourceCategory (source) {
	if (!source) return "official";
	if (!SourceUtil.isSiteSource(source)) return "homebrew";
	if (SourceUtil.isPrereleaseSource(source)) return "ua";
	if (SourceUtil.isPartneredSourceWotc(source)) return "partnered";
	if (SourceUtil.isUniversesBeyondSource(source)) return "ub";
	if (SourceUtil.isNonstandardSourceWotc(source)) return "web";
	return "official";
}

export function isSourceAllowed (source, settings) {
	const cat = sourceCategory(source);
	if (cat === "ua" || cat === "partnered" || cat === "homebrew") return false; // official content only
	if (cat === "ub" && !settings.includeUniversesBeyond) return false;
	if (cat === "web" && !settings.includeWebSupplements) return false;
	if (settings.disabledSources?.includes(source)) return false;
	return true;
}

/** Expand _versions (lineages, feat variants, dragon colours) into standalone entities. */
function withVersions (prop, list) {
	const out = [];
	for (const ent of list) {
		out.push(ent);
		let versions = [];
		try { versions = DataUtil.proxy.getVersions(prop, ent) || []; } catch { versions = []; }
		for (const v of versions) {
			v._versionOf = entUid(ent);
			v._versionBaseName = ent.name;
			out.push(v);
		}
		if (versions.length) ent._hasVersions = versions.map(v => entUid(v));
	}
	return out;
}

export class Database {
	constructor () {
		this.loaded = false;
		this.settings = loadSettings();
	}

	async load (onProgress = () => {}) {
		onProgress("classes");
		const cls = await DataUtil.class.loadJSON();
		this.allClasses = cls.class;
		this.allSubclasses = cls.subclass;

		onProgress("species");
		const rc = await DataUtil.race.loadJSON({isAddBaseRaces: true});
		this.allRaces = withVersions("race", rc.race);

		onProgress("backgrounds");
		this.allBackgrounds = withVersions("background", (await DataUtil.background.loadJSON()).background);

		onProgress("feats");
		this.allFeats = withVersions("feat", (await DataUtil.feat.loadJSON()).feat);

		onProgress("optional features");
		this.allOptFeatures = withVersions("optionalfeature", (await DataUtil.optionalfeature.loadJSON()).optionalfeature);

		onProgress("spells");
		this.allSpells = await DataUtil.spell.pLoadAll();

		onProgress("items");
		this.allItems = await Renderer.item.pBuildList();

		onProgress("languages");
		try { this.allLanguages = (await DataUtil.language.loadJSON()).language; } catch { this.allLanguages = []; }

		this.applySettings(this.settings);
		this.loaded = true;
	}

	applySettings (settings) {
		this.settings = settings;
		const ok = ent => isSourceAllowed(ent.source, settings) && !(settings.hideReprinted && ent.reprintedAs?.length);
		this.classes = this.allClasses.filter(c => ok(c) && (settings.includeSidekicks || !/Sidekick/.test(c.name)));
		this.subclasses = this.allSubclasses.filter(ok);
		this.races = this.allRaces.filter(ok);
		this.backgrounds = this.allBackgrounds.filter(ok);
		this.feats = this.allFeats.filter(ok);
		this.optFeatures = this.allOptFeatures.filter(ok);
		this.spells = this.allSpells.filter(ok);
		this.items = this.allItems.filter(ok);
		this.languages = this.allLanguages.filter(ok);

		// lookups over ALL data (saved characters may reference something filtered out later)
		this.idx = {};
		const put = (kind, list) => { const m = new Map(); for (const e of list) m.set(entUid(e), e); this.idx[kind] = m; };
		put("class", this.allClasses); put("subclass", this.allSubclasses.map(s => s)); put("race", this.allRaces);
		put("background", this.allBackgrounds); put("feat", this.allFeats); put("optfeature", this.allOptFeatures);
		put("spell", this.allSpells); put("item", this.allItems); put("language", this.allLanguages);
		// subclasses are keyed by class too
		this.subIdx = new Map();
		for (const s of this.allSubclasses) this.subIdx.set(`${uid(s.name, s.source)}@${s.className.toLowerCase()}|${s.classSource.toLowerCase()}`, s);
		// name-only lookups (first allowed match wins, preferring the given source)
		this.byName = {};
		for (const [kind, m] of Object.entries(this.idx)) {
			const n = new Map();
			for (const e of m.values()) {
				const k = String(e.name).toLowerCase();
				if (!n.has(k)) n.set(k, []);
				n.get(k).push(e);
			}
			this.byName[kind] = n;
		}
		this.allowedSources = [...new Set([...this.allClasses, ...this.allSubclasses, ...this.allRaces, ...this.allBackgrounds, ...this.allFeats, ...this.allOptFeatures, ...this.allSpells, ...this.allItems].map(e => e.source))]
			.filter(s => { const c = sourceCategory(s); return c !== "ua" && c !== "partnered" && c !== "homebrew"; })
			.sort((a, b) => { try { return Parser.sourceJsonToFull(a).localeCompare(Parser.sourceJsonToFull(b)); } catch { return a.localeCompare(b); } });
	}

	/** Find an entity by "name|source" reference (source optional). */
	find (kind, ref, defaultSource) {
		if (!ref) return null;
		const {name, source} = typeof ref === "string" ? parseRef(ref, defaultSource || "") : ref;
		const m = this.idx[kind];
		if (source) {
			const hit = m.get(uid(name, source));
			if (hit) return hit;
		}
		const list = this.byName[kind].get(name.toLowerCase());
		if (!list?.length) return null;
		if (source) { const h = list.find(e => e.source.toLowerCase() === source.toLowerCase()); if (h) return h; }
		return list.find(e => e.source === "PHB") || list.find(e => e.source === "XPHB") || list[0];
	}

	getSubclass (name, source, cls) {
		return this.subIdx.get(`${uid(name, source)}@${cls.name.toLowerCase()}|${cls.source.toLowerCase()}`)
			|| this.allSubclasses.find(s => s.name === name && s.source === source && s.className === cls.name);
	}

	/** Subclasses usable with a class: same class name, any edition (mixing allowed). */
	subclassesFor (cls) {
		const list = this.subclasses.filter(s => s.className === cls.name);
		// De-duplicate: 5etools sometimes lists the same subclass for both PHB and XPHB class sources
		const seen = new Map();
		for (const s of list) {
			const k = uid(s.name, s.source);
			const prev = seen.get(k);
			if (!prev || s.classSource === cls.source) seen.set(k, s);
		}
		return [...seen.values()].sort((a, b) => a.name.localeCompare(b.name));
	}

	/** Spell list for a class name (any edition). */
	spellsForClass (className, {includeVariant = true} = {}) {
		const n = className.toLowerCase();
		return this.spells.filter(sp => {
			const c = sp.classes || {};
			if (c.fromClassList?.some(x => x.name.toLowerCase() === n)) return true;
			if (includeVariant && c.fromClassListVariant?.some(x => x.name.toLowerCase() === n)) return true;
			return false;
		});
	}

	/** Filter spells with a 5etools filter string such as "level=0|class=Wizard|school=E;D". */
	filterSpells (filter) {
		const parts = String(filter).split("|").map(p => p.split("=")).filter(p => p.length === 2);
		let list = this.spells;
		for (const [kRaw, vRaw] of parts) {
			const k = kRaw.trim().toLowerCase();
			const vals = vRaw.split(";").map(v => v.trim().toLowerCase());
			if (k === "level") list = list.filter(sp => vals.includes(String(sp.level)));
			else if (k === "class") list = list.filter(sp => vals.some(v => sp.classes?.fromClassList?.some(c => c.name.toLowerCase() === v) || sp.classes?.fromClassListVariant?.some(c => c.name.toLowerCase() === v)));
			else if (k === "school") list = list.filter(sp => vals.includes(String(sp.school).toLowerCase()));
			else if (k === "source") list = list.filter(sp => vals.includes(sp.source.toLowerCase()));
			else if (k === "components & miscellaneous" || k === "miscellaneous") {
				if (vals.includes("ritual")) list = list.filter(sp => sp.meta?.ritual);
			} else if (k === "spell attack") list = list.filter(sp => vals.some(v => (sp.spellAttack || []).map(x => x.toLowerCase()).includes(v[0])));
			else if (k === "damage type") list = list.filter(sp => vals.some(v => (sp.damageInflict || []).includes(v)));
			else if (k === "subclass") { /* subclass-specific lists handled elsewhere */ }
		}
		return list;
	}

	/** Items filter string ("type=martial weapon|miscellaneous=mundane") used by weapon/tool choices. */
	filterItems (filter) {
		const parts = String(filter).split("|").map(p => p.split("=")).filter(p => p.length === 2);
		let list = this.items.filter(it => it._isBaseItem);
		for (const [kRaw, vRaw] of parts) {
			const k = kRaw.trim().toLowerCase(); const vals = vRaw.split(";").map(v => v.trim().toLowerCase());
			if (k === "type") list = list.filter(it => vals.some(v => (it._textTypes || []).includes(v) || String(it._entryType).toLowerCase() === v));
			else if (k === "property") list = list.filter(it => vals.some(v => (it.property || []).some(p => p.toLowerCase().startsWith(v))));
		}
		return list;
	}

	featsByCategory (cats) {
		const set = new Set(cats);
		return this.feats.filter(f => set.has(f.category));
	}

	optFeaturesByType (types) {
		const set = new Set(types);
		return this.optFeatures.filter(o => (o.featureType || []).some(t => set.has(t)));
	}

	standardLanguages () {
		const std = this.languages.filter(l => l.type === "standard");
		return [...new Set(std.map(l => l.name))].sort();
	}
	exoticLanguages () {
		const ex = this.languages.filter(l => l.type === "exotic" || l.type === "rare");
		return [...new Set(ex.map(l => l.name))].sort();
	}
	allLanguageNames () { return [...new Set(this.languages.map(l => l.name))].sort(); }
	skillList () { return SKILL_LIST; }
}
