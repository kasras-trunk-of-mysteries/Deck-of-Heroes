// Spells, Equipment, and the Character Sheet (also used for printing).
import {ABILS, ABIL_NAME, SKILLS, esc, fmtMod, entUid, parseRef, srcShort, renderEntries, cap, ordinal, stripTags} from "../util.js";
import {spellLevelName, classTableText} from "../engine.js";
import {renderChoice, renderPicker, section, srcTag, detailHtml, warnings} from "./components.js";

// ------------------------------------------------------------------------------------- Spells
function spellOpts (list) {
	return list.slice().sort((a, b) => a.level - b.level || a.name.localeCompare(b.name)).map(sp => ({v: entUid(sp), label: sp.name, src: sp.source, note: spellLevelName(sp.level)}));
}
function pseudoChoice (app, key, slot, label, list, count) {
	const store = app.char.spells?.[key]?.[slot.split(".")[0]];
	const raw = slot.includes(".") ? (store?.[slot.split(".")[1]] || []) : (store || []);
	const opts = spellOpts(list);
	const valid = new Set(opts.map(o => o.v));
	const value = raw.filter(v => valid.has(v));
	// the same spell from two rulebooks counts once: block the other edition once one is picked
	const names = new Set(value.map(v => v.split("|")[0]));
	for (const o of opts) if (!value.includes(o.v) && names.has(o.label.toLowerCase())) { o.disabled = true; o.note = `${o.note} · other edition chosen`; }
	return {id: `spell:${key}:${slot}`, label, kind: "spell", options: opts, count, value, stale: raw.filter(v => !valid.has(v)), pending: value.length < Math.min(count, opts.length)};
}

export function pageSpells (app) {
	const {state} = app;
	const sc = state.spellcasting;
	const slotRow = sc.slots.some(n => n) ? `<table class="cb-table cb-slots"><thead><tr>${sc.slots.map((n, i) => n ? `<th>${ordinal(i + 1)}</th>` : "").join("")}</tr></thead><tbody><tr>${sc.slots.map(n => n ? `<td>${n}</td>` : "").join("")}</tr></tbody></table>` : "";
	const pact = sc.pact ? `<p><b>Pact Magic:</b> ${sc.pact.count} slot${sc.pact.count > 1 ? "s" : ""} of ${ordinal(sc.pact.level)} level (regain on a short rest)</p>` : "";
	let html = warnings(state);
	if (!sc.casters.length && !state.extraSpells.length) return html + section("Spells", `<p class="cb-muted">This character has no spellcasting yet. Spellcasting classes, subclasses (Eldritch Knight, Arcane Trickster), species traits and feats like Magic Initiate add spells here.</p>`);
	if (slotRow || pact) html += section("Spell slots", slotRow + pact + (state.classLevels.filter(c => c.casterInfo && c.casterInfo.progression !== "pact").length > 1 ? `<p class="cb-muted">Multiclass spell slots use the combined caster level.</p>` : ""));
	for (const c of sc.casters) {
		const below = l => c.list.filter(sp => sp.level >= 1 && sp.level <= l);
		const cantrips = c.list.filter(sp => sp.level === 0);
		const always = new Set(c.alwaysPrepared.map(entUid));
		const parts = [];
		parts.push(`<p>${c.ability ? `<b>Ability:</b> ${ABIL_NAME[c.ability]} · <b>Save DC</b> ${c.dc} · <b>Spell attack</b> ${fmtMod(c.attack)} · ` : ""}<b>Highest spell level:</b> ${c.maxLevel || "—"}</p>`);
		if (c.cantrips) parts.push(renderChoice(app, pseudoChoice(app, c.key, "cantrips", `Cantrips (${c.cantrips})`, cantrips, c.cantrips)));
		if (c.mode === "known" && c.count) parts.push(renderChoice(app, pseudoChoice(app, c.key, "known", `Spells known (${c.count})`, below(c.maxLevel), c.count)));
		if (c.mode === "prepared" && c.count) parts.push(renderChoice(app, pseudoChoice(app, c.key, "prepared", `Prepared spells (${c.count})`, below(c.maxLevel).filter(sp => !always.has(entUid(sp))), c.count)));
		if (c.mode === "book") {
			parts.push(renderChoice(app, pseudoChoice(app, c.key, "book", `Spellbook (${c.book} spells from level-ups; add copied spells via Manual)`, below(c.maxLevel), c.book + (app.char.spells?.[c.key]?.extraBook || 0))));
			const bookSpells = (app.char.spells?.[c.key]?.book || []).map(u => app.db.idx.spell.get(u)).filter(Boolean);
			if (c.count) parts.push(renderChoice(app, pseudoChoice(app, c.key, "prepared", `Prepared from spellbook (${c.count})`, bookSpells, c.count)));
			parts.push(`<label class="cb-small">Extra spells copied into the book: <input type="number" class="cb-input cb-num" min="0" max="200" data-extrabook="${esc(c.key)}" value="${app.char.spells?.[c.key]?.extraBook || 0}"></label>`);
		}
		for (const [lvl, n] of Object.entries(c.arcanum || {})) {
			parts.push(renderChoice(app, pseudoChoice(app, c.key, `arcanum.${lvl}`, `Mystic Arcanum: ${ordinal(Number(lvl))}-level spell`, c.list.filter(sp => sp.level === Number(lvl)), n)));
		}
		if (c.alwaysPrepared.length) parts.push(`<p><b>Always prepared:</b> ${c.alwaysPrepared.map(sp => `${esc(sp.name)} <small>(${spellLevelName(sp.level)})</small>`).join(", ")}</p>`);
		if (c.expandedUids.size) parts.push(`<p class="cb-muted">Expanded spell list from subclass: ${c.expandedUids.size} extra spells are included in the lists above.</p>`);
		html += section(`${c.label} spells`, parts.join(""), {sub: `${esc(c.mode === "book" ? "spellbook + prepare" : c.mode || "")}`});
	}
	const extra = state.extraSpells.filter(e => e.type !== "expanded" && !(e.casterKey && e.type === "prepared"));
	if (extra.length) {
		html += section("Other spells (species, feats, features)", `<table class="cb-table"><thead><tr><th>Spell</th><th>Level</th><th>How</th><th>Ability</th><th>From</th></tr></thead><tbody>${extra.map(e => `<tr><td>${esc(e.spell.name)} ${srcTag(e.spell.source, e.spell)}</td><td>${spellLevelName(e.spell.level)}</td><td>${esc(e.type === "innate" ? e.uses || "innate" : e.type === "known" ? (e.spell.level === 0 ? "cantrip known" : "known") : "always prepared")}</td><td>${e.ability ? e.ability.toUpperCase() : "—"}</td><td>${esc(e.from)}</td></tr>`).join("")}</tbody></table>`);
	}
	return html;
}

export function setSpellChoice (app, id, values) {
	const [, key, slot] = id.match(/^spell:(.+?):([\w.]+)$/) || [];
	if (!key) return;
	app.update(c => {
		c.spells[key] = c.spells[key] || {};
		if (slot.includes(".")) { const [a, b] = slot.split("."); c.spells[key][a] = c.spells[key][a] || {}; c.spells[key][a][b] = values; } else c.spells[key][slot] = values;
	});
}
export function getSpellChoice (app, id) {
	const [, key, slot] = id.match(/^spell:(.+?):([\w.]+)$/) || [];
	const s = app.char.spells?.[key] || {};
	if (slot?.includes(".")) { const [a, b] = slot.split("."); return s[a]?.[b] || []; }
	return s[slot] || [];
}

// ------------------------------------------------------------------------------------- Equipment
const ITEM_FILTERS = {
	"": "All items", weapon: "Weapons", armor: "Armor & shields", gear: "Adventuring gear & tools", magic: "Magic items",
};
function itemMatches (it, f) {
	if (!f) return true;
	const t = String(it.type || "").split("|")[0];
	if (f === "weapon") return !!it.weapon || ["M", "R"].includes(t);
	if (f === "armor") return ["LA", "MA", "HA", "S"].includes(t);
	if (f === "gear") return it.rarity === "none" && !it.weapon && !["LA", "MA", "HA", "S"].includes(t);
	if (f === "magic") return it.rarity && it.rarity !== "none";
	return true;
}

export function pageEquipment (app) {
	const {char, state, db} = app;
	const inv = char.inventory;
	const attuned = inv.filter(i => i.attuned).length;
	const rows = inv.map((it, i) => {
		const ent = db.find("item", {name: it.name, source: it.source});
		const t = String(ent?.type || "").split("|")[0];
		const equipable = ent && (ent.weapon || ["LA", "MA", "HA", "S"].includes(t) || ent.bonusAc || ent.reqAttune || ent.wondrous || ent.ac);
		const open = app.ui.invOpen === i;
		return `<tr>
			<td>${esc(it.name)} ${it.source ? srcTag(it.source, ent) : `<small class="cb-muted">custom</small>`} ${ent ? `<button class="cb-link" data-act="inv-open" data-i="${i}">${open ? "hide" : "details"}</button>` : ""}
				${open && ent ? `<div class="cb-inline-detail">${detailHtml("item", ent)}</div>` : ""}
				${it.notes ? `<div class="cb-muted">${esc(it.notes)}</div>` : ""}</td>
			<td><input type="number" class="cb-input cb-num" min="0" data-inv-qty="${i}" value="${it.qty ?? 1}"></td>
			<td>${equipable || !ent ? `<input type="checkbox" data-inv-eq="${i}" ${it.equipped ? "checked" : ""}>` : ""}</td>
			<td>${ent?.reqAttune ? `<input type="checkbox" data-inv-att="${i}" ${it.attuned ? "checked" : ""}>` : ""}</td>
			<td>${ent?.weight ? `${(ent.weight * (it.qty ?? 1)).toFixed(1).replace(/\.0$/, "")} lb` : ""}</td>
			<td><button class="cb-btn sm danger" data-act="inv-remove" data-i="${i}">✕</button></td></tr>`;
	}).join("");
	const weight = inv.reduce((s, it) => s + ((db.find("item", {name: it.name, source: it.source})?.weight || 0) * (it.qty ?? 1)), 0);
	const carry = state.abilities.str.total * 15;
	const ui = app.ui.items || (app.ui.items = {type: ""});
	const list = db.items.filter(it => itemMatches(it, ui.type));
	const cur = char.currency;
	return `${warnings(state)}
	${section("Inventory", `${inv.length ? `<table class="cb-table cb-inv"><thead><tr><th>Item</th><th>Qty</th><th>Equipped</th><th>Attuned</th><th>Weight</th><th></th></tr></thead><tbody>${rows}</tbody></table>` : `<p class="cb-muted">No items yet. Add starting equipment below or search the item list.</p>`}
		<p>Attuned: <b class="${attuned > 3 ? "cb-warn" : ""}">${attuned}/3</b> · Carried: <b>${weight.toFixed(1).replace(/\.0$/, "")} lb</b> of ${carry} lb capacity · AC now <b>${state.ac.value}</b></p>
		<div class="cb-form"><label>Add custom item <input class="cb-input" data-custom-item placeholder="e.g. Letter from my mentor"></label><button class="cb-btn" data-act="add-custom-item">Add</button></div>`)}
	${section("Currency", `<div class="cb-form cb-currency">${["pp", "gp", "ep", "sp", "cp"].map(k => `<label>${k.toUpperCase()} <input type="number" class="cb-input cb-num" data-cur="${k}" value="${cur[k] || 0}"></label>`).join("")}</div>`)}
	${startingEquipment(app)}
	${section("Add items", `<div class="cb-form"><label>Show <select class="cb-select" data-itemtype>${Object.entries(ITEM_FILTERS).map(([k, v]) => `<option value="${k}" ${ui.type === k ? "selected" : ""}>${v}</option>`).join("")}</select></label></div>
		${renderPicker(app, {id: "item", kind: "item", list, selected: null, action: "add-item", uidOf: entUid})}`)}`;
}

const EQUIP_TYPE = {
	weaponSimple: "simple weapon", weaponMartial: "martial weapon", weaponSimpleMelee: "simple melee weapon", weaponMartialMelee: "martial melee weapon",
	weaponSimpleRanged: "simple ranged weapon", weaponMartialRanged: "martial ranged weapon", instrumentMusical: "musical instrument", toolArtisan: "artisan's tools",
	setGaming: "gaming set", focusSpellcastingArcane: "arcane focus", focusSpellcastingDruidic: "druidic focus", focusSpellcastingHoly: "holy symbol",
};
function describeEquipItem (x) {
	if (typeof x === "string") { const r = parseRef(x); return cap(r.name); }
	if (x.item) return `${x.quantity > 1 ? `${x.quantity}× ` : ""}${cap(parseRef(x.displayName || x.item).name)}${x.containsValue ? ` (with ${x.containsValue / 100} gp)` : ""}`;
	if (x.equipmentType) return `${x.quantity > 1 ? `${x.quantity}× ` : ""}any ${EQUIP_TYPE[x.equipmentType] || x.equipmentType.replace(/([A-Z])/g, " $1").toLowerCase()}`;
	if (x.special) return `${x.quantity > 1 ? `${x.quantity}× ` : ""}${x.special}`;
	if (x.value != null) return `${x.value / 100} gp`;
	return JSON.stringify(x);
}

function equipBlocks (src) {
	if (!src) return [];
	const data = Array.isArray(src) ? src : src.defaultData || [];
	return data;
}

function startingEquipment (app) {
	const {state} = app;
	const sources = [];
	const first = state.classLevels.find(c => c.primary);
	if (first?.cls.startingEquipment) sources.push({key: "class", label: `${first.cls.name} (starting class)`, blocks: equipBlocks(first.cls.startingEquipment)});
	if (state.bgEnt?.startingEquipment) sources.push({key: "bg", label: `${state.bgEnt.name} (background)`, blocks: equipBlocks(state.bgEnt.startingEquipment)});
	if (!sources.length) return "";
	const ui = app.ui.start || (app.ui.start = {});
	const body = sources.map(s => {
		const blocks = s.blocks.map((b, bi) => {
			const keys = Object.keys(b);
			if (keys.length === 1 && keys[0] === "_") return `<li>${b._.map(describeEquipItem).map(esc).join(", ")}</li>`;
			const pick = ui[`${s.key}:${bi}`] ?? keys[0];
			return `<li>${keys.map(k => `<label class="cb-check"><input type="radio" name="se-${s.key}-${bi}" data-start="${s.key}:${bi}" value="${esc(k)}" ${pick === k ? "checked" : ""}> <b>(${esc(k.toUpperCase())})</b> ${b[k].map(describeEquipItem).map(esc).join(", ")}</label>`).join("")}</li>`;
		}).join("");
		return `<div class="cb-start"><h4>${esc(s.label)}</h4><ul>${blocks}</ul><button class="cb-btn" data-act="add-start" data-src="${s.key}">Add these to inventory</button></div>`;
	}).join("");
	return section("Starting equipment", `${body}<p class="cb-muted">"Any …" entries are added as placeholders; replace them with a specific item from the list below.</p>`);
}

export function addStartingEquipment (app, srcKey) {
	const {state, db} = app;
	const src = srcKey === "class" ? state.classLevels.find(c => c.primary)?.cls.startingEquipment : state.bgEnt?.startingEquipment;
	const blocks = equipBlocks(src);
	const ui = app.ui.start || {};
	app.update(c => {
		blocks.forEach((b, bi) => {
			const keys = Object.keys(b);
			const k = keys.length === 1 ? keys[0] : (ui[`${srcKey}:${bi}`] ?? keys[0]);
			for (const x of b[k] || []) {
				if (typeof x === "string" || x.item) {
					const ref = parseRef(typeof x === "string" ? x : x.item);
					const ent = db.find("item", ref, "PHB");
					c.inventory.push({name: ent?.name || cap(ref.name), source: ent?.source || "", qty: x.quantity || 1, equipped: false});
					if (x.containsValue) c.currency.gp = (c.currency.gp || 0) + x.containsValue / 100;
				} else if (x.value != null) {
					c.currency.gp = Math.round(((c.currency.gp || 0) + x.value / 100) * 100) / 100;
				} else if (x.special) {
					c.inventory.push({name: cap(x.special), source: "", qty: x.quantity || 1});
				} else if (x.equipmentType) {
					c.inventory.push({name: `(choose) ${describeEquipItem(x).replace(/^\d+× /, "")}`, source: "", qty: x.quantity || 1, notes: "Placeholder: replace with a specific item"});
				}
			}
		});
	});
	app.toast("Starting equipment added.");
}

// ------------------------------------------------------------------------------------- Sheet
export function pageSheet (app, {print = false} = {}) {
	const {char, state, db} = app;
	const classes = state.classLevels.map(c => `${c.cls.name}${c.subEnt ? ` (${c.subEnt.shortName || c.subEnt.name})` : ""} ${c.level}`).join(" / ") || "No class";
	const abil = ABILS.map(a => `<div class="sh-abil"><div class="sh-abil-n">${a.toUpperCase()}</div><div class="sh-abil-m">${fmtMod(state.abilities[a].mod)}</div><div class="sh-abil-s">${state.abilities[a].total}</div></div>`).join("");
	const saves = ABILS.map(a => `<li><span class="dot ${state.saves[a].prof ? "on" : ""}"></span>${fmtMod(state.saves[a].total)} ${ABIL_NAME[a]}</li>`).join("");
	const skills = Object.entries(state.skills).map(([s, v]) => `<li><span class="dot ${v.exp ? "exp" : v.prof ? "on" : ""}"></span>${fmtMod(v.total)} ${cap(s)} <small>(${v.ability.toUpperCase()})</small></li>`).join("");
	const list = (m) => [...m.keys()].map(cap).join(", ") || "—";
	const speed = Object.entries(state.speed).filter(([k, v]) => k !== "mods" && typeof v === "number").map(([k, v]) => k === "walk" ? `${v} ft.` : `${k} ${v} ft.`).join(", ");
	const senses = Object.entries(state.senses).map(([k, v]) => `${cap(k)} ${v} ft.`).join(", ");
	const attacks = state.attacks.map(a => `<tr><td>${esc(a.name)}${a.prof ? "" : ` <small class="cb-warn">not proficient</small>`}</td><td>${fmtMod(a.toHit)}</td><td>${esc(a.damage)}${a.versatile ? ` <small>(two hands ${esc(a.versatile)})</small>` : ""}</td><td><small>${esc([a.range, ...a.props].filter(Boolean).join(", "))}${a.mastery.length ? ` · Mastery: ${esc(a.mastery.join(", "))}` : ""}</small></td></tr>`).join("");
	const spellAttacks = state.spellcasting.casters.map(c => `<tr><td>${esc(c.label)} spells</td><td>${fmtMod(c.attack)}</td><td>Save DC ${c.dc}</td><td><small>${c.ability?.toUpperCase() || ""}</small></td></tr>`).join("");

	// spells by level
	const spellRows = [];
	for (const c of state.spellcasting.casters) {
		const s = char.spells?.[c.key] || {};
		const prepared = new Set([...(s.prepared || []), ...(s.known || [])]);
		const uids = [...new Set([...(s.cantrips || []), ...(s.known || []), ...(s.prepared || []), ...(c.mode === "book" ? (s.book || []) : []), ...Object.values(s.arcanum || {}).flat()])];
		const spells = uids.map(u => db.idx.spell.get(u)).filter(Boolean);
		for (const sp of c.alwaysPrepared) spells.push({...sp, _always: true});
		const byLvl = {};
		for (const sp of spells) (byLvl[sp.level] ||= []).push(sp);
		const lines = Object.keys(byLvl).sort((a, b) => a - b).map(l => `<div class="sh-splvl"><b>${l === "0" ? "Cantrips" : `${ordinal(Number(l))}${state.spellcasting.slots[l - 1] ? ` (${state.spellcasting.slots[l - 1]} slots)` : ""}`}:</b> ${byLvl[l].sort((a, b) => a.name.localeCompare(b.name)).map(sp => `${esc(sp.name)}${sp._always ? "*" : c.mode === "book" && sp.level > 0 && !prepared.has(entUid(sp)) ? "°" : ""}`).join(", ")}</div>`).join("");
		spellRows.push(`<div class="sh-caster"><h4>${esc(c.label)} — DC ${c.dc}, attack ${fmtMod(c.attack)}</h4>${lines || "<i>No spells chosen yet</i>"}</div>`);
	}
	const extra = state.extraSpells.filter(e => e.type !== "expanded" && !(e.casterKey && e.type === "prepared"));
	if (extra.length) spellRows.push(`<div class="sh-caster"><h4>Other spells</h4>${extra.map(e => `${esc(e.spell.name)} <small>(${esc(e.type === "innate" ? e.uses || "innate" : e.type)}${e.ability ? `, ${e.ability.toUpperCase()}` : ""}; ${esc(e.from)})</small>`).join(", ")}</div>`);
	const pact = state.spellcasting.pact ? `<div>Pact slots: ${state.spellcasting.pact.count} × ${ordinal(state.spellcasting.pact.level)} level</div>` : "";

	const featureList = state.features.filter(f => ["class", "featureopt", "optfeature", "feat"].includes(f.kind));
	const speciesTraits = (state.speciesEnt?.entries || []).filter(e => e?.name).map(e => e.name);
	const res = [...state.resist.keys()];
	const inv = char.inventory.map(i => `${esc(i.name)}${(i.qty ?? 1) > 1 ? ` ×${i.qty}` : ""}${i.equipped ? " (E)" : ""}${i.attuned ? " (A)" : ""}`).join(", ");
	const cur = char.currency;
	const showText = app.ui.sheetText ?? true;
	return `<div class="sheet ${print ? "print" : ""}">
		${print ? "" : `<div class="cb-noprint cb-sheet-tools"><button class="cb-btn primary" data-act="print">Print / Save as PDF</button> <label class="cb-check"><input type="checkbox" data-sheettext ${showText ? "checked" : ""}> Include full feature text</label> ${state.pendingCount ? `<span class="cb-badge warn">${state.pendingCount} choice${state.pendingCount > 1 ? "s" : ""} still open</span>` : ""}</div>${warnings(state)}`}
		<div class="sh-head">
			<div class="sh-name">${esc(char.name || "Unnamed")}</div>
			<div class="sh-meta">
				<div><b>${esc(classes)}</b> · Level ${state.level}</div>
				<div>${esc(state.speciesEnt?.name.replace(/; /, " — ") || "No species")} · ${esc(state.bgEnt?.name || "No background")}${char.alignment ? ` · ${esc(char.alignment)}` : ""}${char.player ? ` · Player: ${esc(char.player)}` : ""}</div>
			</div>
		</div>
		<div class="sh-grid">
			<div class="sh-col">
				<div class="sh-abils">${abil}</div>
				<div class="sh-box"><div class="sh-box-t">Proficiency bonus</div><div class="sh-big">${fmtMod(state.pb)}</div></div>
				<div class="sh-box"><div class="sh-box-t">Saving throws</div><ul class="sh-list">${saves}</ul>${state.mods.saves.length ? `<small>${state.mods.saves.map(m => `${m.from} +${m.value}`).join(", ")} included</small>` : ""}</div>
				<div class="sh-box"><div class="sh-box-t">Skills <small>● proficient ◆ expertise</small></div><ul class="sh-list">${skills}</ul></div>
				<div class="sh-box"><div class="sh-box-t">Passive</div>Perception ${state.passive.perception} · Investigation ${state.passive.investigation} · Insight ${state.passive.insight}</div>
			</div>
			<div class="sh-col">
				<div class="sh-stats">
					<div class="sh-stat"><div class="sh-big">${state.ac.value}</div><div>Armor Class</div><small>${esc(state.ac.base.label)}${state.ac.shield ? " + shield" : ""}${state.ac.magic ? ` + ${state.ac.magic} magic` : ""}${state.ac.mods.map(m => ` + ${m.value} ${m.from}`).join("")}${state.ac.manual ? ` + ${state.ac.manual} manual` : ""}</small></div>
					<div class="sh-stat"><div class="sh-big">${fmtMod(state.initiative)}</div><div>Initiative</div></div>
					<div class="sh-stat"><div class="sh-big">${esc(speed)}</div><div>Speed</div></div>
					<div class="sh-stat"><div class="sh-big">${state.hp.max}</div><div>Hit Point Max</div><small>Hit dice: ${state.classLevels.map(c => `${c.level}d${c.cls.hd?.faces}`).join(" + ")}</small></div>
				</div>
				<div class="sh-box"><div class="sh-box-t">Attacks</div><table class="sh-table"><thead><tr><th>Name</th><th>Hit</th><th>Damage</th><th>Notes</th></tr></thead><tbody>${attacks}${spellAttacks}</tbody></table></div>
				<div class="sh-box"><div class="sh-box-t">Proficiencies & languages</div>
					<div><b>Armor:</b> ${esc(list(state.profs.armor))}</div><div><b>Weapons:</b> ${esc(list(state.profs.weapon))}</div>
					<div><b>Tools:</b> ${esc([...state.profs.tool.keys()].map(t => cap(t) + (state.expertise.has(t) ? " (expertise)" : "")).join(", ") || "—")}</div><div><b>Languages:</b> ${esc(list(state.profs.lang))}</div>
					${state.masteries.length ? `<div><b>Weapon mastery:</b> ${esc(state.masteries.map(cap).join(", "))}</div>` : ""}
				</div>
				<div class="sh-box"><div class="sh-box-t">Defenses & senses</div>
					<div><b>Size:</b> ${esc((state.size || []).map(s => ({T: "Tiny", S: "Small", M: "Medium", L: "Large"}[s] || s)).join("/"))} · <b>Type:</b> ${esc(state.creatureType || "—")}</div>
					${senses ? `<div><b>Senses:</b> ${esc(senses)}</div>` : ""}
					${res.length ? `<div><b>Resistances:</b> ${esc(res.map(cap).join(", "))}</div>` : ""}
					${state.immune.size ? `<div><b>Immunities:</b> ${esc([...state.immune.keys()].map(cap).join(", "))}</div>` : ""}
					${state.condImmune.size ? `<div><b>Condition immunities:</b> ${esc([...state.condImmune.keys()].map(cap).join(", "))}</div>` : ""}
				</div>
				<div class="sh-box"><div class="sh-box-t">Equipment</div><div>${inv || "—"}</div><div><b>Coins:</b> ${["pp", "gp", "ep", "sp", "cp"].filter(k => cur[k]).map(k => `${cur[k]} ${k}`).join(", ") || "—"}</div></div>
			</div>
			<div class="sh-col">
				<div class="sh-box"><div class="sh-box-t">Features & traits</div>
					${speciesTraits.length ? `<div><b>${esc(state.speciesEnt.name.replace(/; /, " — "))}:</b> ${esc(speciesTraits.join(", "))}</div>` : ""}
					${state.feats.length ? `<div><b>Feats:</b> ${esc(state.feats.map(f => f.ent.name).join(", "))}</div>` : ""}
					<ul class="sh-feats">${featureList.filter(f => f.kind !== "feat").map(f => `<li>${esc(f.name)}${f.level ? ` <small>(${esc(f.className || "")} ${f.level})</small>` : ""}${classTableExtra(f, state)}</li>`).join("")}</ul>
				</div>
				${spellRows.length ? `<div class="sh-box"><div class="sh-box-t">Spellcasting</div>${pact}${spellRows.join("")}<small>* always prepared · ° in spellbook, not prepared</small></div>` : ""}
				${char.notes ? `<div class="sh-box"><div class="sh-box-t">Notes</div><div class="sh-notes">${esc(char.notes)}</div></div>` : ""}
			</div>
		</div>
		${showText ? `<div class="sh-fulltext"><h3>Feature details</h3>${[state.speciesEnt ? {name: state.speciesEnt.name, entries: state.speciesEnt.entries, from: "Species"} : null, state.bgEnt ? {name: state.bgEnt.name, entries: state.bgEnt.entries, from: "Background"} : null, ...state.features.filter(f => ["class", "featureopt", "optfeature", "feat"].includes(f.kind))].filter(Boolean).map(f => `<div class="sh-ft"><h4>${esc(f.name)} <small>${esc(f.from || "")}</small></h4>${renderEntries(f.entries)}</div>`).join("")}</div>` : ""}
	</div>`;
}

function classTableExtra (f, state) {
	// show scaling values (e.g. Rage uses, Sneak Attack dice) next to features that have a matching table column
	const cl = state.classLevels.find(c => c.cls.name === f.className);
	if (!cl) return "";
	const v = classTableText(cl.cls, f.name, cl.level) || classTableText(cl.cls, f.name.replace(/s$/, "") + "s", cl.level);
	return v ? ` — <b>${esc(v)}</b>` : "";
}
