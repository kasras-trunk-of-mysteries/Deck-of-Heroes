// Character roster stored in the browser (localStorage on 127.0.0.1) plus JSON import/export.
import {migrate, newCharacter} from "./engine.js";

const KEY = "cb.roster.v1";
const CUR = "cb.current.v1";

export function loadRoster () {
	try {
		const raw = JSON.parse(localStorage.getItem(KEY) || "{}");
		const out = {};
		for (const [id, c] of Object.entries(raw)) out[id] = migrate(c);
		return out;
	} catch { return {}; }
}

export function saveRoster (roster) {
	localStorage.setItem(KEY, JSON.stringify(roster));
}

export function getCurrentId () { return localStorage.getItem(CUR); }
export function setCurrentId (id) { localStorage.setItem(CUR, id); }

export function exportCharacter (char) {
	const blob = new Blob([JSON.stringify(char, null, "\t")], {type: "application/json"});
	const a = document.createElement("a");
	a.href = URL.createObjectURL(blob);
	a.download = `${(char.name || "character").replace(/[^\w\- ]+/g, "").trim() || "character"}.json`;
	document.body.appendChild(a); a.click(); a.remove();
	setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

export function exportRoster (roster) {
	const blob = new Blob([JSON.stringify({type: "charbuilder-roster", characters: Object.values(roster)}, null, "\t")], {type: "application/json"});
	const a = document.createElement("a");
	a.href = URL.createObjectURL(blob);
	a.download = `characters-${new Date().toISOString().slice(0, 10)}.json`;
	document.body.appendChild(a); a.click(); a.remove();
}

/** Parse an imported file: single character or a roster export. Returns array of characters. */
export function parseImport (text) {
	const data = JSON.parse(text);
	const list = data?.type === "charbuilder-roster" ? data.characters : Array.isArray(data) ? data : [data];
	return list.filter(c => c && typeof c === "object" && c.levels !== undefined).map(c => migrate(c));
}

export function freshCharacter () { return newCharacter(); }
