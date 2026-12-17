// Shared UI pieces: choice widgets, entity detail panels, searchable pickers.
import {esc, srcShort, srcFull, renderEntries, cap} from "../util.js";

const BIG_KINDS = new Set(["feat", "spell", "optfeature"]);

export function editionOf (ent) {
	if (ent?.edition === "one") return "2024";
	if (ent?.edition === "classic") return "2014";
	try { return SourceUtil.isClassicSource(ent.source) ? "2014" : "2024"; } catch { return ""; }
}

export function srcTag (source, ent) {
	if (!source) return "";
	const ed = ent ? editionOf(ent) : "";
	return `<span class="cb-src" title="${esc(srcFull(source))}${ed ? ` (${ed} rules)` : ""}">${esc(srcShort(source))}</span>`;
}

/** Full detail render for any entity kind using the 5etools renderers. */
export function detailHtml (kind, ent) {
	if (!ent) return "";
	const wrap = rows => `<table class="w-100 stats stats--book cb-stats"><tbody>${rows}</tbody></table>`;
	try {
		switch (kind) {
			case "race": return wrap(Renderer.race.getCompactRenderedString(ent));
			case "background": return wrap(Renderer.background.getCompactRenderedString(ent));
			case "feat": return wrap(Renderer.feat.getCompactRenderedString(ent));
			case "spell": return wrap(Renderer.spell.getCompactRenderedString(ent));
			case "item": return wrap(Renderer.item.getCompactRenderedString(ent));
			case "optfeature": return wrap(Renderer.optionalfeature.getCompactRenderedString(ent));
			case "class": return classDetail(ent);
			case "subclass": return subclassDetail(ent);
			default: return `<div class="cb-entries">${ent.name ? `<h4>${esc(ent.name)}</h4>` : ""}${renderEntries(ent.entries)}</div>`;
		}
	} catch (e) {
		console.warn(e);
		return `<div class="cb-entries"><h4>${esc(ent.name)}</h4>${renderEntries(ent.entries)}</div>`;
	}
}

function classDetail (cls) {
	const saves = (cls.proficiency || []).map(a => a.toUpperCase()).join(", ");
	const sp = cls.startingProficiencies || {};
	const strip = x => esc(Renderer.stripTags(typeof x === "string" ? x : (x.full || x.proficiency || "")));
	const rows = [];
	rows.push(`<p><b>Hit die:</b> d${cls.hd?.faces || "?"} &nbsp; <b>Saves:</b> ${saves || "—"} ${cls.spellcastingAbility ? `&nbsp; <b>Spellcasting:</b> ${cls.spellcastingAbility.toUpperCase()} (${esc(cls.casterProgression)})` : ""}</p>`);
	rows.push(`<p><b>Armor:</b> ${(sp.armor || []).map(strip).join(", ") || "none"} &nbsp; <b>Weapons:</b> ${(sp.weapons || []).map(strip).join(", ") || "none"}</p>`);
	if (sp.tools?.length) rows.push(`<p><b>Tools:</b> ${sp.tools.map(strip).join(", ")}</p>`);
	if (cls.multiclassing?.requirements) rows.push(`<p><b>Multiclass requirement:</b> ${esc(JSON.stringify(cls.multiclassing.requirements).replace(/[{}"[\]]/g, "").replace(/or:/, "").replace(/,/g, ", "))}</p>`);
	const lv = (cls.classFeatures || []).map((fs, i) => fs.length ? `<tr><td class="cb-lvl">${i + 1}</td><td>${fs.map(f => esc(f.name)).join(", ")}</td></tr>` : "").join("");
	rows.push(`<table class="cb-table cb-lvl-table"><thead><tr><th>Lvl</th><th>Features</th></tr></thead><tbody>${lv}</tbody></table>`);
	rows.push(`<details><summary>Feature text</summary>${(cls.classFeatures || []).flat().map(f => `<div class="cb-entries"><h5>${esc(f.name)} <small>(level ${f.level})</small></h5>${renderEntries(f.entries)}</div>`).join("")}</details>`);
	return `<div class="cb-classdetail"><h3>${esc(cls.name)} ${srcTag(cls.source, cls)}</h3>${rows.join("")}</div>`;
}

function subclassDetail (sub) {
	const feats = (sub.subclassFeatures || []).flat();
	return `<div class="cb-classdetail"><h3>${esc(sub.name)} ${srcTag(sub.source, sub)}</h3>${feats.map(f => `<div class="cb-entries">${f.name ? `<h5>${esc(f.name)} <small>(level ${f.level})</small></h5>` : ""}${renderEntries(f.entries)}</div>`).join("")}</div>`;
}

/** Render one choice widget. */
export function renderChoice (app, c) {
	const n = c.value.length;
	const head = `<div class="cb-choice-h"><span class="cb-choice-label">${esc(c.label)}</span><span class="cb-count ${c.pending ? "is-pending" : ""}">${n}/${c.count}</span></div>`;
	let body = "";
	const nonDisabled = c.options.filter(o => !o.disabled);
	const big = BIG_KINDS.has(c.kind) || c.options.length > 40;
	if (!big && c.count === 1 && c.options.length <= 60) {
		body = `<select class="cb-select" data-choice="${esc(c.id)}"><option value="">— choose —</option>${c.options.map(o => `<option value="${esc(o.v)}" ${c.value.includes(o.v) ? "selected" : ""} ${o.disabled && !c.value.includes(o.v) ? "disabled" : ""}>${esc(o.label)}${o.src ? ` [${esc(srcShort(o.src))}]` : ""}${o.note ? ` — ${esc(o.note)}` : ""}</option>`).join("")}</select>`;
		const sel = c.options.find(o => c.value.includes(o.v));
		if (sel?.ent && c.kind === "featureopt") body += `<div class="cb-inline-detail">${detailHtml("generic", sel.ent)}</div>`;
	} else if (!big) {
		body = `<div class="cb-chips">${c.options.map(o => {
			const on = c.value.includes(o.v);
			const dis = (o.disabled && !on) || (!on && n >= c.count && c.count > 1);
			return `<label class="cb-chip ${on ? "on" : ""} ${dis ? "dis" : ""}" title="${esc(o.note || "")}"><input type="checkbox" data-choice="${esc(c.id)}" value="${esc(o.v)}" ${on ? "checked" : ""} ${dis ? "disabled" : ""}>${esc(o.label)}${o.src ? ` <small>${esc(srcShort(o.src))}</small>` : ""}</label>`;
		}).join("")}</div>`;
	} else {
		body = bigList(app, c);
	}
	const stale = c.stale?.length ? `<div class="cb-warn">Saved selection no longer valid here: ${c.stale.map(esc).join(", ")}</div>` : "";
	const empty = !nonDisabled.length && !c.value.length ? `<div class="cb-muted">No options available with the enabled sources${c.options.length ? " (prerequisites not met)" : ""}.</div>` : "";
	return `<div class="cb-choice ${c.pending ? "pending" : ""}" data-cid="${esc(c.id)}" data-count="${c.count}">${head}${body}${empty}${stale}</div>`;
}

function bigList (app, c) {
	const ui = app.ui.choice[c.id] || (app.ui.choice[c.id] = {q: "", showAll: false, open: null, lvl: ""});
	const q = ui.q.trim().toLowerCase();
	const n = c.value.length;
	const unavailable = c.options.filter(o => o.disabled && !c.value.includes(o.v)).length;
	let opts = c.options.filter(o => ui.showAll || !o.disabled || c.value.includes(o.v));
	if (q) opts = opts.filter(o => o.label.toLowerCase().includes(q) || String(o.src || "").toLowerCase() === q);
	if (ui.lvl !== "" && c.kind === "spell") opts = opts.filter(o => o.note === (ui.lvl === "0" ? "Cantrip" : `Level ${ui.lvl}`));
	const selected = c.options.filter(o => c.value.includes(o.v));
	opts = opts.filter(o => !c.value.includes(o.v));
	const shown = opts.slice(0, 200);
	const lvls = c.kind === "spell" ? [...new Set(c.options.map(o => o.note))] : [];
	const row = (o) => {
		const on = c.value.includes(o.v);
		const dis = (o.disabled && !on) || (!on && n >= c.count && c.count > 1);
		const open = ui.open === o.v;
		const ent = o.ent || (c.kind === "spell" ? app.db.idx.spell.get(o.v) : c.kind === "feat" ? app.db.idx.feat.get(o.v) : null);
		return `<div class="cb-row ${on ? "on" : ""} ${o.unmet ? "unmet" : ""}">
			<label><input type="checkbox" data-choice="${esc(c.id)}" value="${esc(o.v)}" ${on ? "checked" : ""} ${dis ? "disabled" : ""}>
			<span class="cb-row-name">${esc(o.label)}</span></label> ${o.src ? srcTag(o.src, ent) : ""}
			${o.note ? `<span class="cb-row-note">${esc(o.note)}</span>` : ""}
			<button class="cb-link" data-act="choice-open" data-cid="${esc(c.id)}" data-v="${esc(o.v)}">${open ? "hide" : "details"}</button>
			${open && ent ? `<div class="cb-inline-detail">${detailHtml(c.kind === "featureopt" ? "generic" : c.kind, ent)}</div>` : ""}
		</div>`;
	};
	return `<div class="cb-big">
		<div class="cb-big-tools">
			<input type="search" class="cb-input" placeholder="Search ${c.options.length} options…" data-choice-q="${esc(c.id)}" value="${esc(ui.q)}">
			${lvls.length > 1 ? `<select class="cb-select cb-small" data-choice-lvl="${esc(c.id)}"><option value="">All levels</option>${lvls.map(l => `<option value="${l === "Cantrip" ? "0" : l.replace("Level ", "")}" ${ui.lvl === (l === "Cantrip" ? "0" : l.replace("Level ", "")) ? "selected" : ""}>${esc(l)}</option>`).join("")}</select>` : ""}
			${unavailable ? `<label class="cb-small"><input type="checkbox" data-choice-all="${esc(c.id)}" ${ui.showAll ? "checked" : ""}> show ${unavailable} unavailable</label>` : ""}
		</div>
		${selected.length ? `<div class="cb-big-selected">${selected.map(row).join("")}</div>` : ""}
		<div class="cb-big-list">${shown.map(row).join("")}${opts.length > shown.length ? `<div class="cb-muted">${opts.length - shown.length} more; refine the search</div>` : ""}</div>
	</div>`;
}

export function renderChoices (app, choices, {empty = ""} = {}) {
	if (!choices.length) return empty;
	return choices.map(c => renderChoice(app, c)).join("");
}

/**
 * Searchable entity picker with a detail pane.
 * cfg: {id, kind, list:[ent], selected:uid, action, label, extraFilter?}
 */
export function renderPicker (app, cfg) {
	const ui = app.ui.picker[cfg.id] || (app.ui.picker[cfg.id] = {q: "", src: "", ed: "", focus: null});
	const q = ui.q.trim().toLowerCase();
	let list = cfg.list;
	if (q) list = list.filter(e => e.name.toLowerCase().includes(q));
	if (ui.src) list = list.filter(e => e.source === ui.src);
	if (ui.ed) list = list.filter(e => editionOf(e) === ui.ed);
	const sources = [...new Set(cfg.list.map(e => e.source))].sort((a, b) => srcFull(a).localeCompare(srcFull(b)));
	const focusUid = ui.focus || cfg.selected;
	const focus = cfg.list.find(e => cfg.uidOf(e) === focusUid);
	const rows = list.slice(0, 400).map(e => {
		const u = cfg.uidOf(e);
		return `<div class="cb-prow ${u === cfg.selected ? "sel" : ""} ${u === focusUid ? "focus" : ""}" data-act="picker-focus" data-pid="${esc(cfg.id)}" data-v="${esc(u)}">
			<span>${esc(cfg.nameOf ? cfg.nameOf(e) : e.name)}</span>${srcTag(e.source, e)}</div>`;
	}).join("");
	return `<div class="cb-picker">
		<div class="cb-picker-list">
			<div class="cb-picker-tools">
				<input type="search" class="cb-input" placeholder="Search ${cfg.list.length}…" data-picker-q="${esc(cfg.id)}" value="${esc(ui.q)}">
				<select class="cb-select cb-small" data-picker-src="${esc(cfg.id)}"><option value="">All sources</option>${sources.map(s => `<option value="${esc(s)}" ${ui.src === s ? "selected" : ""}>${esc(srcFull(s))}</option>`).join("")}</select>
				<select class="cb-select cb-small" data-picker-ed="${esc(cfg.id)}"><option value="">Both rule sets</option><option value="2024" ${ui.ed === "2024" ? "selected" : ""}>2024 rules</option><option value="2014" ${ui.ed === "2014" ? "selected" : ""}>2014 rules</option></select>
			</div>
			<div class="cb-picker-rows">${rows || `<div class="cb-muted">Nothing matches.</div>`}${list.length > 400 ? `<div class="cb-muted">${list.length - 400} more…</div>` : ""}</div>
		</div>
		<div class="cb-picker-detail">
			${focus ? `<div class="cb-picker-actions">${cfg.selected === cfg.uidOf(focus) ? `<span class="cb-badge ok">Selected</span>` : `<button class="cb-btn primary" data-act="${esc(cfg.action)}" data-v="${esc(cfg.uidOf(focus))}">Choose ${esc(cfg.nameOf ? cfg.nameOf(focus) : focus.name)}</button>`}${cfg.extraActions ? cfg.extraActions(focus) : ""}</div>${detailHtml(cfg.kind, focus)}` : `<div class="cb-muted">Select an entry on the left to see its details.</div>`}
		</div>
	</div>`;
}

export function section (title, body, {sub = "", cls = ""} = {}) {
	return `<section class="cb-section ${cls}"><h2>${esc(title)}${sub ? ` <small>${sub}</small>` : ""}</h2>${body}</section>`;
}

export function warnings (state) {
	if (!state.warnings.length) return "";
	return `<div class="cb-warnbox">${[...new Set(state.warnings)].map(w => `<div>⚠ ${esc(w)}</div>`).join("")}</div>`;
}

export {cap};
