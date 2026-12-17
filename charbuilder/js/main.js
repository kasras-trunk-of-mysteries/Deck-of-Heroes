// App shell: loads data, keeps the current character, routes pages and handles all UI events.
import {Database, saveSettings} from "./data.js";
import {derive, migrate} from "./engine.js";
import {esc, entUid, debounce} from "./util.js";
import {loadRoster, saveRoster, getCurrentId, setCurrentId, exportCharacter, exportRoster, parseImport, freshCharacter} from "./store.js";
import {pageBasics, pageSpecies, pageBackground, pageClasses, buildActions, buildChangeHandlers} from "./ui/pages-build.js";
import {pageSpells, pageEquipment, pageSheet, setSpellChoice, getSpellChoice, addStartingEquipment} from "./ui/pages-play.js";
import {pageFeats, pageChoices, pageManual, pageSettings, pageCharacters, settingsChange, miscActions} from "./ui/pages-misc.js";

const PAGES = [
	{id: "sheet", label: "Character sheet", render: a => pageSheet(a)},
	{id: "basics", label: "Basics & abilities", render: pageBasics},
	{id: "species", label: "Species", render: pageSpecies, badge: s => s.choices.filter(c => c.pending && c.id.startsWith("sp")).length + (s.char.species ? 0 : 1)},
	{id: "background", label: "Background", render: pageBackground, badge: s => s.choices.filter(c => c.pending && c.id.startsWith("bg")).length + (s.char.background ? 0 : 1)},
	{id: "classes", label: "Classes & levels", render: pageClasses, badge: s => s.choices.filter(c => c.pending && c.id.startsWith("c:")).length + s.classLevels.filter(c => c.needsSubclass).length + (s.char.levels.length ? 0 : 1)},
	{id: "feats", label: "Feats & options", render: pageFeats, badge: s => s.choices.filter(c => c.pending && c.id.startsWith("x:")).length},
	{id: "spells", label: "Spells", render: pageSpells, badge: s => s.spellPending},
	{id: "equipment", label: "Equipment", render: pageEquipment},
	{id: "choices", label: "All open choices", render: pageChoices, badge: s => s.pendingCount + s.spellPending},
	{id: "manual", label: "Manual & notes", render: pageManual},
	{id: "characters", label: "Characters", render: pageCharacters},
	{id: "settings", label: "Sources & rules", render: pageSettings},
];

const app = {
	db: new Database(), roster: {}, char: null, state: null, page: "basics",
	ui: {choice: {}, picker: {}, sub: {}},
	update (fn) {
		fn(this.char);
		this.char.updated = Date.now();
		this.roster[this.char.id] = this.char;
		saveRoster(this.roster);
		this.recompute(); this.render();
	},
	recompute () {
		try { this.state = derive(this.char, this.db); } catch (e) {
			console.error(e);
			this.toast(`Calculation error: ${e.message}`, true);
		}
	},
	applySettings (s) {
		saveSettings(s); this.db.applySettings(s); this.recompute(); this.render();
	},
	open (id) {
		this.char = this.roster[id]; setCurrentId(id);
		this.ui = {choice: {}, picker: {}, sub: {}};
		this.recompute(); this.render();
	},
	toast (msg, err = false) {
		const t = document.getElementById("cb-toast");
		t.textContent = msg; t.className = `cb-toast show ${err ? "err" : ""}`;
		clearTimeout(this._t); this._t = setTimeout(() => { t.className = "cb-toast"; }, 3500);
	},
	render () {
		const main = document.getElementById("cb-main");
		const scroll = main.scrollTop;
		const focus = captureFocus();
		const page = PAGES.find(p => p.id === this.page) || PAGES[1];
		let html = "";
		try { html = page.render(this); } catch (e) { console.error(e); html = `<div class="cb-warnbox">This page failed to render: ${esc(e.message)}</div>`; }
		main.innerHTML = html;
		renderNav(); renderHeader();
		main.scrollTop = scroll;
		restoreFocus(focus);
	},
};
window.cbApp = app; // handy for debugging in the browser console

function captureFocus () {
	const el = document.activeElement;
	if (!el || el === document.body) return null;
	for (const a of ["data-choice-q", "data-picker-q", "data-books-q", "data-custom-item", "data-field", "data-ov-text"]) {
		if (el.hasAttribute(a)) return {sel: `[${a}="${CSS.escape(el.getAttribute(a))}"]`, pos: el.selectionStart};
	}
	return null;
}
function restoreFocus (f) {
	if (!f) return;
	const el = document.querySelector(f.sel);
	if (el) { el.focus(); try { el.setSelectionRange(f.pos, f.pos); } catch { /* not a text input */ } }
}

function renderNav () {
	const s = app.state;
	document.getElementById("cb-nav").innerHTML = PAGES.map(p => {
		const b = p.badge && s ? p.badge(s) : 0;
		return `<a href="#${p.id}" class="${p.id === app.page ? "active" : ""}">${esc(p.label)}${b ? `<span class="cb-nbadge">${b}</span>` : ""}</a>`;
	}).join("");
}

function renderHeader () {
	const s = app.state, c = app.char;
	const cls = s?.classLevels.map(x => `${x.cls.name} ${x.level}`).join(" / ") || "no class yet";
	const opts = Object.values(app.roster).sort((a, b) => a.name.localeCompare(b.name)).map(x => `<option value="${esc(x.id)}" ${x.id === c.id ? "selected" : ""}>${esc(x.name)}</option>`).join("");
	document.getElementById("cb-head-info").innerHTML = `<select class="cb-select cb-charsel" data-charsel title="Switch character">${opts}</select>
		<span class="cb-head-sub">${esc(s?.speciesEnt?.name?.replace(/; /, " — ") || "")} ${esc(cls)} · Level ${s?.level || 0} · HP ${s?.hp.max ?? 0} · AC ${s?.ac.value ?? "—"}</span>`;
}

// ------------------------------------------------------------------------------------- Events
const actions = {
	...buildActions, ...miscActions,
	"picker-focus": (a, el) => { a.ui.picker[el.dataset.pid].focus = el.dataset.v; a.render(); },
	"choice-open": (a, el) => { const u = a.ui.choice[el.dataset.cid]; u.open = u.open === el.dataset.v ? null : el.dataset.v; a.render(); },
	"print": () => doPrint(),
	"level-up": (a) => { location.hash = "#classes"; setTimeout(() => document.querySelector("[data-act='add-level']")?.scrollIntoView({block: "center"}), 50); },
	"char-new": (a) => { const c = freshCharacter(); a.roster[c.id] = c; saveRoster(a.roster); a.open(c.id); location.hash = "#basics"; },
	"char-open": (a, el) => { a.open(el.dataset.id); location.hash = "#sheet"; },
	"char-dup": (a, el) => { const src = a.roster[el.dataset.id]; const c = migrate(JSON.parse(JSON.stringify(src))); c.id = freshCharacter().id; c.name = `${src.name} (copy)`; c.created = c.updated = Date.now(); a.roster[c.id] = c; saveRoster(a.roster); a.render(); },
	"char-export": (a, el) => exportCharacter(a.roster[el.dataset.id]),
	"char-delete": (a, el) => {
		const c = a.roster[el.dataset.id];
		if (!confirm(`Delete "${c.name}"? This cannot be undone (export it first if you want a backup).`)) return;
		delete a.roster[el.dataset.id]; saveRoster(a.roster);
		if (!Object.keys(a.roster).length) { const n = freshCharacter(); a.roster[n.id] = n; saveRoster(a.roster); }
		if (el.dataset.id === a.char.id) a.open(Object.keys(a.roster)[0]); else a.render();
	},
	"roster-export": (a) => exportRoster(a.roster),
	"export-current": (a) => exportCharacter(a.char),
	"add-item": (a, el) => { const e = a.db.idx.item.get(el.dataset.v); a.update(c => { const ex = c.inventory.find(i => i.name === e.name && i.source === e.source); if (ex && !e.weapon && !e.armor) ex.qty = (ex.qty || 1) + 1; else c.inventory.push({name: e.name, source: e.source, qty: 1, equipped: false}); }); a.toast(`${e.name} added.`); },
	"add-custom-item": (a) => { const inp = document.querySelector("[data-custom-item]"); const v = inp?.value.trim(); if (!v) return; a.update(c => c.inventory.push({name: v, source: "", qty: 1})); },
	"inv-remove": (a, el) => a.update(c => c.inventory.splice(Number(el.dataset.i), 1)),
	"inv-open": (a, el) => { const i = Number(el.dataset.i); a.ui.invOpen = a.ui.invOpen === i ? null : i; a.render(); },
	"add-start": (a, el) => addStartingEquipment(a, el.dataset.src),
};

function setChoiceFromEl (el) {
	const id = el.dataset.choice;
	const isSpell = id.startsWith("spell:");
	const count = Number(el.closest(".cb-choice")?.dataset.count || 1);
	let cur = isSpell ? [...getSpellChoice(app, id)] : (app.state.choiceMap.get(id)?.value ? [...app.state.choiceMap.get(id).value] : []);
	if (el.tagName === "SELECT") cur = el.value ? [el.value] : [];
	else if (el.checked) cur = count === 1 ? [el.value] : [...new Set([...cur, el.value])].slice(0, count);
	else cur = cur.filter(v => v !== el.value);
	if (isSpell) setSpellChoice(app, id, cur);
	else app.update(c => { c.choices[id] = cur; });
}

const rerenderSoon = debounce(() => app.render(), 180);

function onChange (ev) {
	const el = ev.target;
	if (el.dataset.choice !== undefined) return setChoiceFromEl(el);
	if (el.dataset.charsel !== undefined) return app.open(el.value);
	if (buildChangeHandlers(app, el)) return;
	if (settingsChange(app, el)) return;
	const d = el.dataset;
	if (d.field !== undefined) return app.update(c => { c[d.field] = el.value; });
	if (d.pickerSrc) { app.ui.picker[d.pickerSrc].src = el.value; return app.render(); }
	if (d.pickerEd) { app.ui.picker[d.pickerEd].ed = el.value; return app.render(); }
	if (d.choiceLvl) { app.ui.choice[d.choiceLvl].lvl = el.value; return app.render(); }
	if (d.choiceAll) { app.ui.choice[d.choiceAll].showAll = el.checked; return app.render(); }
	if (d.itemtype !== undefined) { app.ui.items.type = el.value; app.ui.picker.item && (app.ui.picker.item.focus = null); return app.render(); }
	if (d.invQty) return app.update(c => { c.inventory[Number(d.invQty)].qty = Math.max(0, Number(el.value) || 0); });
	if (d.invEq) return app.update(c => { c.inventory[Number(d.invEq)].equipped = el.checked; });
	if (d.invAtt) return app.update(c => { c.inventory[Number(d.invAtt)].attuned = el.checked; });
	if (d.cur) return app.update(c => { c.currency[d.cur] = Number(el.value) || 0; });
	if (d.ovAbil) return app.update(c => { c.overrides.abilityBonus[d.ovAbil] = Number(el.value) || 0; });
	if (d.ovNum) return app.update(c => { c.overrides[d.ovNum] = Number(el.value) || 0; });
	if (d.ovText) return app.update(c => { c.overrides[d.ovText] = el.value.split(",").map(x => x.trim().toLowerCase()).filter(Boolean); });
	if (d.ovList) return app.update(c => { const l = c.overrides[d.ovList]; c.overrides[d.ovList] = el.checked ? [...new Set([...l, el.value])] : l.filter(x => x !== el.value); });
	if (d.start) { app.ui.start[d.start] = el.value; return; }
	if (d.onlypending !== undefined) { app.ui.choicesPage.onlyPending = el.checked; return app.render(); }
	if (d.sheettext !== undefined) { app.ui.sheetText = el.checked; return app.render(); }
	if (d.extrabook) return app.update(c => { c.spells[d.extrabook] = c.spells[d.extrabook] || {}; c.spells[d.extrabook].extraBook = Math.max(0, Number(el.value) || 0); });
	if (d.import !== undefined) return importFiles(el.files);
}

function onInput (ev) {
	const el = ev.target, d = el.dataset;
	if (d.choiceQ) { app.ui.choice[d.choiceQ].q = el.value; return rerenderSoon(); }
	if (d.pickerQ) { app.ui.picker[d.pickerQ].q = el.value; return rerenderSoon(); }
	if (d.booksQ !== undefined) { app.ui.settings.q = el.value; return rerenderSoon(); }
	if (d.field === "name" || d.field === "player" || d.field === "notes") {
		app.char[d.field] = el.value; app.char.updated = Date.now(); saveRoster(app.roster);
		if (d.field === "name") renderHeader();
	}
}

async function importFiles (files) {
	let last = null, n = 0;
	for (const f of files) {
		try {
			for (const c of parseImport(await f.text())) {
				if (app.roster[c.id]) c.id = freshCharacter().id;
				app.roster[c.id] = c; last = c.id; n++;
			}
		} catch (e) { app.toast(`Could not import ${f.name}: ${e.message}`, true); }
	}
	saveRoster(app.roster);
	if (last) { app.open(last); app.toast(`Imported ${n} character${n > 1 ? "s" : ""}.`); }
}

function doPrint () {
	const p = document.getElementById("cb-print");
	p.innerHTML = pageSheet(app, {print: true});
	document.body.classList.add("printing");
	setTimeout(() => { window.print(); document.body.classList.remove("printing"); }, 50);
}

function route () {
	const id = (location.hash || "#basics").slice(1);
	app.page = PAGES.some(p => p.id === id) ? id : "basics";
	document.getElementById("cb-main").scrollTop = 0;
	app.render();
}

// ------------------------------------------------------------------------------------- Boot
async function boot () {
	const status = document.getElementById("cb-loading-status");
	try {
		await app.db.load(what => { status.textContent = `Loading ${what}…`; });
		try { app.dataVersion = (await (await fetch("package.json")).json()).version; } catch { /* optional */ }
	} catch (e) {
		console.error(e);
		status.innerHTML = `Could not load the 5etools data: ${esc(e.message)}<br>Make sure you started the app with <code>./run.sh</code>.`;
		return;
	}
	app.roster = loadRoster();
	let id = getCurrentId();
	if (!id || !app.roster[id]) {
		id = Object.keys(app.roster)[0];
		if (!id) { const c = freshCharacter(); app.roster[c.id] = c; saveRoster(app.roster); id = c.id; }
	}
	app.char = app.roster[id]; setCurrentId(id);
	app.recompute();
	document.getElementById("cb-loading").remove();
	document.getElementById("cb-app").hidden = false;

	document.addEventListener("click", ev => {
		const el = ev.target.closest("[data-act]");
		if (!el) return;
		const fn = actions[el.dataset.act];
		if (fn) { ev.preventDefault(); fn(app, el, ev); }
	});
	document.addEventListener("change", onChange);
	document.addEventListener("input", onInput);
	window.addEventListener("hashchange", route);
	window.addEventListener("beforeprint", () => { if (!document.body.classList.contains("printing")) { document.getElementById("cb-print").innerHTML = pageSheet(app, {print: true}); document.body.classList.add("printing"); } });
	window.addEventListener("afterprint", () => document.body.classList.remove("printing"));
	route();
}

window.addEventListener("load", boot);
