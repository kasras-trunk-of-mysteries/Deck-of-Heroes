// 2024 species traits and background details that exist only as prose, plus fixes where a data field disagrees with the book's text.
import {num, sum} from "../../model.ts";
import type {Build, Owner, Rule} from "../../derive/build.ts";
import {parseSpellFilter} from "../../derive/spellfilter.ts";

const trait = (uid: string, quotes: string[], r: Omit<Rule, "kind" | "uid" | "quotes">): Rule => ({kind: "species", uid, quotes, ...r});
const advantage = (b: Build, o: Owner, on: string[], text = "Advantage") => { for (const x of on) b.note(x, text, o.src); };

/** The data offers any cantrip of a list, but the text says you know one of them and may exchange it after a Long Rest. */
const lineage = (uid: string, known: string, lists: string): Rule => {
	const quote = `Whenever you finish a Long Rest, you can replace that cantrip with a different cantrip from the ${lists} spell list.`;
	return {
		kind: "species", uid, replaces: ["additionalSpells"], quotes: [`You know the ${known} cantrip.`, quote],
		gain: (b, o) => {
			const {known: _known, ...rest} = o.ent.additionalSpells[0];
			const ability = b.spellField([rest], o);
			b.askSpells("sp:spell", [parseSpellFilter(`level=0|class=${lists.replace(/,? or |, /g, ";")}`)], 1, true, o, uid => b.addSpell({uid, how: "cantrip", ability, from: o.src}), {
				ask: `You know ${known}. After any Long Rest you can swap it for another ${lists} cantrip.`, fallback: [`${known.toLowerCase()}|xphb`], optional: true, swap: {count: 1, when: "rest", quote},
			});
		},
	};
};

export const ORIGINS_2024: Rule[] = [
	{
		kind: "variantrule", uid: "languages-2024", book: "xphb",
		quotes: ["Your character knows at least three languages: Common plus two languages you roll or choose from the Standard Languages table."],
		gain: (b, o) => {
			// "Your character knows either Common (if they belong to the Alliance) or Orcish (if they belong to the Horde), plus two languages"
			if (b.world?.ownTongues) {
				const [first] = b.pick({id: "lang:first", kind: "language", title: "Your people's language", ask: "The Alliance speaks Common, the Horde speaks Orcish.", count: 1, fallback: ["Common"], owner: o, step: "languages", options: ["Common", "Orcish"].map(n => ({id: n, label: n, kind: "language" as const, uid: `${n.toLowerCase()}|wow`, note: n === "Common" ? "Alliance" : "Horde"}))});
				b.addLanguage(first ?? "Common", {label: "Every character"});
				b.askLanguage("lang:start", ["standard"], 2, o, {title: "Languages", ask: "Choose two more languages.", step: "languages"});
				return;
			}
			b.addLanguage("Common", {label: "Every character"});
			b.askLanguage("lang:start", ["standard"], 2, o, {title: "Languages", ask: "You know Common. Choose two more languages.", step: "languages"});
		},
	},

	trait("aasimar|xphb#healing hands", ["As a Magic action, you touch a creature and roll a number of d4s equal to your Proficiency Bonus."], {
		finish: (b, o) => { b.show(o, {label: "Heals", num: b.pbNum(), unit: "d4"}); },
	}),
	trait("aasimar|xphb#celestial revelation", ["The extra damage equals your Proficiency Bonus, and the extra damage's type is either Necrotic for Necrotic Shroud or Radiant for Heavenly Wings and Inner Radiance."], {
		finish: (b, o) => { b.show(o, {label: "Extra damage", num: b.pbNum()}); },
	}),
	trait("dragonborn|xphb#breath weapon", ["This damage increases by 1d10 when you reach character levels 5 (2d10), 11 (3d10), and 17 (4d10)."], {
		finish: (b, o) => { b.show(o, {label: "Damage", unit: "d10", num: num(b.level >= 17 ? 4 : b.level >= 11 ? 3 : b.level >= 5 ? 2 : 1, `Character level ${b.level}`)}); },
	}),
	trait("dwarf|xphb#dwarven resilience", ["You also have Advantage on saving throws you make to avoid or end the Poisoned condition."], {
		gain: (b, o) => advantage(b, o, ["saves"], "Advantage to avoid or end the Poisoned condition"),
	}),
	trait("dwarf|xphb#dwarven toughness", ["Your Hit Point maximum increases by 1, and it increases by 1 again whenever you gain a level."], {
		finish: (b, o) => { b.hp.push({label: `Dwarven Toughness: 1 × level ${b.level}`, value: b.level, src: o.src}); },
	}),
	trait("elf|xphb#fey ancestry", ["You have Advantage on saving throws you make to avoid or end the Charmed condition."], {
		gain: (b, o) => advantage(b, o, ["saves"], "Advantage to avoid or end the Charmed condition"),
	}),
	lineage("elf; high elf lineage|xphb", "Prestidigitation", "Wizard"),
	lineage("elf; blood elf lineage|wow", "Prestidigitation", "Wizard"),
	lineage("elf; high elf lineage|wow", "Prestidigitation", "Wizard"),
	lineage("elf; lorwyn lineage|lfl", "Thorn Whip", "Druid"),
	lineage("khoravar|efa", "Friends", "Cleric, Druid, or Wizard"),
	trait("gnome|xphb#gnomish cunning", ["You have Advantage on Intelligence, Wisdom, and Charisma saving throws."], {
		gain: (b, o) => advantage(b, o, ["save:int", "save:wis", "save:cha"]),
	}),
	trait("goliath|xphb#powerful build", ["You have Advantage on any ability check you make to end the Grappled condition.", "You also count as one size larger when determining your carrying capacity."], {
		gain: (b, o) => { b.carrySize = 1; advantage(b, o, ["checks"], "Advantage on ability checks to end the Grappled condition"); },
	}),
	trait("halfling|xphb#brave", ["You have Advantage on saving throws you make to avoid or end the Frightened condition."], {
		gain: (b, o) => advantage(b, o, ["saves"], "Advantage to avoid or end the Frightened condition"),
	}),
	trait("orc|xphb#adrenaline rush", ["When you do so, you gain a number of Temporary Hit Points equal to your Proficiency Bonus."], {
		finish: (b, o) => { b.show(o, {label: "Temporary Hit Points", num: b.pbNum()}); },
	}),
	{
		// The data field says 120 feet, but the trait's own text says 60
		kind: "species", uid: "tiefling; abyssal legacy|xphb", replaces: ["darkvision"], quotes: ["You have Darkvision with a range of 60 feet."],
		gain: (b, o) => { b.addSense("Darkvision", 60, o.src); },
	},

	{
		// The data has the coins in the waterskin's name
		kind: "background", uid: "mulhorandi tomb raider|frhof", quotes: ["Waterskin 26 GP; or (B) 50 GP"],
		gear: list => list.map(step => ({...step, A: [...step.A.map((i: any) => (i.item === "waterskin|xphb" ? i.item : i)), {value: 2600}]})),
	},
	{
		// The data field leaves out both amounts
		kind: "background", uid: "scribe|xphb", quotes: ["Oil (3 flasks), Parchment (12 sheets)"],
		gear: list => list.map(step => ({...step, A: step.A.map((i: any) => (i.item === "oil|xphb" ? {...i, quantity: 3} : i.item === "parchment|xphb" ? {...i, quantity: 12} : i))})),
	},
];
export {sum};
