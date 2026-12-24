<script lang="ts">
	// The class's core traits and its level table, as printed.
	import {ABILITY_NAME, cap, plain, type Ability, type Ent} from "../../../engine/index.ts";
	import {classUid} from "../lib/refs.ts";
	import {tableCell} from "../lib/facts.ts";
	import Rich from "./Rich.svelte";
	let {ent}: {ent: Ent} = $props();
	const p = $derived(ent.startingProficiencies);
	const and = (x: string[], w = "and") => (x.length < 3 ? x.join(` ${w} `) : `${x.slice(0, -1).join(", ")}, ${w} ${x.at(-1)}`);
	const primary = $derived((ent.primaryAbility ?? []).map((a: any) => and(Object.keys(a).map(k => ABILITY_NAME[k as Ability]))).join(" or "));
	const skills = $derived(p.skills?.[0]?.choose);
	const armor = $derived((p.armorProficiencies ?? []).flatMap((a: any) => Object.keys(a)).map((k: string) => (k === "shield" ? "Shields" : `${cap(k)} armor`)));
	const all = (list: any[]): string => and(list.map(w => plain(typeof w === "string" ? w : w.full ?? w.proficiency ?? "")).filter(Boolean).map(w => (/^(simple|martial)$/i.test(w) ? `${cap(w)} weapons` : cap(w))));
	/** What this class asks of a hero who already has another one, and what it then gives. */
	const second = $derived.by(() => {
		const m = ent.multiclassing;
		if (!m) return "";
		const need = (r: Record<string, any>): string => Object.entries(r).map(([k, v]) => (k === "or" ? v.map((x: any) => Object.entries(x).map(([a, n]) => `${ABILITY_NAME[a as Ability]} ${n}`).join(" or ")).join(" or ") : `${ABILITY_NAME[k as Ability]} ${v}`)).join(" and ");
		const g = m.proficienciesGained ?? {};
		const get = [
			g.skills?.[0]?.choose && `${g.skills[0].choose.count === 1 ? "one skill" : `${g.skills[0].choose.count} skills`} from the list above`,
			g.weapons?.length && all(g.weapons).toLowerCase(),
			g.tools?.length && all(g.tools),
			g.armorProficiencies && and(Object.keys(g.armorProficiencies[0]).map((k: string) => (k === "shield" ? "shields" : `${k} armor`))),
		].filter(Boolean).join(", ");
		return `Needs ${m.requirements ? need(m.requirements) : `13 in ${primary}`}. ${get ? `Gives ${get}.` : "Gives no new proficiencies."}`;
	});
	const traits = $derived<[string, string][]>([
		["Primary ability", primary],
		["Hit Point Die", `D${ent.hd.faces} per ${ent.name} level`],
		["Saving throws", and(ent.proficiency.map((a: Ability) => ABILITY_NAME[a]))],
		["Skills", skills ? `Choose ${skills.count}: ${and(skills.from.map(cap), "or")}` : ""],
		["Weapons", all(p.weapons ?? [])],
		["Tools", all(p.tools ?? [])],
		["Armor training", and(armor)],
		["As a second class", second],
	].filter(r => r[1]) as [string, string][]);
	const named = (l: number) => ent.classFeatures.map((r: any) => classUid(typeof r === "string" ? r : r.classFeature).split("|")).filter((x: string[]) => Number(x[3]) === l).map((x: string[]) => cap(x[0]));
	const pb = (l: number) => `+${Math.floor((l + 7) / 4)}`;
	const groups = $derived((ent.classTableGroups ?? []) as any[]);
</script>

<dl>{#each traits as [k, v]}<div><dt>{k}</dt><dd>{v}</dd></div>{/each}</dl>
<div class="table"><table>
	<caption>{ent.name} features</caption>
	<thead><tr><th>Level</th><th>Proficiency Bonus</th><th>Features</th>{#each groups as g}{#each g.colLabels as c}<th class="n"><Rich text={c} /></th>{/each}{/each}</tr></thead>
	<tbody>{#each {length: 20} as _, i}<tr><td class="n">{i + 1}</td><td class="n">{pb(i + 1)}</td><td>{named(i + 1).join(", ") || "–"}</td>{#each groups as g}{#each (g.rows ?? g.rowsSpellProgression)[i] as c}<td class="n"><Rich text={tableCell(c)} /></td>{/each}{/each}</tr>{/each}</tbody>
</table></div>

<style>
	dl { margin: 14px 0; padding: 9px 0; border-block: 1px solid rgb(122 90 34 / .5); font-size: 16px; line-height: 1.38; }
	dl div { display: flex; gap: .5em; }
	dt { font-weight: 700; white-space: nowrap; }
	dd { margin: 0; }
	.n { text-align: center; }
</style>
