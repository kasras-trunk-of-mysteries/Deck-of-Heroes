// Merges subraces into their parent species.
// Follows 5etools' Renderer.race.mergeSubraces (MIT licence, (c) TheGiddyLimit and contributors).
import {clone, type Ent} from "./copy.ts";

const ABILITIES = ["str", "dex", "con", "int", "wis", "cha"];

export function subraceName (race: string, sub?: string): string {
	if (!sub) return race;
	const m = /^(.*?)(\(.*?\))$/i.exec(race);
	return m ? `${m[1]}(${m[2].slice(1, -1)}; ${sub})` : `${race} (${sub})`;
}

/** Van Richten's and later 2014-era lineages leave the shared ability and language rules out of the data. */
function addLineageDefaults (race: Ent): Ent {
	if (!race.lineage || race.lineage === true || (race.edition != null && race.edition !== "classic")) return race;
	race = clone(race);
	const weighted = (weights: number[]) => ({choose: {weighted: {from: [...ABILITIES], weights}}});
	if (race.lineage === "VRGR") race.ability ||= [weighted([2, 1]), weighted([1, 1, 1])];
	else if (race.lineage === "UA1") race.ability ||= [weighted([2, 1])];
	if (!race.languageProficiencies) {
		(race.entries ||= []).push({
			type: "entries",
			name: "Languages",
			entries: ["You can speak, read, and write Common and one other language that you and your DM agree is appropriate for your character."],
		});
		race.languageProficiencies = [{common: true, anyStandard: 1}];
	}
	return race;
}

function mergeOne (race: Ent, subIn: Ent): Ent {
	const cpy = clone(race);
	const sub = clone(subIn);
	cpy._baseName = race.name;
	cpy._baseSource = race.source;
	for (const k of ["subraces", "srd", "srd52", "basicRules", "basicRules2024", "_versions", "hasFluff", "hasFluffImages", "reprintedAs"]) delete cpy[k];
	delete sub.raceName;
	delete sub.raceSource;
	const over = sub.overwrite || {};

	if (sub.name) {
		cpy._subraceName = sub.name;
		cpy.name = subraceName(cpy.name, sub.name);
		delete sub.name;
	}
	if (sub.ability) {
		if (over.ability || !cpy.ability) cpy.ability = sub.ability.map(() => ({}));
		if (cpy.ability.length !== sub.ability.length) throw new Error(`${cpy.name}: ability lists differ in length`);
		sub.ability.forEach((o: Ent, i: number) => Object.assign(cpy.ability[i], o));
		delete sub.ability;
	}
	if (sub.entries) {
		cpy.entries ||= [];
		for (const ent of sub.entries) {
			const target = ent.data?.overwrite?.toLowerCase().trim();
			const ix = target ? cpy.entries.findIndex((it: any) => it.name?.toLowerCase()?.trim() === target) : -1;
			if (ix >= 0) cpy.entries[ix] = ent;
			else cpy.entries.push(ent);
		}
		delete sub.entries;
	}
	for (const k of ["traitTags", "languageProficiencies"]) {
		if (!sub[k]) continue;
		cpy[k] = over[k] ? sub[k] : (cpy[k] || []).concat(sub[k]);
		delete sub[k];
	}
	if (sub.skillProficiencies) {
		if (!cpy.skillProficiencies || over.skillProficiencies) cpy.skillProficiencies = sub.skillProficiencies;
		else {
			if (sub.skillProficiencies.length !== 1 || cpy.skillProficiencies.length !== 1) throw new Error(`${cpy.name}: cannot merge skill choices`);
			Object.assign(cpy.skillProficiencies[0], sub.skillProficiencies[0]);
		}
		delete sub.skillProficiencies;
	}
	Object.assign(cpy, sub);
	for (const [k, v] of Object.entries(cpy)) if (v == null) delete cpy[k];
	return cpy;
}

/** Returns playable species only: a species with subraces is replaced by one entry per subrace. */
export function mergeSubraces (races: Ent[], subraces: Ent[]): Ent[] {
	const byRace = new Map<string, Ent[]>();
	for (const s of subraces) {
		const key = `${s.raceName}|${s.raceSource}`;
		if (!byRace.has(key)) byRace.set(key, []);
		byRace.get(key)!.push(s);
	}
	const out: Ent[] = [];
	for (let race of races) {
		race = addLineageDefaults(race);
		const key = `${race.name}|${race.source}`;
		const subs = byRace.get(key);
		byRace.delete(key);
		if (!subs?.length) { out.push(race); continue; }
		for (const s of subs) out.push(mergeOne(race, {...s, source: s.source || race.source, _isSubRace: true}));
	}
	if (byRace.size) throw new Error(`Subraces without a parent species: ${[...byRace.keys()].join(", ")}`);
	return out;
}
