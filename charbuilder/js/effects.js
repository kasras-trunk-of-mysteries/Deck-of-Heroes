// Hand-coded mechanics for features whose rules exist only as prose in the data.
// Each effect is keyed by feature / feat / trait name and, where names collide, by class or species.
// Anything not covered here can be entered under "Manual adjustments" in the app.
import {stripTags} from "./util.js";

/** Extra choices for prose-only features (expertise, bonus skills/languages). Returns null if none. */
export function featureCountsFor (f, cls) {
	const name = String(f.name || "").toLowerCase();
	const sub = String(f.subclassShortName || "").toLowerCase();
	const c = String(cls?.name || f.className || "").toLowerCase();
	if (name === "expertise") return {expertise: 2, tools: c === "rogue"};
	if (name === "scholar" && c === "wizard") return {expertise: 1, from: ["arcana", "history", "investigation", "medicine", "nature", "religion"]};
	if (name === "deft explorer" && c === "ranger") return {expertise: 1, languages: 2};
	if (name === "canny" && c === "ranger") return {expertise: 1, languages: 2};
	if (name === "primal knowledge" && c === "barbarian" && f.source === "XPHB") return {skills: 1, skillFrom: ["animal handling", "athletics", "intimidation", "nature", "perception", "survival"]};
	if (name === "bonus proficiencies" && c === "bard" && sub === "lore") return {skills: 3};
	if (name === "blessings of knowledge" && c === "cleric") return {languages: 2, skills: 2, skillFrom: ["arcana", "history", "nature", "religion"]};
	if (name === "survivalist" && c === "ranger") return {skills: 0};
	return null;
}

const lc = s => String(s || "").toLowerCase();

export function applyEffects (ctx) {
	const m = ctx.mods;
	const feats = ctx.feats.map(f => f.ent);
	const featNamed = n => feats.find(f => lc(f.name) === n);
	const features = ctx.features;
	const featNames = new Set();
	for (const f of features) { featNames.add(lc(f.name)); for (const n of f._nested || []) featNames.add(n); }
	const classFeature = (n, cls) => features.find(f => (lc(f.name) === n || (f._nested || []).includes(n)) && (!cls || lc(f.className) === cls));
	const species = lc(ctx.speciesEnt?._baseName || ctx.speciesEnt?.raceName || ctx.speciesEnt?.name);
	const lvl = ctx.totalLevel;

	// ---- Armor class formulas
	if (classFeature("unarmored defense", "barbarian")) m.acFormulas.push({label: "Unarmored Defense (10 + DEX + CON)", base: 10, abil: ["dex", "con"]});
	if (classFeature("unarmored defense", "monk")) m.acFormulas.push({label: "Unarmored Defense (10 + DEX + WIS)", base: 10, abil: ["dex", "wis"], noShield: true});
	if (classFeature("draconic resilience", "sorcerer")) {
		m.acFormulas.push({label: "Draconic Resilience (13 + DEX)", base: 13, abil: ["dex"]});
		m.hpPerLevel.push({from: "Draconic Resilience", value: c => c.classLevel("Sorcerer")});
	}
	if (featNames.has("natural armor") || featNames.has("armored casing") || featNames.has("chameleon carapace") || featNames.has("shell")) {
		if (species.includes("tortle")) m.acFormulas.push({label: "Natural Armor (17)", base: 17, abil: []});
		else if (species.includes("loxodon")) m.acFormulas.push({label: "Natural Armor (12 + CON)", base: 12, abil: ["con"]});
		else if (species.includes("locathah")) m.acFormulas.push({label: "Natural Armor (12 + DEX)", base: 12, abil: ["dex"]});
		else m.acFormulas.push({label: "Natural Armor (13 + DEX)", base: 13, abil: ["dex"]});
	}
	if (featNames.has("integrated protection")) m.ac.push({from: "Integrated Protection", value: 1});
	if (hasStyle(ctx, "defense")) m.ac.push({from: "Defense fighting style", value: 1, when: s => s.wearingArmor});
	if (featNamed("medium armor master")) m.dexCapMedium = 3;

	// ---- Attacks
	if (hasStyle(ctx, "archery")) m.attack.push({from: "Archery", value: 2, when: w => w.ranged});
	if (hasStyle(ctx, "dueling")) m.damage.push({from: "Dueling", value: 2, when: w => !w.ranged && !w.props.includes("two-handed")});
	if (hasStyle(ctx, "thrown weapon fighting")) m.damage.push({from: "Thrown Weapon Fighting", value: 2, when: w => w.props.includes("thrown")});

	// ---- Hit points
	if (featNamed("tough")) m.hpPerLevel.push({from: "Tough", value: c => 2 * c.totalLevel});
	if (featNames.has("dwarven toughness")) m.hpPerLevel.push({from: "Dwarven Toughness", value: c => c.totalLevel});
	if (featNamed("boon of fortitude")) m.hpFlat.push({from: "Boon of Fortitude", value: 40});

	// ---- Initiative / checks
	const alert = featNamed("alert");
	if (alert) m.init.push(alert.source === "PHB" ? {from: "Alert", value: () => 5} : {from: "Alert", value: s => s.pb, prof: true});
	if (classFeature("jack of all trades", "bard")) m.checkHalfPb.push("Jack of All Trades");
	const ra = classFeature("remarkable athlete", "fighter");
	if (ra && ra.source !== "XPHB" && ra.ent?.source !== "XPHB") {
		const v = Math.ceil(ctx.pb / 2);
		for (const s of ["athletics", "acrobatics", "sleight of hand", "stealth"]) if (!ctx.profs.skill.has(s)) m.skillBonus.push({skill: s, value: v, from: "Remarkable Athlete"});
		m.init.push({from: "Remarkable Athlete", value: () => v});
	}
	const obs = featNamed("observant");
	if (obs && obs.source === "PHB") { m.passive.push({skill: "perception", value: 5}); m.passive.push({skill: "investigation", value: 5}); }

	// ---- Speed
	const speedFeat = (n, v, cond) => { if (featNamed(n)) m.speed.push({from: cap1(n), value: s => (cond ? cond(s) : true) ? v : 0}); };
	speedFeat("mobile", 10); speedFeat("speedy", 10); speedFeat("boon of speed", 30);
	if (classFeature("fast movement", "barbarian")) m.speed.push({from: "Fast Movement", value: s => heavyArmor(ctx) ? 0 : 10});
	if (classFeature("roving", "ranger")) m.speed.push({from: "Roving", value: () => heavyArmor(ctx) ? 0 : 10});
	if (classFeature("unarmored movement", "monk")) {
		const monk = ctx.classLevel("Monk");
		const v = monk >= 18 ? 30 : monk >= 14 ? 25 : monk >= 10 ? 20 : monk >= 6 ? 15 : 10;
		m.speed.push({from: "Unarmored Movement", value: () => (anyArmor(ctx) || shieldOn(ctx)) ? 0 : v});
	}

	// ---- Level 20 capstones that raise ability scores (prose only)
	const capstone = (feat, cls, abils, amount, max) => {
		const f = classFeature(feat, cls);
		if (!f) return;
		for (const a of abils) { ctx.addAbility(a, amount, cap1(feat)); ctx.ability[a].max = Math.max(ctx.ability[a].max, max); }
	};
	capstone("primal champion", "barbarian", ["str", "con"], 4, classFeature("primal champion", "barbarian")?.ent?.source === "XPHB" ? 25 : 24);
	capstone("body and mind", "monk", ["dex", "wis"], 4, 25);

	// ---- Saving throws
	if (classFeature("aura of protection", "paladin")) m.saves.push({from: "Aura of Protection", value: Math.max(1, ctx.abilityMod("cha"))});
	if (classFeature("diamond soul", "monk") || classFeature("disciplined survivor", "monk")) for (const a of ["str", "dex", "con", "int", "wis", "cha"]) ctx.grant("save", a, "Diamond Soul");
	const sm = classFeature("slippery mind", "rogue");
	if (sm) { ctx.grant("save", "wis", "Slippery Mind"); if (sm.source === "XPHB" || sm.ent?.source === "XPHB") ctx.grant("save", "cha", "Slippery Mind"); }

	// ---- 2024 Divine Order / Primal Order
	const chosen = n => features.some(f => f.kind === "featureopt" && lc(f.name) === n);
	if (chosen("protector") && classFeature("divine order", "cleric")) { ctx.grant("weapon", "martial", "Protector"); ctx.grant("armor", "heavy", "Protector"); }
	if (chosen("thaumaturge") && classFeature("divine order", "cleric")) {
		(m.extraCantrips ||= {}).Cleric = ((m.extraCantrips.Cleric) || 0) + 1;
		const v = Math.max(1, ctx.abilityMod("wis"));
		m.skillBonus.push({skill: "arcana", value: v, from: "Thaumaturge"}, {skill: "religion", value: v, from: "Thaumaturge"});
	}
	if (chosen("warden") && classFeature("primal order", "druid")) { ctx.grant("weapon", "martial", "Warden"); ctx.grant("armor", "medium", "Warden"); }
	if (chosen("magician") && classFeature("primal order", "druid")) {
		(m.extraCantrips ||= {}).Druid = ((m.extraCantrips.Druid) || 0) + 1;
		const v = Math.max(1, ctx.abilityMod("wis"));
		m.skillBonus.push({skill: "arcana", value: v, from: "Magician"}, {skill: "nature", value: v, from: "Magician"});
	}

	// ---- Armor / weapon proficiencies written only in subclass prose ("Bonus Proficiency", "Training in War and Song"...)
	for (const f of namedEntries(features.filter(x => x.kind === "class"))) {
		if (!/proficienc|training/i.test(f.name)) continue;
		const text = lc(stripTags(JSON.stringify(f.entries || [])));
		if (!/proficiency with|proficient with|gain proficiency/.test(text)) continue;
		if (/heavy armor/.test(text)) ctx.grant("armor", "heavy", f.name);
		if (/medium armor/.test(text)) ctx.grant("armor", "medium", f.name);
		if (/\bshields?\b/.test(text)) ctx.grant("armor", "shield", f.name);
		if (/martial weapons/.test(text)) ctx.grant("weapon", "martial", f.name);
	}
}

function namedEntries (features) {
	const out = [];
	const walk = (list) => { for (const e of list || []) if (e && typeof e === "object") { if (e.name) out.push(e); if (e.entries && e.type !== "options") walk(e.entries); } };
	for (const f of features) { out.push(f); walk(f.entries); }
	return out;
}

function hasStyle (ctx, name) {
	return ctx.optFeatures.some(o => lc(o.ent.name) === name) || ctx.feats.some(f => lc(f.ent.name) === name && /^FS/.test(f.ent.category || ""))
		|| ctx.features.some(f => f.kind === "featureopt" && lc(f.name) === name);
}
function cap1 (s) { return s.replace(/\b\w/g, c => c.toUpperCase()); }
function eqArmorTypes (ctx) {
	return (ctx.char.inventory || []).filter(i => i.equipped).map(i => ctx.db.find("item", {name: i.name, source: i.source})).filter(Boolean).map(it => String(it.type || "").split("|")[0]);
}
function heavyArmor (ctx) { return eqArmorTypes(ctx).includes("HA"); }
function anyArmor (ctx) { return eqArmorTypes(ctx).some(t => ["LA", "MA", "HA"].includes(t)); }
function shieldOn (ctx) { return eqArmorTypes(ctx).includes("S"); }
