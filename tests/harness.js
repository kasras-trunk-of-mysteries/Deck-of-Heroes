// Test harness helpers: auto-fill pending choices and summarize a derived character.
import {Database} from "../charbuilder/js/data.js";
import {derive, newCharacter} from "../charbuilder/js/engine.js";

export async function loadDb () { const db = new Database(); await db.load(); return db; }

export function autofill (char, db, picks = {}) {
	let state;
	for (let i = 0; i < 40; i++) {
		state = derive(char, db);
		let changed = false;
		for (const cl of state.classLevels) {
			if (cl.needsSubclass) {
				const want = picks[`sub:${cl.cls.name}`];
				const list = db.subclassesFor(cl.cls);
				const s = (want && list.find(x => x.name === want)) || list.find(x => x.source === cl.cls.source) || list[0];
				char.subclasses[cl.key] = {name: s.name, source: s.source}; changed = true;
			}
		}
		for (const c of state.choices) {
			if (!c.pending) continue;
			if (picks[c.id]) { char.choices[c.id] = picks[c.id]; changed = true; continue; }
			const taken = new Set(c.value);
			const opts = c.options.filter(o => !o.disabled && !taken.has(o.v)).map(o => o.v);
			char.choices[c.id] = [...c.value, ...opts].slice(0, c.count);
			changed = true;
		}
		if (!changed) break;
	}
	return derive(char, db);
}

export function summary (st) {
	const A = Object.fromEntries(Object.entries(st.abilities).map(([k, v]) => [k, `${v.total}(${v.mod >= 0 ? "+" : ""}${v.mod})`]));
	return {
		level: st.level, pb: st.pb, abilities: A, hp: st.hp.max, ac: st.ac.value, acBase: st.ac.base.label, init: st.initiative,
		speed: st.speed.walk, saves: Object.entries(st.saves).filter(([, v]) => v.prof).map(([k]) => k),
		skills: Object.entries(st.skills).filter(([, v]) => v.prof).map(([k, v]) => `${k}${v.exp ? "*" : ""} ${v.total}`),
		armor: [...st.profs.armor.keys()], weapons: [...st.profs.weapon.keys()], tools: [...st.profs.tool.keys()], langs: [...st.profs.lang.keys()],
		slots: st.spellcasting.slots, pact: st.spellcasting.pact,
		casters: st.spellcasting.casters.map(c => `${c.label}: ${c.mode} cantrips=${c.cantrips} count=${c.count} book=${c.book ?? "-"} max=${c.maxLevel} DC=${c.dc} list=${c.list.length} always=${c.alwaysPrepared.map(s => s.name).join("/")}`),
		extraSpells: st.extraSpells.filter(e => e.type !== "expanded").map(e => `${e.spell.name}[${e.type}${e.uses ? " " + e.uses : ""}]`),
		feats: st.feats.map(f => `${f.ent.name}|${f.ent.source}`),
		opt: st.optFeatures.map(o => o.ent.name),
		features: st.features.filter(f => f.kind === "class" || f.kind === "featureopt").map(f => `${f.level ?? ""}:${f.name}`),
		choices: st.choices.map(c => `${c.label} => ${c.value.join(", ")}${c.pending ? " [PENDING]" : ""}`),
		attacks: st.attacks.map(a => `${a.name} ${a.toHit >= 0 ? "+" : ""}${a.toHit} ${a.damage}${a.mastery.length ? " M:" + a.mastery : ""}`),
		warnings: st.warnings, resist: [...st.resist.keys()], senses: st.senses,
	};
}
export {newCharacter};
