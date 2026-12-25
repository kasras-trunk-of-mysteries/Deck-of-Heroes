// The Dungeon Master has the last word. Which numbers and picks were changed, in words the sheet can show.
import {ABILITY_NAME, cap, type Ability, type Choice, type Num, type Sheet} from "../../../engine/index.ts";

/** How many picks a choice allows, as a number the Dungeon Master can change. */
export const countNum = (c: Choice): Num => ({id: `count:${c.id}`, value: c.count, parts: [{label: "The rules give you", value: c.given}, ...(c.count === c.given ? [] : [{label: "DM override", value: c.count - c.given, dm: true}])]});

const FIXED: Record<string, string> = {ac: "Armor Class", hp: "Hit Points", pb: "Proficiency Bonus", initiative: "Initiative", speed: "Speed", passive: "Passive Perception", carry: "Carrying capacity", attune: "Attuned items", attacks: "Attacks per action", crit: "Critical Hit roll", coins: "Gold", "points:buy": "Points to spend"};
export function labelOf (s: Sheet, id: string): string {
	if (FIXED[id]) return FIXED[id];
	const [kind, ...rest] = id.split(":"), what = rest.join(":");
	switch (kind) {
		case "score": return ABILITY_NAME[what as Ability];
		case "save": return `${ABILITY_NAME[what as Ability]} saving throw`;
		case "skill": case "sense": case "speed": return cap(what);
		case "count": return `Picks for ${s.choices.find(c => c.id === what)?.title ?? "an old choice"}`;
		case "hit": case "damage": return `${s.attacks.find(a => a.id === what)?.name ?? "An old attack"}: ${kind === "hit" ? "to hit" : "damage"}`;
		case "ac": return `${cap(what.split("|")[0])}: Armor Class`;
		case "hp": return `${cap(what.split("|")[0])}: Hit Points`;
		case "dc": case "attack": return `${s.casters.find(c => c.id === what)?.name ?? ABILITY_NAME[what as Ability] ?? ""} ${kind === "dc" ? "spell save DC" : "spell attack"}`.trim();
		case "uses": return s.resources.find(r => r.id === what)?.name ?? "An old limited use";
		case "slot": return `Level ${rest.at(-1)} ${rest.length > 1 ? "Pact Magic " : "spell "}slots`;
		case "number": { const f = s.features.find(x => what.startsWith(`${x.uid}:`)); return f ? `${f.name}: ${what.slice(f.uid.length + 1)}` : "An old feature"; }
		default: return id;
	}
}
/** An option taken although the rules forbid it. */
export function allowedLabel (s: Sheet, key: string): string {
	if (key.startsWith("attune>")) return `Attuned to ${s.attunement.items.find(a => a.uid === key.slice(7))?.name ?? "an item that is gone"}`;
	if (key.startsWith("class>")) return `${s.classes.find(c => c.uid === key.slice(6))?.name ?? "Another class"} without its requirement`;
	const at = key.lastIndexOf(">"), c = s.choices.find(x => x.id === key.slice(0, at)), o = c?.options.find(x => x.id === key.slice(at + 1));
	return o ? `${o.label} (${c!.title})` : "An option that is no longer there";
}
