// Feats, All choices, Manual adjustments, Sources & rules settings, Characters (roster).
import {ABILS, SKILL_LIST, ALL_TOOLS, esc, srcFull, srcShort, renderEntries, cap} from "../util.js";
import {sourceCategory, DEFAULT_SETTINGS} from "../data.js";
import {renderChoices, section, srcTag, detailHtml, warnings} from "./components.js";

// ------------------------------------------------------------------------------------- Feats
export function pageFeats (app) {
	const {char, state} = app;
	const extra = state.choices.filter(c => c.id.startsWith("x:"));
	const list = state.feats.map(f => `<details class="cb-feat"><summary>${esc(f.ent.name)} ${srcTag(f.ent.source, f.ent)} <small class="cb-muted">via ${esc(f.via || "")}</small></summary>${detailHtml("feat", f.ent)}</details>`).join("");
	const opt = state.optFeatures.map(o => `<details class="cb-feat"><summary>${esc(o.ent.name)} ${srcTag(o.ent.source, o.ent)} <small class="cb-muted">${esc(o.via || "")}</small></summary>${detailHtml("optfeature", o.ent)}</details>`).join("");
	return `${warnings(state)}
	${section("Feats", list || `<p class="cb-muted">No feats yet. Feats come from species, backgrounds, ability score improvements, fighting styles and epic boons. Choose them on those pages.</p>`)}
	${opt ? section("Invocations, maneuvers, metamagic and other options", opt) : ""}
	${section("Extra feats (DM rewards, house rules)", `<p><button class="cb-btn" data-act="extra-feat-add">Add an extra feat slot</button> ${char.extraFeats ? `<button class="cb-btn danger" data-act="extra-feat-remove">Remove last slot</button>` : ""}</p><div class="cb-choices">${renderChoices(app, extra)}</div>`)}`;
}

// ------------------------------------------------------------------------------------- All choices
const SECTION_NAME = {species: "Species", background: "Background", class: "Classes", asi: "Ability score improvements", feats: "Feats", other: "Other"};
export function pageChoices (app) {
	const {state} = app;
	const ui = app.ui.choicesPage || (app.ui.choicesPage = {onlyPending: true});
	let list = state.choices;
	if (ui.onlyPending) list = list.filter(c => c.pending);
	const groups = {};
	for (const c of list) (groups[c.section] ||= []).push(c);
	const subs = state.classLevels.filter(c => c.needsSubclass);
	return `${warnings(state)}
	${section("Choices", `<label class="cb-check"><input type="checkbox" data-onlypending ${ui.onlyPending ? "checked" : ""}> Show only open choices</label>
		${subs.length ? `<div class="cb-warnbox">${subs.map(c => `<div>Choose a ${esc((c.cls.subclassTitle || "subclass").toLowerCase())} for ${esc(c.cls.name)} on the <a href="#classes">Classes page</a>.</div>`).join("")}</div>` : ""}
		${spellPendingNote(state)}
		${Object.keys(groups).length ? "" : `<p class="cb-ok">Everything is chosen. 🎉</p>`}`)}
	${Object.entries(groups).map(([sec, cs]) => section(SECTION_NAME[sec] || sec, `<div class="cb-choices">${renderChoices(app, cs)}</div>`)).join("")}`;
}
function spellPendingNote (state) {
	return state.spellPending ? `<div class="cb-warnbox"><div>Spells still to pick: see the <a href="#spells">Spells page</a>.</div></div>` : "";
}

// ------------------------------------------------------------------------------------- Manual adjustments
export function pageManual (app) {
	const {char, state} = app;
	const ov = char.overrides;
	const multi = (field, options, label) => `<div class="cb-choice"><div class="cb-choice-h"><span>${esc(label)}</span></div><div class="cb-chips">${options.map(o => `<label class="cb-chip ${ov[field].includes(o) ? "on" : ""}"><input type="checkbox" data-ov-list="${field}" value="${esc(o)}" ${ov[field].includes(o) ? "checked" : ""}>${esc(cap(o))}</label>`).join("")}</div></div>`;
	const num = (field, label) => `<label>${esc(label)} <input type="number" class="cb-input cb-num" data-ov-num="${field}" value="${ov[field] || 0}"></label>`;
	const txt = (field, label, ph) => `<label>${esc(label)} <input class="cb-input" data-ov-text="${field}" value="${esc((ov[field] || []).join(", "))}" placeholder="${esc(ph)}"></label>`;
	return `${warnings(state)}
	${section("Manual adjustments", `<p class="cb-muted">Use these for anything the builder does not apply automatically: magic item effects, blessings, DM rulings, or features whose mechanics are only described in text. Everything here is added on top of the calculated values.</p>
		<div class="cb-form">${ABILS.map(a => `<label>${a.toUpperCase()} bonus <input type="number" class="cb-input cb-num" data-ov-abil="${a}" value="${ov.abilityBonus[a] || 0}"></label>`).join("")}</div>
		<div class="cb-form">${num("acBonus", "AC bonus")}${num("hpBonus", "HP bonus")}${num("hpPerLevel", "HP per level")}${num("speedBonus", "Speed bonus (ft.)")}${num("initBonus", "Initiative bonus")}${num("saveBonus", "Bonus to all saves")}</div>
		${multi("skillProf", SKILL_LIST, "Extra skill proficiencies")}
		${multi("skillExpert", SKILL_LIST, "Extra skill expertise")}
		${multi("saves", ABILS, "Extra saving throw proficiencies")}
		${multi("armor", ["light", "medium", "heavy", "shield"], "Extra armor proficiencies")}
		<div class="cb-form">${txt("weapons", "Extra weapon proficiencies", "e.g. martial, hand crossbow")}${txt("tools", "Extra tool proficiencies", "e.g. thieves' tools")}${txt("languages", "Extra languages", "e.g. Draconic, Sylvan")}${txt("resist", "Extra resistances", "e.g. fire, cold")}</div>`)}
	${section("Notes", `<textarea class="cb-input cb-notes" data-field="notes" rows="10" placeholder="Backstory, personality, allies, campaign notes… (shown on the sheet)">${esc(char.notes)}</textarea>`)}`;
}

// ------------------------------------------------------------------------------------- Settings
export function pageSettings (app) {
	const {db} = app;
	const s = db.settings;
	const ui = app.ui.settings || (app.ui.settings = {q: ""});
	const cats = {official: "Official books", ub: "Universes Beyond (official crossovers)", web: "Free official web supplements (Plane Shift etc.)"};
	const bySrc = {};
	for (const src of db.allowedSources) (bySrc[sourceCategory(src)] ||= []).push(src);
	const q = ui.q.toLowerCase();
	const books = Object.entries(cats).map(([cat, label]) => {
		const list = (bySrc[cat] || []).filter(src => !q || srcFull(src).toLowerCase().includes(q) || src.toLowerCase().includes(q));
		if (!list.length) return "";
		return `<h3>${esc(label)}</h3><div class="cb-books">${list.map(src => `<label class="cb-check"><input type="checkbox" data-book="${esc(src)}" ${s.disabledSources.includes(src) ? "" : "checked"}> ${esc(srcFull(src))} <small>(${esc(srcShort(src))})</small></label>`).join("")}</div>`;
	}).join("");
	return `${section("Content", `<p class="cb-muted">Only official content is loaded. Unearthed Arcana playtests and partnered third-party books are excluded.</p>
		<div class="cb-form cb-col">
		<label class="cb-check"><input type="checkbox" data-setting="includeUniversesBeyond" ${s.includeUniversesBeyond ? "checked" : ""}> Include Universes Beyond books (official licensed crossovers)</label>
		<label class="cb-check"><input type="checkbox" data-setting="includeWebSupplements" ${s.includeWebSupplements ? "checked" : ""}> Include free official web supplements (Plane Shift, etc.)</label>
		<label class="cb-check"><input type="checkbox" data-setting="includeSidekicks" ${s.includeSidekicks ? "checked" : ""}> Show sidekick classes (Tasha's)</label>
		<label class="cb-check"><input type="checkbox" data-setting="hideReprinted" ${s.hideReprinted ? "checked" : ""}> Hide older versions that were reprinted (e.g. 2014 spells reprinted in 2024)</label>
		<label class="cb-check"><input type="checkbox" data-setting="ignorePrereqs" ${s.ignorePrereqs ? "checked" : ""}> Allow options whose prerequisites are not met</label>
		</div>`)}
	${section("Books", `<div class="cb-form"><input type="search" class="cb-input" placeholder="Filter books…" data-books-q value="${esc(ui.q)}"> <button class="cb-btn sm" data-act="books-all">Enable all</button> <button class="cb-btn sm" data-act="books-none">Disable all</button></div>${books}`)}
	${section("Data", `<p>Data version: 5etools ${esc(app.dataVersion || "?")}. Update it by running <code>./run.sh --update</code>.</p><p><button class="cb-btn danger" data-act="settings-reset">Reset settings</button></p>`)}`;
}

// ------------------------------------------------------------------------------------- Characters
export function pageCharacters (app) {
	const list = Object.values(app.roster).sort((a, b) => (b.updated || 0) - (a.updated || 0));
	const rows = list.map(c => {
		const levels = {};
		for (const l of c.levels || []) levels[l.cls.name] = (levels[l.cls.name] || 0) + 1;
		const cls = Object.entries(levels).map(([k, v]) => `${k} ${v}`).join(" / ") || "—";
		return `<tr class="${c.id === app.char.id ? "sel" : ""}"><td><b>${esc(c.name)}</b></td><td>${esc(cls)}</td><td>${esc(c.species?.name?.replace(/; /, " — ") || "—")}</td><td>${new Date(c.updated || c.created).toLocaleString()}</td>
			<td>${c.id === app.char.id ? `<span class="cb-badge ok">open</span>` : `<button class="cb-btn sm" data-act="char-open" data-id="${esc(c.id)}">Open</button>`}
			<button class="cb-btn sm" data-act="char-dup" data-id="${esc(c.id)}">Duplicate</button>
			<button class="cb-btn sm" data-act="char-export" data-id="${esc(c.id)}">Export</button>
			<button class="cb-btn sm danger" data-act="char-delete" data-id="${esc(c.id)}">Delete</button></td></tr>`;
	}).join("");
	return section("Characters", `<p><button class="cb-btn primary" data-act="char-new">New character</button>
		<label class="cb-btn">Import JSON… <input type="file" accept=".json,application/json" multiple data-import hidden></label>
		<button class="cb-btn" data-act="roster-export">Export all</button></p>
		<table class="cb-table"><thead><tr><th>Name</th><th>Classes</th><th>Species</th><th>Last changed</th><th></th></tr></thead><tbody>${rows}</tbody></table>
		<p class="cb-muted">Characters are saved automatically in this browser. Export them to keep a backup or move them to another computer.</p>`);
}

export function settingsChange (app, el) {
	const s = {...app.db.settings, disabledSources: [...app.db.settings.disabledSources]};
	if (el.dataset.setting) s[el.dataset.setting] = el.checked;
	else if (el.dataset.book) {
		const src = el.dataset.book;
		s.disabledSources = el.checked ? s.disabledSources.filter(x => x !== src) : [...s.disabledSources, src];
	} else return false;
	app.applySettings(s);
	return true;
}

export const miscActions = {
	"extra-feat-add": (app) => app.update(c => { c.extraFeats = (c.extraFeats || 0) + 1; }),
	"extra-feat-remove": (app) => app.update(c => { c.extraFeats = Math.max(0, (c.extraFeats || 0) - 1); }),
	"books-all": (app) => app.applySettings({...app.db.settings, disabledSources: []}),
	"books-none": (app) => app.applySettings({...app.db.settings, disabledSources: [...app.db.allowedSources].filter(s => !["PHB", "XPHB"].includes(s))}),
	"settings-reset": (app) => app.applySettings({...DEFAULT_SETTINGS}),
};
