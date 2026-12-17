// Build pages: Basics & ability scores, Species, Background, Classes & levels.
import {ABILS, ABIL_NAME, esc, fmtMod, mod, entUid, uid, srcShort, renderEntries, hdAverage} from "../util.js";
import {pointBuyCost, STANDARD_ARRAY, multiclassReqText, canMulticlassInto} from "../engine.js";
import {renderChoices, renderPicker, section, srcTag, detailHtml, warnings} from "./components.js";

const ALIGNMENTS = ["", "Lawful Good", "Neutral Good", "Chaotic Good", "Lawful Neutral", "True Neutral", "Chaotic Neutral", "Lawful Evil", "Neutral Evil", "Chaotic Evil", "Unaligned"];

// ------------------------------------------------------------------------------------- Basics
export function pageBasics (app) {
	const {char, state} = app;
	const method = char.abilityMethod;
	const used = ABILS.reduce((s, a) => s + (pointBuyCost(char.baseScores[a]) ?? 99), 0);
	let scoreInputs = "";
	if (method === "pointbuy") {
		scoreInputs = ABILS.map(a => `<td><div class="cb-stepper"><button class="cb-btn sm" data-act="pb-dec" data-a="${a}" ${char.baseScores[a] <= 8 ? "disabled" : ""}>−</button><b>${char.baseScores[a]}</b><button class="cb-btn sm" data-act="pb-inc" data-a="${a}" ${char.baseScores[a] >= 15 || used + (pointBuyCost(char.baseScores[a] + 1) - pointBuyCost(char.baseScores[a])) > 27 ? "disabled" : ""}>+</button></div></td>`).join("");
	} else if (method === "standard" || method === "roll") {
		const pool = method === "standard" ? STANDARD_ARRAY : (char.rolled || []);
		const assign = char.assign || {};
		scoreInputs = ABILS.map(a => {
			const takenIdx = Object.entries(assign).filter(([k]) => k !== a).map(([, v]) => v);
			return `<td><select class="cb-select cb-small" data-assign="${a}"><option value="">—</option>${pool.map((v, i) => `<option value="${i}" ${assign[a] === i ? "selected" : ""} ${takenIdx.includes(i) ? "disabled" : ""}>${v}</option>`).join("")}</select></td>`;
		}).join("");
	} else {
		scoreInputs = ABILS.map(a => `<td><input type="number" class="cb-input cb-num" min="1" max="30" data-score="${a}" value="${char.baseScores[a]}"></td>`).join("");
	}
	const bonusCell = a => {
		const ab = state.abilities[a];
		const tot = ab.bonuses.reduce((s, b) => s + b.amount, 0) + ab.manual;
		const title = [...ab.bonuses.map(b => `${b.amount > 0 ? "+" : ""}${b.amount} ${b.from}`), ab.manual ? `${ab.manual > 0 ? "+" : ""}${ab.manual} manual` : "", ab.setBy ? `set to ${ab.total} by ${ab.setBy}` : ""].filter(Boolean).join("\n");
		return `<td title="${esc(title)}">${tot ? fmtMod(tot) : "—"}${ab.setBy ? ` <small>(=${ab.total} ${esc(ab.setBy)})</small>` : ""}</td>`;
	};
	const table = `<table class="cb-table cb-abil-table">
		<thead><tr><th></th>${ABILS.map(a => `<th>${a.toUpperCase()}</th>`).join("")}</tr></thead>
		<tbody>
			<tr><th>Base</th>${scoreInputs}</tr>
			<tr><th>Bonuses</th>${ABILS.map(bonusCell).join("")}</tr>
			<tr class="cb-total"><th>Total</th>${ABILS.map(a => `<td><b>${state.abilities[a].total}</b> <span class="cb-mod">${fmtMod(state.abilities[a].mod)}</span></td>`).join("")}</tr>
		</tbody></table>
		${method === "pointbuy" ? `<p class="${used > 27 ? "cb-warn" : "cb-muted"}">Points spent: ${used}/27</p>` : ""}
		${method === "roll" ? `<p><button class="cb-btn" data-act="roll-scores">Roll 4d6 (drop lowest) × 6</button> ${char.rolled?.length ? `Rolled: <b>${char.rolled.join(", ")}</b>` : ""}</p>` : ""}
		<p class="cb-muted">Hover a bonus to see where it comes from. Bonuses from species, background, feats and ability score improvements are applied automatically.</p>`;

	return `
	${warnings(state)}
	${section("Character", `<div class="cb-form">
		<label>Name <input class="cb-input" data-field="name" value="${esc(char.name)}"></label>
		<label>Player <input class="cb-input" data-field="player" value="${esc(char.player)}"></label>
		<label>Alignment <select class="cb-select" data-field="alignment">${ALIGNMENTS.map(a => `<option ${char.alignment === a ? "selected" : ""}>${esc(a)}</option>`).join("")}</select></label>
		<label>Hit points <select class="cb-select" data-field="hpMethod"><option value="average" ${char.hpMethod === "average" ? "selected" : ""}>Fixed average per level</option><option value="rolled" ${char.hpMethod === "rolled" ? "selected" : ""}>Rolled (enter rolls on the Classes page)</option></select></label>
	</div>`)}
	${section("Ability scores", `<div class="cb-form">
		<label>Method <select class="cb-select" data-act-change="ability-method">
			<option value="pointbuy" ${method === "pointbuy" ? "selected" : ""}>Point buy (27)</option>
			<option value="standard" ${method === "standard" ? "selected" : ""}>Standard array</option>
			<option value="roll" ${method === "roll" ? "selected" : ""}>Roll 4d6</option>
			<option value="manual" ${method === "manual" ? "selected" : ""}>Manual entry</option>
		</select></label></div>${table}`)}
	${section("Rule options for this character", `<div class="cb-form">
		<label class="cb-check"><input type="checkbox" data-flag="tceOrigin" ${char.flags.tceOrigin ? "checked" : ""}> Customize species ability scores (Tasha's "Customizing Your Origin", for 2014 species)</label>
		<label class="cb-check"><input type="checkbox" data-flag="optionalClassFeatures" ${char.flags.optionalClassFeatures ? "checked" : ""}> Use optional class features (Tasha's / other books' variant features)</label>
	</div>`)}`;
}

// ------------------------------------------------------------------------------------- Species
function speciesList (db) {
	return db.races.filter(r => !r._isBaseRace && !r._hasVersions);
}
export function pageSpecies (app) {
	const {char, state, db} = app;
	const cur = state.speciesEnt;
	const choices = state.choices.filter(c => c.id.startsWith("sp"));
	return `${warnings(state)}
	${cur ? section(`Species: ${cur.name}`, `${srcTag(cur.source, cur)} <button class="cb-btn sm" data-act="clear-species">Remove</button>
		${choices.length ? `<div class="cb-choices">${renderChoices(app, choices)}</div>` : `<p class="cb-muted">No choices to make for this species.</p>`}
		<details class="cb-details"><summary>Species traits</summary>${detailHtml("race", cur)}</details>`) : ""}
	${section(cur ? "Change species" : "Choose a species", renderPicker(app, {id: "species", kind: "race", list: speciesList(db), selected: cur ? entUid(cur) : null, action: "pick-species", uidOf: entUid, nameOf: e => e.name.replace(/; /, " — ")}))}`;
}

// ------------------------------------------------------------------------------------- Background
export function pageBackground (app) {
	const {state, db} = app;
	const cur = state.bgEnt;
	const choices = state.choices.filter(c => c.id.startsWith("bg"));
	return `${warnings(state)}
	${cur ? section(`Background: ${cur.name}`, `${srcTag(cur.source, cur)} <button class="cb-btn sm" data-act="clear-background">Remove</button>
		${choices.length ? `<div class="cb-choices">${renderChoices(app, choices)}</div>` : `<p class="cb-muted">No choices to make for this background.</p>`}
		<details class="cb-details"><summary>Background details</summary>${detailHtml("background", cur)}</details>`) : ""}
	${section(cur ? "Change background" : "Choose a background", renderPicker(app, {id: "background", kind: "background", list: db.backgrounds.filter(b => !b._hasVersions), selected: cur ? entUid(cur) : null, action: "pick-background", uidOf: entUid, nameOf: e => e.name.replace(/; /, " — ")}))}`;
}

// ------------------------------------------------------------------------------------- Classes
export function pageClasses (app) {
	const {char, state, db} = app;
	if (!char.levels.length) {
		return `${section("Choose your first class", `<p class="cb-muted">Your first class sets your saving throws and starting proficiencies. You can multiclass later from this page.</p>
			${renderPicker(app, {id: "class", kind: "class", list: db.classes, selected: null, action: "add-first-class", uidOf: entUid})}`)}`;
	}
	const ui = app.ui.classes || (app.ui.classes = {addKey: ""});
	// level history
	const counters = {};
	const rows = char.levels.map((l, i) => {
		const k = uid(l.cls.name, l.cls.source);
		counters[k] = (counters[k] || 0) + 1;
		const cls = db.idx.class.get(k);
		const faces = cls?.hd?.faces || 8;
		const hpCell = i === 0 ? `${faces} (max)` : char.hpMethod === "rolled"
			? `<input type="number" class="cb-input cb-num" min="1" max="${faces}" data-hproll="${i}" value="${l.hp ?? ""}" placeholder="d${faces}"> <button class="cb-btn sm" data-act="roll-hp" data-i="${i}" title="Roll d${faces}">🎲</button>`
			: `${hdAverage(faces)} (avg d${faces})`;
		return `<tr><td>${i + 1}</td><td>${esc(l.cls.name)} ${srcTag(l.cls.source, cls)}</td><td>${counters[k]}</td><td>${hpCell}</td><td>${i === char.levels.length - 1 ? `<button class="cb-btn sm danger" data-act="remove-level">Remove</button>` : ""}</td></tr>`;
	}).join("");
	const classOpts = db.classes.map(c => {
		const k = entUid(c);
		const has = state.classLevels.some(x => x.key === k);
		const ok = has || canMulticlassInto(state, c);
		const req = multiclassReqText(c);
		return `<option value="${esc(k)}" ${ui.addKey === k ? "selected" : ""}>${esc(c.name)} [${esc(srcShort(c.source))}]${has ? " (current)" : req ? ` — needs ${esc(req)}${ok ? "" : " ✗"}` : ""}</option>`;
	}).join("");
	const defaultAdd = ui.addKey || state.classLevels[state.classLevels.length - 1]?.key || "";
	const levelBox = section(`Levels — character level ${state.level}`, `
		<table class="cb-table"><thead><tr><th>Char lvl</th><th>Class</th><th>Class lvl</th><th>HP gained (before CON)</th><th></th></tr></thead><tbody>${rows}</tbody></table>
		${state.level < 20 ? `<div class="cb-addlevel"><select class="cb-select" data-ui-addclass>${classOpts.replace(`value="${esc(defaultAdd)}"`, `value="${esc(defaultAdd)}" selected`)}</select>
		<button class="cb-btn primary" data-act="add-level">Level up (add 1 level)</button></div>
		<p class="cb-muted">Picking a class you don't have yet multiclasses into it. Requirements are checked and shown as warnings, not enforced.</p>` : `<p class="cb-muted">Level 20 reached.</p>`}
		<p><b>Hit points:</b> ${state.hp.max} ${state.hp.mods.length ? `<span class="cb-muted">(includes ${state.hp.mods.map(m => `${m.from} +${m.value}`).join(", ")})</span>` : ""}</p>`);

	const cards = state.classLevels.map(cl => classCard(app, cl)).join("");
	return `${warnings(state)}${levelBox}${cards}`;
}

function classCard (app, cl) {
	const {state, db} = app;
	const {cls, level, key, subEnt} = cl;
	const subs = db.subclassesFor(cls);
	const ui = app.ui.sub[key] || (app.ui.sub[key] = {focus: ""});
	const subTitle = cls.subclassTitle || "Subclass";
	let subBlock = "";
	if (cl.subclassLevel && level >= cl.subclassLevel) {
		const focus = ui.focus ? subs.find(s => entUid(s) === ui.focus) : subEnt;
		subBlock = `<div class="cb-subpick">
			<label>${esc(subTitle)}: <select class="cb-select" data-subclass="${esc(key)}"><option value="">— choose —</option>${subs.map(s => `<option value="${esc(entUid(s))}" ${subEnt && entUid(s) === entUid(subEnt) ? "selected" : ""}>${esc(s.name)} [${esc(srcShort(s.source))}]</option>`).join("")}</select></label>
			${cl.needsSubclass ? `<span class="cb-badge warn">choose a ${esc(subTitle.toLowerCase())}</span>` : ""}
			${subEnt ? `<details class="cb-details"><summary>${esc(subEnt.name)} features</summary>${detailHtml("subclass", subEnt)}</details>` : ""}
		</div>`;
	} else if (cl.subclassLevel) {
		subBlock = `<p class="cb-muted">${esc(subTitle)} at ${esc(cls.name)} level ${cl.subclassLevel}.</p>`;
	}
	const choices = state.choices.filter(c => c.id.startsWith(`c:${key}`));
	const feats = state.features.filter(f => f.className === cls.name && (f.kind === "class" || f.kind === "featureopt"));
	const casting = state.spellcasting.casters.find(c => c.key === key);
	return section(`${cls.name} ${level}`, `${srcTag(cls.source, cls)} <span class="cb-muted">Hit die d${cls.hd?.faces || "?"}${cl.primary ? " · starting class" : " · multiclass"}${casting ? ` · ${casting.ability?.toUpperCase()} caster, spell save DC ${casting.dc}` : ""}</span>
		${subBlock}
		${choices.length ? `<h3>Choices</h3><div class="cb-choices">${renderChoices(app, choices)}</div>` : ""}
		<h3>Features</h3>
		<div class="cb-featlist">${feats.map(f => `<details class="cb-feat"><summary><span class="cb-lvl">${f.level ?? ""}</span> ${esc(f.name)} ${f.kind === "featureopt" ? `<small>(${esc(f.from)})</small>` : ""}</summary><div class="cb-entries">${renderEntries(f.entries)}</div></details>`).join("")}</div>
		<details class="cb-details"><summary>Full ${esc(cls.name)} class reference</summary>${detailHtml("class", cls)}</details>`, {cls: "cb-classcard"});
}

// ------------------------------------------------------------------------------------- Actions
export const buildActions = {
	"pb-inc": (app, el) => app.update(c => { c.baseScores[el.dataset.a] = Math.min(15, c.baseScores[el.dataset.a] + 1); }),
	"pb-dec": (app, el) => app.update(c => { c.baseScores[el.dataset.a] = Math.max(8, c.baseScores[el.dataset.a] - 1); }),
	"roll-scores": (app) => app.update(c => {
		c.rolled = Array.from({length: 6}, () => { const r = Array.from({length: 4}, () => 1 + Math.floor(Math.random() * 6)).sort((a, b) => b - a); return r[0] + r[1] + r[2]; }).sort((a, b) => b - a);
		c.assign = {};
	}),
	"pick-species": (app, el) => app.update(c => { const e = app.db.idx.race.get(el.dataset.v); c.species = {name: e.name, source: e.source}; }),
	"clear-species": (app) => app.update(c => { c.species = null; }),
	"pick-background": (app, el) => app.update(c => { const e = app.db.idx.background.get(el.dataset.v); c.background = {name: e.name, source: e.source}; }),
	"clear-background": (app) => app.update(c => { c.background = null; }),
	"add-first-class": (app, el) => app.update(c => { const e = app.db.idx.class.get(el.dataset.v); c.levels = [{cls: {name: e.name, source: e.source}, hp: null}]; }),
	"add-level": (app) => {
		const sel = document.querySelector("[data-ui-addclass]");
		const e = app.db.idx.class.get(sel?.value);
		if (!e) return;
		app.ui.classes.addKey = sel.value;
		app.update(c => { if (c.levels.length < 20) c.levels.push({cls: {name: e.name, source: e.source}, hp: null}); });
		app.toast(`${e.name} level added. New choices are marked on this page and in Choices.`);
	},
	"remove-level": (app) => app.update(c => {
		const last = c.levels.pop();
		if (last) {
			const k = uid(last.cls.name, last.cls.source);
			if (!c.levels.some(l => uid(l.cls.name, l.cls.source) === k)) delete c.subclasses[k];
		}
	}),
	"roll-hp": (app, el) => app.update(c => {
		const l = c.levels[Number(el.dataset.i)];
		const cls = app.db.find("class", l.cls);
		l.hp = 1 + Math.floor(Math.random() * (cls?.hd?.faces || 8));
	}),
};

export function buildChangeHandlers (app, el) {
	if (el.matches("[data-act-change='ability-method']")) {
		app.update(c => {
			c.abilityMethod = el.value;
			if (el.value === "pointbuy") c.baseScores = {str: 8, dex: 8, con: 8, int: 8, wis: 8, cha: 8};
			if (el.value === "standard" || el.value === "roll") c.assign = {};
		});
		return true;
	}
	if (el.dataset.assign) {
		app.update(c => {
			c.assign = c.assign || {};
			if (el.value === "") delete c.assign[el.dataset.assign]; else c.assign[el.dataset.assign] = Number(el.value);
			const pool = c.abilityMethod === "standard" ? STANDARD_ARRAY : (c.rolled || []);
			for (const a of ABILS) c.baseScores[a] = c.assign[a] != null ? pool[c.assign[a]] : 8;
		});
		return true;
	}
	if (el.dataset.score) { app.update(c => { c.baseScores[el.dataset.score] = Math.max(1, Math.min(30, Number(el.value) || 10)); }); return true; }
	if (el.dataset.flag) { app.update(c => { c.flags[el.dataset.flag] = el.checked; }); return true; }
	if (el.dataset.subclass) {
		app.update(c => {
			const k = el.dataset.subclass;
			if (!el.value) { delete c.subclasses[k]; return; }
			const s = app.db.idx.subclass.get(el.value) || app.db.allSubclasses.find(x => entUid(x) === el.value);
			c.subclasses[k] = {name: s.name, source: s.source};
		});
		return true;
	}
	if (el.dataset.hproll) { app.update(c => { const v = parseInt(el.value); c.levels[Number(el.dataset.hproll)].hp = Number.isFinite(v) ? v : null; }); return true; }
	if (el.matches("[data-ui-addclass]")) { app.ui.classes.addKey = el.value; return true; }
	return false;
}
