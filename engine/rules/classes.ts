// The base classes of both editions: what exists only as prose. Tables, proficiencies and spell lists come from the data.
import {ABILITY_NAME, num, sum, type Ability} from "../model.ts";
import {SKILLS, type Build, type Owner, type Rule} from "../derive/build.ts";
import {adv, cls, column, columnText, die, hooks, isMelee, least1, level, levelPart, plus, prop, steps, weaponName} from "./kit.ts";
import {wildShape} from "../derive/companions.ts";

const LONG = "Long Rest", SHORT = "Short or Long Rest", BOTH = "Long Rest, one on a Short Rest";
const ONE_BACK = "You regain one expended use when you finish a Short Rest, and you regain all expended uses when you finish a Long Rest.";

/** Strength and Constitution, or Dexterity and Wisdom, rise by 4 at level 20. */
const twentieth = (abilities: Ability[], max: number) => (b: Build, o: Owner) => { for (const a of abilities) b.raise(a, 4, max, o.src); };
const rage = (b: Build, o: Owner) => {
	for (const t of ["Bludgeoning", "Piercing", "Slashing"]) b.addResist(t, o.src, "while raging");
	adv(b, o, ["save:str"], "Advantage while raging");
	b.note("checks", "Advantage on Strength checks while raging", o.src);
};
const inspiration: Partial<Rule> = {
	uses: (b, o) => [{max: least1(b, "cha"), back: level(b, o) >= 5 ? SHORT : LONG, die: die(b, o, [[1, "d6"], [5, "d8"], [10, "d10"], [15, "d12"]])}],
};
/** Dexterity for attacks, a die that grows, for unarmed strikes and the weapons a monk may use this way. */
function martialArts (b: Build, o: Owner, monkWeapon: (i: any) => boolean): void {
	const size = columnText(b, o, "Martial Arts");
	const h = hooks(b);
	const when = "Needs no armor, no Shield, and only Monk weapons or none";
	h.ability.push(i => (i === "unarmed" || monkWeapon(i) ? {use: "dex", src: o.src} : null));
	h.die.push(i => (monkWeapon(i) ? {dice: size, src: o.src} : null));
	h.unarmed.push({dice: size, src: o.src});
	h.notes.push(i => (monkWeapon(i) ? {on: "attack", text: `Monk weapon. ${when}`, from: o.src} : null));
}
const unarmoredMovement = (b: Build, o: Owner) => { const n = Number(/\d+/.exec(columnText(b, o, "Unarmored Movement"))?.[0] ?? 0); if (n) b.moreSpeed(n, o.src, "none"); };
/** "You know one extra cantrip", and Wisdom added to two Intelligence skills. */
const scholarly = (list: string, skills: string[]) => (b: Build, o: Owner) => {
	b.askSpells(`${o.id}:cantrip`, [{levels: [0], classes: [list]}], 1, true, o, uid => b.addSpell({uid, how: "cantrip", ability: "wis", from: o.src}));
	b.skillBonus.push({on: s => skills.includes(s), part: () => ({label: "Wisdom modifier (at least +1)", value: Math.max(1, b.mod("wis")), src: o.src})});
};
const aura = (b: Build, o: Owner) => { b.saveBonus.push({on: "all", part: () => ({label: "Charisma modifier (at least +1)", value: Math.max(1, b.mod("cha")), src: o.src})}); };

/** Spells from any class, counted among the Bard's own (2014). */
function magicalSecrets (b: Build, o: Owner): void {
	const l = b.finalLevel(o.cls!);
	const n = l >= 18 ? 6 : l >= 14 ? 4 : 2;
	b.fewer.set(o.cls!, n);
	b.defer(43, () => {
		const top = b.casters.find(c => c.id === o.cls)?.maxSpellLevel ?? 0;
		const list = b.db.all("spell").filter(s => b.allowed(s) && s.level <= top);
		const options = b.spellOptions(list, uid => (b.spells.some(x => x.uid === uid) ? "You already have this" : undefined));
		for (const uid of b.pick({id: `${o.cls}:secrets`, kind: "spell", title: "Magical Secrets", ask: `Choose ${n} spells from any class. They count toward the spells you know.`, count: n, options, owner: o, step: "spells", swap: {count: 1, when: "level", quote: "Additionally, when you gain a level in this class, you can choose one of the bard spells you know and replace it with another spell from the bard spell list, which also must be of a level for which you have spell slots."}})) {
			b.addSpell({uid, how: b.db.need("spell", uid).level ? "prepared" : "cantrip", ability: "cha", from: o.src, caster: o.cls});
		}
	});
}

/** The Ranger's favored enemies: kinds of creature, or two humanoid peoples for one of them. */
const ENEMIES = ["Aberrations", "Beasts", "Celestials", "Constructs", "Dragons", "Elementals", "Fey", "Fiends", "Giants", "Monstrosities", "Oozes", "Plants", "Undead", "Two humanoid peoples"];
const TERRAIN = ["Arctic", "Coast", "Desert", "Forest", "Grassland", "Mountain", "Swamp", "Underdark"];
const plain = (names: string[]) => names.map(n => ({id: n.toLowerCase(), label: n}));

/** Spells in the wizard's book that become permanent or free. */
function fromBook (b: Build, o: Owner, key: string, title: string, ask: string, count: number, ok: (level: number, e: any) => boolean, use: (uid: string) => void, swap?: string): void {
	b.defer(46, () => {
		const list = b.spells.filter(s => s.how === "book" && ok(s.ent.level, s.ent)).map(s => s.ent);
		for (const uid of b.pick({id: `${o.id}:${key}`, kind: "spell", title, ask, count: Math.min(count, list.length), options: b.spellOptions(list, () => undefined), owner: o, step: "spells", swap: swap ? {count: 1, when: "rest", quote: swap} : undefined})) use(uid);
	});
}

export const CLASSES: Rule[] = [
	...([[9, "1 die", "Beginning at 9th level, you can roll one additional weapon damage die when determining the extra damage for a critical hit with a melee attack.", 1], [13, "2 dice", "At 13th level, you can roll two additional weapon damage dice when determining the extra damage for a critical hit with a melee attack.", 2], [17, "3 dice", "At 17th level, you can roll three additional weapon damage dice when determining the extra damage for a critical hit with a melee attack.", 3]] as [number, string, string, number][]).map(([l, n, q, dice]) => cls("barbarian|phb", l, `brutal critical (${n})`, [q], {
		finish: (b, o) => b.show(o, {label: "Extra weapon dice on a critical hit", num: num(dice, `Level ${l}`, o.src)}),
	})),
	// ------------------------------------------------------------------ Artificer
	cls("artificer|efa", 1, "tinker's magic", ["You can use this feature a number of times equal to your Intelligence modifier (minimum of once), and you regain all expended uses when you finish a Long Rest."], {uses: (b, o) => [{max: least1(b, "int"), back: LONG}]}),
	...(["artificer|efa", "artificer|tce"] as const).map(c => cls(c, 7, "flash of genius", [c.endsWith("efa") ? "The bonus equals your Intelligence modifier (minimum of +1)." : "you can use your reaction to add your Intelligence modifier to the roll."], {
		uses: b => [{max: least1(b, "int"), back: LONG}],
		finish: (b, o) => b.show(o, plus("Bonus", least1(b, "int").parts[0])),
	})),
	cls("artificer|tce", 6, "tool expertise", ["Your proficiency bonus is now doubled for any ability check you make that uses your proficiency with a tool."], {finish: (b, o) => { for (const t of b.tools.values()) t.expert ??= o.src; }}),
	cls("artificer|tce", 1, "optional rule: firearm proficiency", ["your artificer is proficient with them."], {by: "Firearm proficiency is in the class's own list, marked as depending on the table"}),
	...([["artificer|efa", 10, "magic item adept", "You can now attune to up to four magic items at once.", 4], ["artificer|efa", 18, "magic item master", "You can now attune to up to six magic items at once.", 6], ["artificer|tce", 10, "magic item adept", "You can attune to up to four magic items at once.", 4], ["artificer|tce", 14, "magic item savant", "You can attune to up to five magic items at once.", 5], ["artificer|tce", 18, "magic item master", "You can now attune to up to six magic items at once.", 6]] as const).map(([c, l, n, q, max]) => cls(c, l, n, [q], {
		gain: (b, o) => { if (max > b.attuneMax.value) b.attuneMax = num(max, o.src.label, o.src); if (max === 5) b.flag("any magic item", o.src); },
	})),
	cls("artificer|tce", 20, "soul of artifice", ["You gain a +1 bonus to all saving throws per magic item you are currently attuned to."], {gain: (b, o) => b.note("saves", "+1 for each magic item you are attuned to", o.src)}),

	// ------------------------------------------------------------------ Barbarian
	cls("barbarian|phb", 1, "rage", ["You have advantage on Strength checks and Strength saving throws.", "When you make a melee weapon attack using Strength, you gain a +2 bonus to the damage roll.", "You have resistance to bludgeoning, piercing, and slashing damage.", "Once you have raged the maximum number of times for your barbarian level, you must finish a long rest before you can rage again."], {
		gain: rage, uses: (b, o) => [{max: column(b, o, "Rages"), back: LONG}], finish: (b, o) => b.show(o, {label: "Extra damage", num: column(b, o, "Rage Damage"), plus: true}),
	}),
	cls("barbarian|xphb", 1, "rage", [ONE_BACK, "You have Resistance to Bludgeoning, Piercing, and Slashing damage.", "you gain a bonus to the damage that increases as you gain levels as a Barbarian", "You have Advantage on Strength checks and Strength saving throws."], {
		gain: rage, uses: (b, o) => [{max: column(b, o, "Rages"), back: BOTH}], finish: (b, o) => b.show(o, {label: "Extra damage", num: column(b, o, "Rage Damage"), plus: true}),
	}),
	cls("barbarian|phb", 3, "primal knowledge", ["When you reach 3rd level and again at 10th level, you gain proficiency in one skill of your choice from the list of skills available to barbarians at 1st level."], {
		gain: (b, o) => b.askProf(`${o.id}:skill`, "skill", b.classSkills("barbarian", o)!, b.finalLevel(o.cls!) >= 10 ? 2 : 1, o),
	}, "tce"),
	cls("barbarian|phb", 20, "primal champion", ["Your Strength and Constitution scores increase by 4.", "Your maximum for those scores is now 24."], {gain: twentieth(["str", "con"], 24)}),
	cls("barbarian|xphb", 20, "primal champion", ["Your Strength and Constitution scores increase by 4, to a maximum of 25."], {gain: twentieth(["str", "con"], 25)}),
	// Until 2024 it was for checks alone
	...(["phb", "xphb"] as const).map(s => cls(`barbarian|${s}`, 18, "indomitable might", [s === "phb" ? "if your total for a Strength check is less than your Strength score, you can use that score in place of the total." : "If your total for a Strength check or Strength saving throw is less than your Strength score, you can use that score in place of the total."], {gain: (b, o) => { if (s === "xphb") b.note("save:str", "Your Strength score is the lowest your total can be", o.src); b.note("skill:athletics", "Your Strength score is the lowest your total can be", o.src); }})),

	// ------------------------------------------------------------------ Bard
	cls("bard|phb", 1, "bardic inspiration", ["You can use this feature a number of times equal to your Charisma modifier (a minimum of once).", "The die becomes a d8 at 5th level, a d10 at 10th level, and a d12 at 15th level."], inspiration),
	cls("bard|xphb", 1, "bardic inspiration", ["You can confer a Bardic Inspiration die a number of times equal to your Charisma modifier (minimum of once), and you regain all expended uses when you finish a Long Rest.", "The die becomes a d8 at level 5, a d10 at level 10, and a d12 at level 15."], inspiration),
	cls("bard|phb", 5, "font of inspiration", ["you regain all of your expended uses of Bardic Inspiration when you finish a short or long rest."], {by: "Bardic Inspiration returns on a Short Rest from this level on"}),
	cls("bard|xphb", 5, "font of inspiration", ["You now regain all your expended uses of Bardic Inspiration when you finish a Short or Long Rest."], {by: "Bardic Inspiration returns on a Short Rest from this level on"}),
	cls("bard|phb", 2, "jack of all trades", ["you can add half your proficiency bonus, rounded down, to any ability check you make that doesn't already include your proficiency bonus."], {
		gain: (b, o) => { b.halfSkill.push({on: () => true, up: false, initiative: true, src: o.src}); },
	}),
	cls("bard|xphb", 2, "jack of all trades", ["You can add half your Proficiency Bonus (round down) to any ability check you make that uses a skill proficiency you lack and that doesn't otherwise use your Proficiency Bonus.", "you can add half your Proficiency Bonus to the check."], {
		gain: (b, o) => { b.halfSkill.push({on: () => true, up: false, src: o.src}); },
	}),
	{kind: "class", uid: "bard|phb", quotes: [], replaces: ["additionalSpells"], quiet: true},
	cls("bard|phb", 10, "magical secrets", ["Choose two spells from any classes, including this one.", "A spell you choose must be of a level you can cast, as shown on the Bard table, or a cantrip.", "The chosen spells count as bard spells for you and are included in the number in the Spells Known column of the Bard table.", "You learn two additional spells from any classes at 14th level and again at 18th level.", "At 14th level, choose two additional spells from any classes, including this one.", "At 18th level, choose two additional spells from any class, including this one."].slice(0, 4), {gain: magicalSecrets}),
	cls("bard|phb", 14, "magical secrets", ["choose two additional spells from any classes, including this one."], {by: "Magical Secrets asks for all of its spells at once"}),
	cls("bard|phb", 18, "magical secrets", ["choose two additional spells from any class, including this one."], {by: "Magical Secrets asks for all of its spells at once"}),
	cls("bard|xphb", 10, "magical secrets", ["you can choose any of your new prepared spells from the Bard, Cleric, Druid, and Wizard spell lists", "whenever you replace a spell prepared for this class, you can replace it with a spell from those lists."], {by: "The data adds those spell lists to the Bard's own"}),

	// ------------------------------------------------------------------ Cleric
	cls("cleric|phb", 2, "channel divinity", ["you can use your Channel Divinity twice between rests, and beginning at 18th level, you can use it three times between rests."], {uses: (b, o) => [{max: steps(b, o, [[2, 1], [6, 2], [18, 3]]), back: SHORT}]}),
	cls("cleric|xphb", 2, "channel divinity", ["You can use this class's Channel Divinity twice.", "You gain additional uses when you reach certain Cleric levels, as shown in the Channel Divinity column of the Cleric Features table.", "You regain one of its expended uses when you finish a Short Rest, and you regain all expended uses when you finish a Long Rest."], {uses: (b, o) => [{max: column(b, o, "Channel Divinity"), back: BOTH}]}),
	cls("cleric|xphb", 2, "divine spark", ["You roll an additional d8 when you reach Cleric levels 7 (2d8), 13 (3d8), and 18 (4d8)."], {
		finish: (b, o) => { b.show(o, {label: "Roll", num: steps(b, o, [[2, 1], [7, 2], [13, 3], [18, 4]]), unit: "d8"}); b.show(o, plus("Added to the roll", b.modPart("wis"))); },
	}),
	cls("cleric|xphb", 5, "sear undead", ["you can roll a number of d8s equal to your Wisdom modifier (minimum of 1d8) and add the rolls together."], {finish: (b, o) => b.show(o, {label: "Damage", num: least1(b, "wis"), unit: "d8"})}),
	cls("paladin|phb", 3, "channel divinity: harness divine power", ["The number of times you can use this feature is based on the level you've reached in this class: 3rd level, once; 7th level, twice; and 15th level, thrice."], {uses: (b, o) => [{max: steps(b, o, [[3, 1], [7, 2], [15, 3]]), back: LONG}]}, "tce"),
	cls("cleric|phb", 2, "channel divinity: harness divine power", ["The number of times you can use this feature is based on the level you've reached in this class: 2nd level, once; 6th level, twice; and 18th level, thrice."], {uses: (b, o) => [{max: steps(b, o, [[2, 1], [6, 2], [18, 3]]), back: LONG}]}, "tce"),
	cls("cleric|xphb", 1, "thaumaturge", ["You know one extra cantrip from the Cleric spell list.", "gives you a bonus to your Intelligence (Arcana or Religion) checks.", "The bonus equals your Wisdom modifier (minimum of +1)."], {gain: scholarly("cleric", ["arcana", "religion"])}),

	// ------------------------------------------------------------------ Druid
	cls("druid|phb", 2, "wild shape", ["You can use this feature twice.", "You regain expended uses when you finish a short or long rest.", "Your druid level determines the beasts you can transform into, as shown in the Beast Shapes table.", "You can stay in a beast shape for a number of hours equal to half your druid level (rounded down).", "At 2nd level, for example, you can transform into any beast that has a challenge rating of 1/4 or lower that doesn't have a flying or swimming speed."], {
		gain: wildShape,
		uses: (b, o) => [{max: steps(b, o, [[2, 2], [20, 99]]), back: SHORT}],
		finish: (b, o) => { b.show(o, {label: "Hours in beast shape", num: num(Math.floor(level(b, o) / 2), "Half your Druid level")}); },
	}),
	cls("druid|phb", 20, "archdruid", ["you can use your Wild Shape an unlimited number of times."], {by: "Wild Shape shows it"}),
	cls("druid|xphb", 2, "wild shape", ["You can use Wild Shape twice.", ONE_BACK, "You gain additional uses when you reach certain Druid levels, as shown in the Wild Shape column of the Druid Features table.", "You stay in that form for a number of hours equal to half your Druid level", "When you assume a Wild Shape form, you gain a number of Temporary Hit Points equal to your Druid level.", "You know four Beast forms for this feature, chosen from among Beast stat blocks that have a maximum Challenge Rating of 1/4 and that lack a Fly Speed", "The Rat, Riding Horse, Spider, and Wolf are recommended.", "Whenever you finish a Long Rest, you can replace one of your known forms with another eligible form.", "your number of known forms and the maximum Challenge Rating for those forms increases, as shown in the Beast Shapes table.", "starting at level 8, you can adopt a form that has a Fly Speed."], {
		gain: wildShape,
		uses: (b, o) => [{max: column(b, o, "Wild Shape"), back: BOTH}],
		finish: (b, o) => { b.show(o, {label: "Hours in a form", num: num(Math.floor(level(b, o) / 2), "Half your Druid level")}); b.show(o, {label: "Temporary Hit Points", num: sum([levelPart(b, o)])}); },
	}),
	cls("ranger|phb", 3, "primal awareness", ["you learn additional spells when you reach certain levels in this class if you don't already know them, as shown in the Primal Awareness Spells table.", "You can cast each of these spells once without expending a spell slot."], {
		gain: (b, o) => { for (const [l, uid] of [[3, "speak with animals"], [5, "beast sense"], [9, "speak with plants"], [13, "locate creature"], [17, "commune with nature"]] as const) if (b.finalLevel(o.cls!) >= l) b.addSpell({uid: `${uid}|phb`, how: "always", ability: "wis", from: o.src, free: {max: num(1, "Uses", o.src), back: LONG}}); },
	}, "tce"),
	cls("warlock|xphb", 11, "mystic arcanum", ["You can cast your arcanum spell once without expending a spell slot, and you must finish a Long Rest before you can cast it in this way again."], {uses: () => []}),
	...["artificer|efa", "artificer|tce"].map(c => cls(c, 11, "spell-storing item", ["The spell stays in the object until it's been used a number of times equal to twice your Intelligence modifier (minimum of twice) or until you use this feature again to store a spell in an object."], {
		uses: (b, o) => [{name: "Stored spell", max: num(Math.max(2, 2 * b.mod("int")), "Twice your Intelligence modifier, at least 2", o.src), back: LONG}],
	})),
	cls("druid|xphb", 1, "druidic", ["you always have the Speak with Animals spell prepared."], {gain: (b, o) => { b.addLanguage("Druidic", o.src); b.addSpell({uid: "speak with animals|xphb", how: "always", ability: "wis", from: o.src}); }}),
	cls("druid|xphb", 1, "magician", ["You know one extra cantrip from the Druid spell list.", "gives you a bonus to your Intelligence (Arcana or Nature) checks.", "The bonus equals your Wisdom modifier (minimum bonus of +1)."], {gain: scholarly("druid", ["arcana", "nature"])}),

	// ------------------------------------------------------------------ Fighter (2014)
	cls("fighter|phb", 1, "second wind", ["you can use a bonus action to regain hit points equal to 1d10 + your fighter level."], {uses: (_b, o) => [{max: num(1, "Uses", o.src), back: SHORT}], finish: (b, o) => b.show(o, plus("Heals 1d10", levelPart(b, o)))}),
	cls("fighter|phb", 2, "action surge", ["Starting at 17th level, you can use it twice before a rest, but only once on the same turn."], {uses: (b, o) => [{max: steps(b, o, [[2, 1], [17, 2]]), back: SHORT}]}),
	cls("fighter|phb", 17, "action surge (two uses)", ["you can use Action Surge twice before a rest, but only once on the same turn."], {quiet: true, by: "Action Surge counts it"}),
	cls("fighter|phb", 5, "extra attack", ["The number of attacks increases to three when you reach 11th level in this class and to four when you reach 20th level in this class."], {
		gain: (b, o) => { const l = b.finalLevel(o.cls!); const n = l >= 20 ? 4 : l >= 11 ? 3 : 2; if (n > b.attackCount.value) b.attackCount = num(n, "Extra Attack", o.src); },
	}),
	cls("fighter|phb", 9, "indomitable", ["You can use this feature twice between long rests starting at 13th level and three times between long rests starting at 17th level."], {uses: (b, o) => [{max: steps(b, o, [[9, 1], [13, 2], [17, 3]]), back: LONG}]}),
	cls("fighter|phb", 13, "indomitable (two uses)", ["you can use Indomitable twice between long rests."], {quiet: true, by: "Indomitable counts it"}),
	cls("fighter|phb", 17, "indomitable (three uses)", ["you can use Indomitable three times between long rests."], {quiet: true, by: "Indomitable counts it"}),

	// ------------------------------------------------------------------ Monk
	cls("monk|phb", 1, "martial arts", ["You can use Dexterity instead of Strength for the attack and damage rolls of your unarmed strikes and monk weapons.", "You can roll a d4 in place of the normal damage of your unarmed strike or monk weapon.", "which are shortswords and any simple melee weapons that don't have the two-handed or heavy property."], {
		gain: (b, o) => b.onFinish(() => martialArts(b, o, i => isMelee(i) && (weaponName(i) === "shortsword" || (i.weaponCategory === "simple" && !prop(i, "2H") && !prop(i, "H"))))),
	}),
	cls("monk|xphb", 1, "martial arts", ["mastery of combat styles that use your Unarmed Strike and Monk weapons", "You gain the following benefits while you are unarmed or wielding only Monk weapons and you aren't wearing armor or wielding a Shield."], {
		gain: (b, o) => b.onFinish(() => martialArts(b, o, i => isMelee(i) && (i.weaponCategory === "simple" || prop(i, "L")))),
	}),
	cls("monk|xphb", 1, "dexterous attacks", ["You can use your Dexterity modifier instead of your Strength modifier for the attack and damage rolls of your Unarmed Strikes and Monk weapons.", "you can use your Dexterity modifier instead of your Strength modifier to determine the save DC."], {gain: (b, o) => b.flag("grapple with other ability", o.src)}),
	cls("monk|phb", 2, "ki", ["Your monk level determines the number of points you have, as shown in the Ki Points column of the Monk table.", "The saving throw DC is calculated as follows:"], {
		uses: (b, o) => [{name: "Ki Points", max: column(b, o, "Ki Points"), back: SHORT}], finish: (b, o) => b.show(o, {label: "Save DC", num: b.dc("wis")}),
	}),
	cls("monk|xphb", 2, "monk's focus", ["Your Monk level determines the number of points you have, as shown in the Focus Points column of the Monk Features table.", "The save DC equals 8 plus your Wisdom modifier and Proficiency Bonus."], {
		uses: (b, o) => [{name: "Focus Points", max: column(b, o, "Focus Points"), back: SHORT}],
	}),
	cls("monk|phb", 2, "unarmored movement", ["your speed increases by 10 feet while you are not wearing armor or wielding a shield.", "This bonus increases when you reach certain monk levels, as shown in the Monk table."], {finish: unarmoredMovement}),
	cls("monk|xphb", 2, "unarmored movement", ["Your speed increases by 10 feet while you aren't wearing armor or wielding a Shield.", "This bonus increases when you reach certain Monk levels, as shown on the Monk Features table."], {finish: unarmoredMovement}),
	cls("monk|phb", 3, "deflect missiles", ["the damage you take from the attack is reduced by 1d10 + your Dexterity modifier + your monk level."], {finish: (b, o) => b.show(o, plus("Damage reduced by 1d10", b.modPart("dex"), levelPart(b, o)))}),
	cls("monk|xphb", 3, "deflect attacks", ["The reduction equals 1d10 plus your Dexterity modifier and Monk level."], {finish: (b, o) => b.show(o, plus("Damage reduced by 1d10", b.modPart("dex"), levelPart(b, o)))}),
	cls("monk|phb", 10, "purity of body", ["your mastery of the ki flowing through you makes you immune to disease and poison."], {gain: (b, o) => { b.addDefense("immune", "Poison", o.src); b.addDefense("condition", "Poisoned", o.src); b.addDefense("condition", "Disease", o.src); }}),
	...([["phb", "diamond soul", "your mastery of ki grants you proficiency in all saving throws."], ["xphb", "disciplined survivor", "Your physical and mental discipline grant you proficiency in all saving throws."]] as const).map(([s, n, q]) => cls(`monk|${s}`, 14, n, [q], {
		gain: (b, o) => { for (const a of Object.keys(ABILITY_NAME) as Ability[]) b.saves.set(a, b.saves.get(a) ?? o.src); },
	})),
	cls("monk|xphb", 20, "body and mind", ["Your Dexterity and Wisdom scores increase by 4, to a maximum of 25."], {gain: twentieth(["dex", "wis"], 25)}),

	// ------------------------------------------------------------------ Paladin
	cls("paladin|phb", 1, "divine sense", ["You can use this feature a number of times equal to 1 + your Charisma modifier."], {uses: b => [{max: num(Math.max(0, 1 + b.mod("cha")), "1 + Charisma modifier"), back: LONG}]}),
	...(["phb", "xphb"] as const).map(s => cls(`paladin|${s}`, 1, "lay on hands", [s === "phb" ? "you can restore a total number of hit points equal to your paladin level × 5." : "you can restore a total number of Hit Points equal to five times your Paladin level."], {
		uses: (b, o) => [{name: "Lay on Hands", max: sum([levelPart(b, o, 5)]), back: LONG}],
	})),
	cls("paladin|phb", 3, "channel divinity", ["You must then finish a short or long rest to use your Channel Divinity again."], {uses: (_b, o) => [{max: num(1, "Uses", o.src), back: SHORT}]}),
	cls("paladin|xphb", 3, "channel divinity", ["You can use this class's Channel Divinity twice.", "You gain an additional use when you reach Paladin level 11.", "You regain one of its expended uses when you finish a Short Rest, and you regain all expended uses when you finish a Long Rest."], {uses: (b, o) => [{max: column(b, o, "Channel Divinity"), back: BOTH}]}),
	cls("paladin|phb", 3, "divine health", ["the divine magic flowing through you makes you immune to disease."], {gain: (b, o) => b.addDefense("condition", "Disease", o.src)}),
	cls("paladin|phb", 6, "aura of protection", ["the creature gains a bonus to the saving throw equal to your Charisma modifier (with a minimum bonus of +1).", "At 18th level, the range of this aura increases to 30 feet."], {gain: aura, finish: (b, o) => b.show(o, {label: "Aura, in feet", num: steps(b, o, [[6, 10], [18, 30]])})}),
	cls("paladin|xphb", 6, "aura of protection", ["You and your allies in the aura gain a bonus to saving throws equal to your Charisma modifier (minimum bonus of +1)."], {gain: aura, finish: (b, o) => b.show(o, {label: "Aura, in feet", num: steps(b, o, [[6, 10], [18, 30]])})}),
	cls("paladin|phb", 10, "aura of courage", ["you and friendly creatures within 10 feet of you can't be frightened while you are conscious.", "At 18th level, the range of this aura increases to 30 feet."], {gain: (b, o) => b.addDefense("condition", "Frightened", o.src, "while conscious")}),
	cls("paladin|xphb", 10, "aura of courage", ["You and your allies have Immunity to the Frightened condition while in your Aura of Protection."], {gain: (b, o) => b.addDefense("condition", "Frightened", o.src, "in your Aura of Protection")}),
	cls("paladin|phb", 18, "aura improvements", ["the range of your Aura of Protection increases to 30 feet."], {quiet: true, by: "The auras themselves show their range"}),
	cls("paladin|xphb", 9, "abjure foes", ["you can target a number of creatures equal to your Charisma modifier (minimum of one creature) that you can see within 60 feet of yourself."], {finish: (b, o) => b.show(o, {label: "Creatures", num: least1(b, "cha")})}),

	// ------------------------------------------------------------------ Ranger
	cls("ranger|phb", 1, "favored enemy", ["Choose a type of favored enemy:", "Alternatively, you can select two races of humanoid (such as gnolls and orcs) as favored enemies.", "you also learn one language of your choice that is spoken by your favored enemies, if they speak one at all.", "You choose one additional favored enemy, as well as an associated language, at 6th and 14th level."], {
		gain: (b, o) => {
			const l = b.finalLevel(o.cls!), n = l >= 14 ? 3 : l >= 6 ? 2 : 1;
			b.pick({id: `${o.id}:enemy`, kind: "option", title: "Favored Enemy", ask: `Choose ${n === 1 ? "a kind of enemy you know well" : `${n} kinds of enemy you know well`}.`, count: n, options: plain(ENEMIES), owner: o});
			b.askLanguage(`${o.id}:language`, ["standard", "exotic"], n, o, {title: "Favored Enemy: languages", ask: `Choose ${n === 1 ? "a language" : `${n} languages`} your favored enemies speak, if they speak one.`, optional: true});
			b.note("skill:survival", "Advantage to track your favored enemies", o.src);
		},
	}),
	cls("ranger|phb", 6, "favored enemy and natural explorer improvements", ["At 6th level, you choose one additional favored enemy, as well as an associated language.", "At 6th level, you gain an additional favored terrain."], {quiet: true, by: "Favored Enemy and Natural Explorer ask for all of them"}),
	cls("ranger|phb", 14, "favored enemy improvement", ["you choose one additional favored enemy, as well as an associated language."], {quiet: true, by: "Favored Enemy asks for all of them"}),
	cls("ranger|phb", 1, "natural explorer", ["Choose one type of favored terrain:", "your proficiency bonus is doubled if you are using a skill that you're proficient in.", "You choose additional favored terrain types at 6th and 10th level."], {
		gain: (b, o) => {
			const l = b.finalLevel(o.cls!), n = l >= 10 ? 3 : l >= 6 ? 2 : 1;
			b.pick({id: `${o.id}:terrain`, kind: "option", title: "Natural Explorer", ask: `Choose ${n === 1 ? "the kind of land you know best" : `${n} kinds of land you know best`}.`, count: n, options: plain(TERRAIN), owner: o});
		},
	}),
	cls("ranger|phb", 10, "natural explorer improvement", ["You gain an additional favored terrain."], {quiet: true, by: "Natural Explorer asks for all of them"}),
	cls("ranger|xphb", 1, "favored enemy", ["You can cast it twice without expending a spell slot, and you regain all expended uses of this ability when you finish a Long Rest.", "The number of times you can cast the spell without a spell slot increases when you reach certain Ranger levels, as shown in the Favored Enemy column of the Ranger Features table."], {
		casts: true, uses: () => [], finish: (b, o) => b.freeCast(o, "hunter's mark", column(b, o, "Favored Enemy"), LONG),
	}),
	cls("ranger|phb", 6, "deft explorer improvement", ["You gain an additional benefit when you reach 6th level in this class.", "Your walking speed increases by 5, and you gain a climbing speed and a swimming speed equal to your walking speed."], {
		gain: (b, o) => { b.moreSpeed(5, o.src); b.moveAs("Climb", 1, o.src); b.moveAs("Swim", 1, o.src); },
	}, "tce"),
	cls("ranger|phb", 1, "favored foe", ["This feature's extra damage increases when you reach certain levels in this class: to 1d6 at 6th level and to 1d8 at 14th level."], {
		uses: b => [{max: b.pbNum(), back: LONG}], finish: (b, o) => b.show(o, {label: "Extra damage", num: num(1, "Dice"), unit: die(b, o, [[1, "d4"], [6, "d6"], [14, "d8"]])}),
	}, "tce"),

	// ------------------------------------------------------------------ Rogue
	...(["phb", "xphb"] as const).map(s => cls(`rogue|${s}`, 1, "sneak attack", [s === "phb" ? "The amount of the extra damage increases as you gain levels in this class, as shown in the Sneak Attack column of the Rogue table." : "The extra damage increases as you gain Rogue levels, as shown in the Sneak Attack column of the Rogue Features table."], {
		finish: (b, o) => b.show(o, {label: "Extra damage", num: column(b, o, "Sneak Attack"), unit: "d6"}),
	})),
	cls("rogue|phb", 1, "thieves' cant", ["During your rogue training you learned thieves' cant"], {gain: (b, o) => b.addLanguage("Thieves' Cant", o.src)}),
	cls("rogue|xphb", 1, "thieves' cant", ["You know Thieves' Cant and one other language of your choice, which you choose from the language tables in chapter 2."], {gain: (b, o) => { b.addLanguage("Thieves' Cant", o.src); b.askLanguage(`${o.id}:language`, ["standard", "rare"], 1, o); }}),
	cls("rogue|phb", 11, "reliable talent", ["you can treat a d20 roll of 9 or lower as a 10."], {gain: (b, o) => b.note("checks", "With a proficiency you have, a d20 roll of 9 or lower counts as 10", o.src)}),
	cls("rogue|xphb", 7, "reliable talent", ["you can treat a d20 roll of 9 or lower as a 10."], {gain: (b, o) => b.note("checks", "With a skill or tool proficiency you have, a d20 roll of 9 or lower counts as 10", o.src)}),
	cls("rogue|phb", 15, "slippery mind", ["You gain proficiency in Wisdom saving throws."], {gain: (b, o) => { b.saves.set("wis", b.saves.get("wis") ?? o.src); }}),

	// ------------------------------------------------------------------ Sorcerer
	cls("sorcerer|phb", 2, "sorcery points", ["You have 2 sorcery points, and you gain one additional point every time you level up, to a maximum of 20 at level 20.", "You regain all spent sorcery points when you finish a long rest."], {uses: (b, o) => [{max: column(b, o, "Sorcery Points"), back: LONG}]}),
	cls("sorcerer|xphb", 2, "font of magic", ["You have 2 Sorcery Points, and you gain more as you reach higher levels, as shown in the Sorcery Points column of the Sorcerer Features table.", "You regain all expended Sorcery Points when you finish a Long Rest."], {uses: (b, o) => [{name: "Sorcery Points", max: column(b, o, "Sorcery Points"), back: LONG}]}),

	// ------------------------------------------------------------------ Warlock
	cls("warlock|xphb", 9, "contact patron", ["you always have the Contact Other Plane spell prepared.", "you can cast the spell without expending a spell slot to contact your patron, and you automatically succeed on the spell's saving throw."], {
		gain: (b, o) => b.addSpell({uid: "contact other plane|xphb", how: "always", ability: "cha", from: o.src, free: {max: num(1, "Uses", o.src), back: LONG}}),
	}),
	cls("warlock|xphb", 2, "magical cunning", ["you regain expended Pact Magic spell slots but no more than a number equal to half your maximum (round up)."], {
		uses: (_b, o) => [{max: num(1, "Uses", o.src), back: LONG}], finish: (b, o) => { const n = b.casters.find(c => c.pact)?.slots.at(-1) ?? 0; b.show(o, {label: "Slots regained", num: num(level(b, o) >= 20 ? n : Math.ceil(n / 2), level(b, o) >= 20 ? "All of them, by Eldritch Master" : "Half your Pact Magic slots, rounded up")}); },
	}),
	cls("warlock|xphb", 20, "eldritch master", ["When you use your Magical Cunning feature, you regain all your expended Pact Magic spell slots."], {by: "Magical Cunning counts it"}),

	// ------------------------------------------------------------------ Wizard
	...(["phb", "xphb"] as const).map(s => cls(`wizard|${s}`, 1, "arcane recovery", [s === "phb" ? "The spell slots can have a combined level that is equal to or less than half your wizard level (rounded up), and none of the slots can be 6th level or higher." : "The spell slots can have a combined level equal to no more than half your Wizard level (round up), and none of the slots can be level 6 or higher."], {
		uses: (_b, o) => [{max: num(1, "Uses", o.src), back: LONG}], finish: (b, o) => b.show(o, {label: "Combined slot levels", num: num(Math.ceil(level(b, o) / 2), "Half your Wizard level, rounded up")}),
	})),
	cls("wizard|phb", 18, "spell mastery", ["Choose a 1st-level wizard spell and a 2nd-level wizard spell that are in your spellbook.", "You can cast those spells at their lowest level without expending a spell slot when you have them prepared."], {
		gain: (b, o) => { for (const l of [1, 2]) fromBook(b, o, `l${l}`, `Spell Mastery: level ${l}`, `Choose a level ${l} spell from your book. You can cast it at will while it is prepared.`, 1, x => x === l, uid => b.onFinish(() => { for (const s of b.spells) if (s.uid === uid && s.how === "prepared") s.use = `At will, at level ${l}`; })); },
	}),
	cls("wizard|xphb", 18, "spell mastery", ["Choose a level 1 and a level 2 spell in your spellbook that have a casting time of an action.", "You always have those spells prepared, and you can cast them at their lowest level without expending a spell slot."], {
		gain: (b, o) => { for (const l of [1, 2]) fromBook(b, o, `l${l}`, `Spell Mastery: level ${l}`, `Choose a level ${l} spell from your book. It is always prepared, and you can cast it at will.`, 1, (x, e) => x === l && e.time?.[0]?.unit === "action", uid => b.addSpell({uid, how: "always", ability: "int", from: o.src, use: `At will, at level ${l}`}), "Whenever you finish a Long Rest, you can study your spellbook and replace one of those spells with an eligible spell of the same level from the book."); },
	}),
	...(["phb", "xphb"] as const).map(s => cls(`wizard|${s}`, 20, "signature spells", s === "phb" ? ["Choose two 3rd-level wizard spells in your spellbook as your signature spells.", "You always have these spells prepared, they don't count against the number of spells you have prepared, and you can cast each of them once at 3rd level without expending a spell slot."] : ["Choose two level 3 spells in your spellbook as your signature spells.", "You always have these spells prepared, and you can cast each of them once at level 3 without expending a spell slot."], {
		gain: (b, o) => fromBook(b, o, "spells", "Signature Spells", "Choose two level 3 spells from your book. They are always prepared, and you can cast each once without a slot.", 2, x => x === 3, uid => b.addSpell({uid, how: "always", ability: "int", from: o.src, free: {max: num(1, "Uses", o.src), back: SHORT}})),
	})),
];
export {SKILLS};
