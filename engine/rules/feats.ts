// Feats from every book but the 2024 Player's Handbook, and named options: fighting styles, invocations, pacts, runes and infusions.
import {ABILITIES, ABILITY_NAME, cap, num, sum, type Ability} from "../model.ts";
import {SKILLS, type Build, type Owner, type Rule} from "../derive/build.ts";
import {askFeat} from "../derive/classes.ts";
import type {Ent} from "../loader/copy.ts";
import {adv, die, feat, hooks, isMelee, isRanged, least1, level, option, pbPart, plus, prop, weaponName} from "./kit.ts";
import {table} from "./subclasses.ts";

const LONG = "Long Rest", SHORT = "Short or Long Rest";
const dcOr = (b: Build): Ability => (b.mod("dex") > b.mod("str") ? "dex" : "str");
/** One extra superiority die of a d6, added to any the hero has already. */
const extraDie: Partial<Rule> = {
	uses: (b, o) => {
		const had = b.resources.find(r => r.name === "Superiority Dice");
		if (had) { had.max = sum([...had.max.parts, {label: `${o.src.label} (a d6)`, value: 1, src: o.src}]); return []; }
		return [{name: "Superiority Dice", max: num(1, "Dice", o.src), back: SHORT, die: "d6"}];
	},
	finish: (b, o) => { b.show(o, {label: "Save DC", num: b.dc(dcOr(b))}); },
};
const DIE = "You gain one superiority die, which is a d6 (this die is added to any superiority dice you have from another source).";
/** Expertise in one skill the hero has, after the feat's own proficiencies are chosen. */
const oneExpertise = (b: Build, o: Owner) => b.askExpertise(`${o.id}:expertise`, Object.keys(SKILLS), 1, o);
const EXPERT = ["Choose one skill in which you have proficiency.", "You gain expertise with that skill, which means your proficiency bonus is doubled for any ability check you make with it.", "The skill you choose must be one that isn't already benefiting from a feature, such as Expertise, that doubles your proficiency bonus."];
/** Learns a named cantrip, or another one from a class list if the hero already knows it. */
const cantripOr = (uid: string, list: string) => (b: Build, o: Owner) => b.defer(40, () => {
	if (b.spells.some(s => s.uid === uid && s.from.uid !== o.src.uid)) b.askSpells(`${o.id}:instead`, [{levels: [0], classes: [list]}], 1, true, o, u => b.addSpell({uid: u, how: "cantrip", ability: o.ability ?? null, from: o.src}));
	else b.addSpell({uid, how: "cantrip", ability: o.ability ?? null, from: o.src});
});
/** "-5 to hit, +10 damage", shown as a note because it is chosen attack by attack. */
const heavy = (ok: (i: Ent) => boolean) => (b: Build, o: Owner) => { hooks(b).notes.push(i => (ok(i) ? {on: "attack", text: "Before attacking you may take −5 to hit for +10 damage", from: o.src} : null)); };
const element = (b: Build, o: Owner) => {
	const options = ["Acid", "Cold", "Fire", "Lightning", "Thunder"].map(t => ({id: t.toLowerCase(), label: t, blocked: b.flags.has(`elemental adept ${t}`) ? "You chose this type the last time you took the feat" : undefined}));
	for (const t of b.pick({id: `${o.id}:element`, kind: "damage", title: "Elemental Adept: damage type", ask: "Choose the damage type your spells master.", count: 1, options, owner: o})) b.flag(`elemental adept ${cap(t)}`, o.src);
};
const abilityFor = (b: Build, o: Owner): Ability | null => (b.pick({id: `${o.id}:spellAbility`, kind: "ability", title: `${o.src.label}: spellcasting ability`, ask: "Choose the ability you cast these spells with.", count: 1, options: (["int", "wis", "cha"] as Ability[]).map(a => ({id: a, label: ABILITY_NAME[a]})), owner: o, step: "spells"})[0] as Ability) ?? null;

export const FEATS_OLDER: Rule[] = [
	// The data's field names Detect Magic only
	feat("mark of detection|efa", ["You always have the Detect Magic and Detect Poison and Disease spells prepared.", "You can cast each spell once without a spell slot, and you regain the ability to cast it in that way when you finish a Long Rest."], {
		finish: (b, o) => { const like = b.spells.find(s => s.uid === "detect magic|xphb" && s.from.uid === o.src.uid); b.addSpell({uid: "detect poison and disease|xphb", how: "always", ability: like?.ability ?? null, from: o.src, free: {max: num(1, "Uses", o.src), back: LONG}}); },
	}),
	feat("watchers|rhw", ["Whenever you take the Search action, you can roll 1d4 and add the number rolled to any ability check made as part of that action."], {gain: (b, o) => b.note("checks", "You can roll 1d4 and add it to checks made with the Search action", o.src)}),
	feat("shield master|phb", ["If you aren't incapacitated, you can add your shield's AC bonus to any Dexterity saving throw you make against a spell or other harmful effect that targets only you."], {
		gain: (b, o) => b.note("save:dex", "Add your shield's Armor Class bonus against an effect that targets only you", o.src),
	}),
	feat("actor|phb", ["You have advantage on Charisma (Deception) and Charisma (Performance) checks when trying to pass yourself off as a different person."], {gain: (b, o) => adv(b, o, ["skill:deception", "skill:performance"], "Advantage to pass yourself off as someone else")}),
	feat("alert|phb", ["You gain a +5 bonus to initiative.", "You can't be surprised while you are conscious."], {gain: (b, o) => { b.initiative.push({label: "Alert", value: 5, src: o.src}); b.addDefense("condition", "Surprise", o.src, "while conscious"); }}),
	feat("defensive duelist|phb", ["you can use your reaction to add your proficiency bonus to your AC for that attack"], {finish: (b, o) => b.show(o, plus("Parry bonus to AC", pbPart(b)))}),
	feat("dual wielder|phb", ["You gain a +1 bonus to AC while you are wielding a separate melee weapon in each hand."], {gain: (b, o) => b.acSometimes.push({label: "with a melee weapon in each hand", part: () => ({label: "Dual Wielder", value: 1, src: o.src})})}),
	feat("durable|phb", ["the minimum number of hit points you regain from the roll equals twice your Constitution modifier (minimum of 2)."], {finish: (b, o) => b.show(o, {label: "Least regained per Hit Die", num: num(Math.max(2, 2 * b.mod("con")), "Twice your Constitution modifier, at least 2")})}),
	feat("elemental adept|phb", ["When you gain this feat, choose one of the following damage types: acid, cold, fire, lightning, or thunder.", "Each time you do so, you must choose a different damage type."], {gain: element}),
	feat("great weapon master|phb", ["you can choose to take a -5 penalty to the attack roll.", "If the attack hits, you add +10 to the attack's damage."], {gain: heavy(i => isMelee(i) && prop(i, "H"))}),
	feat("sharpshooter|phb", ["you can choose to take a -5 penalty to the attack roll.", "If the attack hits, you add +10 to the attack's damage."], {gain: heavy(isRanged)}),
	feat("healer|phb", ["restore 1d6 + 4 hit points to it, plus additional hit points equal to the creature's maximum number of Hit Dice."], {by: "The number depends on the creature treated"}),
	feat("heavy armor master|phb", ["bludgeoning, piercing, and slashing damage that you take from nonmagical attacks is reduced by 3."], {finish: (b, o) => b.show(o, {label: "Damage reduced by", num: num(3, "Heavy Armor Master")})}),
	feat("inspiring leader|phb", ["Each creature can gain temporary hit points equal to your level + your Charisma modifier."], {finish: (b, o) => b.show(o, {label: "Temporary Hit Points", num: sum([{label: "Character level", value: b.level}, b.modPart("cha")])})}),
	feat("lucky|phb", ["You have 3 luck points.", "You regain your expended luck points when you finish a long rest."], {uses: (_b, o) => [{name: "Luck Points", max: num(3, "Points", o.src), back: LONG}]}),
	feat("martial adept|phb", [DIE, "You learn two maneuvers of your choice from among those available to the Battle Master archetype in the fighter class.", "You regain your expended superiority dice when you finish a short or long rest."], extraDie),
	feat("medium armor master|phb", ["When you wear medium armor, you can add 3, rather than 2, to your AC if you have a Dexterity of 16 or higher.", "Wearing medium armor doesn't impose disadvantage on your Dexterity (Stealth) checks."], {gain: (b, o) => { b.mediumDexCap = {value: 3, src: o.src}; b.flag("quiet medium armor", o.src); }}),
	feat("observant|phb", ["You have a +5 bonus to your passive Wisdom (Perception) and passive Intelligence (Investigation) scores."], {gain: (b, o) => { b.passiveBonus.push({label: "Observant", value: 5, src: o.src}); b.note("skill:investigation", "+5 to the passive score", o.src); }}),
	feat("polearm master|phb", ["you can use a bonus action to make a melee attack with the opposite end of the weapon", "The weapon's damage die for this attack is a d4, and the attack deals bludgeoning damage."], {
		gain: (b, o) => { hooks(b).notes.push(i => (["glaive", "halberd", "quarterstaff", "spear"].includes(weaponName(i)) ? {on: "damage", text: "Bonus Action after attacking: hit with the other end for a d4 of bludgeoning damage", from: o.src} : null)); },
	}),
	feat("tavern brawler|phb", ["You are proficient with improvised weapons.", "Your unarmed strike uses a d4 for damage."], {gain: (b, o) => { b.trainWeapon("improvised", "Improvised weapons", o.src); hooks(b).unarmed.push({dice: "1d4", src: o.src}); }}),
	feat("tough|phb", ["Your hit point maximum increases by an amount equal to twice your level when you gain this feat.", "Whenever you gain a level thereafter, your hit point maximum increases by an additional 2 hit points."], {finish: (b, o) => { b.hp.push({label: `Tough: 2 × level ${b.level}`, value: 2 * b.level, src: o.src}); }}),
	feat("war caster|phb", ["You have advantage on Constitution saving throws that you make to maintain your concentration on a spell when you take damage."], {gain: (b, o) => adv(b, o, ["save:con"], "Advantage to keep concentration when you take damage")}),
	feat("grappler|phb", ["You have advantage on attack rolls against a creature you are grappling."], {by: "Decided attack by attack"}),
	feat("dungeon delver|phb", ["You have advantage on saving throws made to avoid or resist traps.", "You have resistance to the damage dealt by traps."], {gain: (b, o) => { b.note("saves", "Advantage to avoid or resist traps", o.src); b.addResist("Damage dealt by traps", o.src); }}),
	feat("prodigy|xge", ["You gain one skill proficiency of your choice, one tool proficiency of your choice, and fluency in one language of your choice.", ...EXPERT], {
		replaces: ["skillProficiencies", "toolProficiencies", "languageProficiencies", "expertise", "skillToolLanguageProficiencies"],
		gain: (b, o) => { b.askProf(`${o.id}:skill`, "skill", Object.keys(SKILLS), 1, o); b.askProf(`${o.id}:tool`, "tool", b.toolList().map(i => i.name.toLowerCase()), 1, o); b.askLanguage(`${o.id}:language`, ["standard", "rare", "exotic"], 1, o); oneExpertise(b, o); },
	}),
	feat("skill expert|tce", EXPERT, {replaces: ["expertise"], gain: oneExpertise}),
	feat("dragon hide|xge", ["While you aren't wearing armor, you can calculate your AC as 13 + your Dexterity modifier.", "If you hit with them, you deal slashing damage equal to 1d4 + your Strength modifier"], {gain: (b, o) => { b.addArmorFormula(o, 13, ["dex"]); hooks(b).unarmed.push({dice: "1d4", src: o.src, type: "Slashing"}); }}),
	feat("squat nimbleness|xge", ["Increase your walking speed by 5 feet.", "You have advantage on any Strength (Athletics) or Dexterity (Acrobatics) check you make to escape from being grappled."], {gain: (b, o) => { b.moreSpeed(5, o.src); adv(b, o, ["skill:athletics", "skill:acrobatics"], "Advantage to escape from being grappled"); }}),
	feat("dwarven fortitude|xge", ["you can spend one Hit Die to heal yourself.", "Roll the die, add your Constitution modifier, and regain a number of hit points equal to the total (minimum of 1)."], {finish: (b, o) => b.show(o, plus("Added to the Hit Die", b.modPart("con")))}),
	feat("chef|tce", ["You can prepare enough of this food for a number of creatures equal to 4 + your proficiency bonus.", "you can cook a number of treats equal to your proficiency bonus."], {finish: (b, o) => { b.show(o, {label: "Creatures fed", num: sum([{label: "Base", value: 4}, pbPart(b)])}); b.show(o, {label: "Treats", num: b.pbNum()}); }}),
	feat("poisoner|tce", ["you can create a number of doses of potent poison equal to your proficiency bonus."], {finish: (b, o) => b.show(o, {label: "Doses", num: b.pbNum()})}),
	feat("gunner|tce", ["You gain proficiency with firearms"], {gain: (b, o) => b.trainWeapon("firearms", "Firearms", o.src)}),
	feat("metamagic adept|tce", ["You gain 2 sorcery points to spend on Metamagic (these points are added to any sorcery points you have from another source but can be used only on Metamagic).", "You regain all spent sorcery points when you finish a long rest."], {uses: (_b, o) => [{name: "Sorcery Points for Metamagic", max: num(2, "Points", o.src), back: LONG}]}),
	feat("fighting initiate|tce", ["you learn one Fighting Style option of your choice from the fighter class.", "If you already have a style, the one you choose must be different."], {by: "The feat's own list asks for it, and marks styles the hero has"}),
	feat("eldritch adept|tce", ["you learn one Eldritch Invocation option of your choice from the warlock class."], {by: "The feat's own list asks for it"}),
	feat("artificer initiate|tce", ["You learn one cantrip of your choice from the artificer spell list, and you learn one 1st-level spell of your choice from that list.", "You gain proficiency with one type of artisan's tools of your choice"], {by: "The feat's own fields ask for them"}),
	feat("revenant blade|erlw", ["While you are holding a double-bladed scimitar with two hands, you gain a +1 bonus to Armor Class.", "A double-bladed scimitar has the finesse property when you wield it."], {
		gain: (b, o) => { b.acSometimes.push({label: "holding a double-bladed scimitar", part: () => ({label: "Revenant Blade", value: 1, src: o.src})}); hooks(b).ability.push(i => (i !== "unarmed" && weaponName(i) === "double-bladed scimitar" ? {use: "dex", src: o.src} : null)); },
	}),
	feat("aberrant dragonmark|erlw", ["You learn a cantrip of your choice from the sorcerer spell list.", "choose a 1st-level spell from the sorcerer spell list."], {by: "The feat's own spell field asks for both"}),
	feat("aberrant dragonmark|efa", ["You know one cantrip of your choice from the Sorcerer spell list.", "choose a level 1 spell from that spell list.", "You always have that spell prepared."], {by: "The feat's own spell field asks for both"}),
	// The data tucks the last two sentences into Storm Strike, so its other five versions lose them
	feat("strike of the giants|bgg", ["Once per turn, when you hit a target with a melee weapon attack or a ranged weapon attack using a thrown weapon, you can imbue the attack with an additional effect", "The saving throw DC for these effects equals 8 + your proficiency bonus + your Strength or Constitution modifier.", "You can use this feat a number of times equal to your proficiency bonus, and you regain all expended uses when you finish a long rest."], {
		uses: (b, o) => [{max: sum([{...pbPart(b), src: o.src}]), back: LONG}],
		finish: (b, o) => b.show(o, {label: "Save DC", num: b.dc(b.mod("con") > b.mod("str") ? "con" : "str")})}),
	feat("rune shaper|bgg", ["You know a number of runes equal to half your proficiency bonus (rounded down), chosen from the Rune Spells table.", "Each time you gain a level, you can replace one of the runes you know with another one from the Rune Spells table.", "You learn the comprehend languages spell.", "You can cast this spell without expending a spell slot, and you must finish a long rest before you can cast it in this way again.", "Once you cast the spell in this way, you can't do so again until you finish a long rest."], {
		replaces: ["additionalSpells"],
		gain: (b, o) => {
			const ability = abilityFor(b, o), free = {max: num(1, "Uses", o.src), back: LONG};
			b.addSpell({uid: b.spellUid("comprehend languages"), how: "always", ability, from: o.src, free});
			const rows = table(o.ent.entries, "Rune");
			for (const r of b.pick({id: `${o.id}:rune`, kind: "option", title: "Rune Shaper: runes", ask: `Choose ${Math.floor(b.pb / 2)} of the giants' runes.`, count: Math.floor(b.pb / 2), options: rows.map(x => ({id: x[0].toLowerCase(), label: x[0], note: x[1], kind: "spell" as const, uid: b.spellUid(x[1])})), owner: o, swap: {count: 1, when: "level", quote: "Each time you gain a level, you can replace one of the runes you know with another one from the Rune Spells table."}})) {
				b.addSpell({uid: b.spellUid(rows.find(x => x[0].toLowerCase() === r)![1]), how: "always", ability, from: o.src, free});
			}
		},
	}),
	// Feats of a setting that build on an earlier one: what they add to their dice
	feat("adept of the white robes|dsotdq", ["reduce the damage the target takes by the total rolled on those dice + your spellcasting ability modifier."], {finish: (b, o) => { const a = b.abilityOf("initiate of high sorcery"); if (a) b.show(o, plus("Added to the ward's dice", b.modPart(a))); }}),
	feat("knight of the rose|dsotdq", ["the target gains temporary hit points equal to 1d8 + your proficiency bonus + the ability modifier of the ability score increased by this feat."], {finish: (b, o) => { if (o.ability) b.show(o, plus("Added to the 1d8 of Bolstering Rally", pbPart(b), b.modPart(o.ability))); }}),
	feat("baleful scion|sato", ["The necrotic damage equals 1d6 + your proficiency bonus, and you regain a number of hit points equal to this necrotic damage dealt."], {finish: (b, o) => b.show(o, plus("Added to the 1d6 of Grasp of Avarice", pbPart(b)))}),
	feat("righteous heritor|sato", ["you can use your reaction to reduce that damage by 1d10 + your proficiency bonus."], {finish: (b, o) => b.show(o, plus("Added to the 1d10 of Soothe Pain", pbPart(b)))}),
	feat("ember of the fire giant|bgg", ["On a failed save, a creature takes fire damage equal to 1d8 + your proficiency bonus"], {finish: (b, o) => b.show(o, plus("Added to the 1d8 of Searing Ignition", pbPart(b)))}),
	feat("vigor of the hill giant|bgg", ["you regain additional hit points equal to your Constitution modifier + your proficiency bonus."], {finish: (b, o) => b.show(o, plus("Extra healing after a meal", b.modPart("con"), pbPart(b)))}),
	feat("keenness of the stone giant|bgg", ["The attack is a ranged spell attack with a range of 60 feet that uses the ability score you increased with this feat as the spellcasting ability.", "the target must succeed on a Strength saving throw (DC equals 8 + your proficiency bonus + the spellcasting ability modifier)"], {finish: (b, o) => { if (!o.ability) return; b.show(o, plus("To hit with a thrown rock", pbPart(b), b.modPart(o.ability))); b.show(o, {label: "Save DC", num: b.dc(o.ability)}); }}),
	feat("purple dragon commandant|frhof", ["The ally gains Temporary Hit Points equal to 2d6 plus the modifier of the ability score increased by this feat."], {finish: (b, o) => { if (o.ability) b.show(o, plus("Added to the 2d6 of Encourage Ally", b.modPart(o.ability))); }}),
	feat("greater aberrant mark|efa", ["You gain a number of Temporary Hit Points equal to the number rolled plus your Constitution modifier"], {finish: (b, o) => b.show(o, plus("Added to the dice of Mark of Inspiration", b.modPart("con")))}),
	feat("greater mark of hospitality|efa", ["the creature gains Temporary Hit Points equal to your Proficiency Bonus plus your Intelligence, Wisdom, or Charisma modifier (choose when you select this feat)."], {gain: (b, o) => { const a = b.pick({id: `${o.id}:hospitality`, kind: "ability", title: `${o.src.label}: ability`, ask: "Choose the ability that counts for Improved Hospitality.", count: 1, options: (["int", "wis", "cha"] as Ability[]).map(x => ({id: x, label: ABILITY_NAME[x]})), owner: o})[0] as Ability | undefined; if (a) b.onFinish(() => b.show(o, {label: "Temporary Hit Points of Improved Hospitality", num: sum([pbPart(b), b.modPart(a)])})); }}),
	feat("conjuration adept|au", ["While maintaining Concentration on a spell from the Conjuration school, you gain a bonus to Constitution saving throws to maintain this Concentration.", "This bonus is equal to the ability modifier of the score increased by this feat."], {finish: (b, o) => { if (o.ability) b.show(o, plus("Added to Constitution saves for Concentration on Conjuration spells", b.modPart(o.ability))); }}),
	feat("bloodlust|abh", ["regain a number of Hit Points equal to the number rolled plus your Constitution modifier."], {finish: (b, o) => b.show(o, plus("Added to the die of Sanguine Feast", b.modPart("con")))}),
	feat("planar wanderer|sato", ["When you finish a long rest, you gain resistance to either acid, cold, or fire damage (your choice) until you finish your next long rest."], {
		gain: (b, o) => { for (const t of b.pick({id: `${o.id}:adapted`, kind: "damage", title: "Planar Adaptation", ask: "Choose the damage you resist until your next long rest.", count: 1, options: ["acid", "cold", "fire"].map(x => ({id: x, label: cap(x)})), owner: o, swap: {count: 1, when: "rest", quote: "When you finish a long rest, you gain resistance to either acid, cold, or fire damage (your choice) until you finish your next long rest."}})) b.addResist(cap(t), o.src); },
	}),
	feat("zhentarim tactics|frhof", ["When you finish a Long Rest, choose a skill in which you have proficiency.", "You have Expertise in that skill until you finish your next Long Rest."], {gain: (b, o) => b.askExpertise(`${o.id}:merc`, Object.keys(SKILLS), 1, o, [], {swap: {count: 1, when: "rest", quote: "When you finish a Long Rest, choose a skill in which you have proficiency."}})}),
	feat("scion of the outer planes|sato", ["Choose a type of plane listed in the Planar Infusion table.", "Your choice gives you resistance to a damage type and the ability to cast a cantrip, as specified in the table."], {
		// The data asks for any of the five damage types, but the plane decides it
		replaces: ["resist"],
		gain: (b, o) => { const got = b.char.picks[`${o.id}:spells`]?.[0]; const row = table(o.ent.entries, "Plane").find(r => r[0].toLowerCase() === got); if (row) b.addResist(row[1], o.src); },
	}),
	feat("enclave magic|frhof", ["You have Advantage on ability checks when taking the Influence action with Beasts."], {gain: (b, o) => b.note("checks", "Advantage when taking the Influence action with Beasts", o.src)}),
	feat("order's resilience|frhof", ["If you are within 5 feet of an ally that doesn't have the Incapacitated condition, you and that ally have Advantage on Strength saving throws."], {gain: (b, o) => b.note("save:str", "Advantage while an ally is within 5 feet", o.src)}),
	feat("potent dragonmark|efa", ["You always have the spells on your Spells of the Mark list (if any) prepared.", "You have one extra spell slot to cast the spells granted by your Dragonmark feat.", "The spell slot's level is half your level (round up), to a maximum of level 5.", "You regain the expended slot when you finish a Short or Long Rest."], {
		// The score it raises is the one the dragonmark's spells use, so it isn't asked again
		replaces: ["ability"],
		gain: (b, o) => {
			const marks = new Set(b.feats.filter(f => b.db.get("feat", f)?.category === "D"));
			const ability = b.spells.find(s => s.ability && s.from.kind === "feat" && marks.has(s.from.uid ?? ""))?.ability ?? null;
			if (ability) b.raise(ability, 1, 20, o.src);
			b.defer(39, () => {
				const top = Math.max(Math.min(5, Math.ceil(b.level / 2)), ...b.casters.map(c => c.maxSpellLevel));
				if (b.casters.length) for (const x of b.expanded) if (x.uid && x.from.kind === "feat" && marks.has(x.from.uid ?? "") && x.slot <= top) b.addSpell({uid: x.uid, how: "always", ability, from: o.src});
			});
		},
		uses: () => [{name: "Dragonmark spell slot", max: num(1, "One extra spell slot"), back: SHORT}],
		finish: (b, o) => b.show(o, {label: "Level of the extra slot", num: num(Math.min(5, Math.ceil(b.level / 2)), `Half of level ${b.level}, rounded up`)}),
	}),
	feat("cold caster|frhof", ["You learn the Ray of Frost cantrip.", "If you already know it, you learn a different Wizard cantrip of your choice."], {replaces: ["additionalSpells"], gain: cantripOr("ray of frost|xphb", "wizard")}),
	feat("light bringer|abh", ["You learn the Light spell and can cast it without Material components.", "If you already know that cantrip, you learn a different Cleric cantrip of your choice."], {replaces: ["additionalSpells"], gain: cantripOr("light|xphb", "cleric")}),
	feat("cult of the dragon initiate|frhof", ["You know Draconic.", "If you already know Draconic when you select this feat, you instead learn one language of your choice from the language tables in the Player's Handbook or Chapter 2 of this book."], {
		replaces: ["languageProficiencies"], gain: (b, o) => b.defer(22, () => (b.languages.has("draconic") ? b.askLanguage(`${o.id}:language`, ["standard", "rare"], 1, o) : b.addLanguage("Draconic", o.src))),
	}),
	feat("echoing soul|rhw", ["You have proficiency in two skills of your choice.", "choose one skill you have proficiency in.", "You gain Expertise in that skill.", "Whenever you finish a Long Rest, you can change your choice for this benefit."], {
		replaces: ["expertise"], gain: (b, o) => b.defer(30, () => { for (const s of b.pick({id: `${o.id}:expertise`, kind: "expertise", title: "Echoing Soul: Expertise", ask: "Choose a skill you are proficient in. You can change it after each Long Rest.", count: 1, options: b.skillOptions(Object.keys(SKILLS), "expert"), owner: o, swap: {count: 1, when: "rest", quote: "Whenever you finish a Long Rest, you can change your choice for this benefit."}})) b.expertSkill(s, o.src); }),
	}),
	feat("child of the sea|wow", ["You can hold your breath for a number of minutes equal to 2 plus your Constitution modifier (minimum of 1 minute)."], {finish: (b, o) => b.show(o, {label: "Minutes without breath", num: num(Math.max(1, 2 + b.mod("con")), "2 plus Constitution modifier")})}),
	feat("fingers of frost|wow", ["roll a number of d4s equal to your Proficiency Bonus and add them together."], {finish: (b, o) => b.show(o, {label: "Extra damage", num: b.pbNum(), unit: "d4"})}),
	feat("vampire hunter|abh", ["Roll a number of d6s equal to your Proficiency Bonus, and add them together.", "You have Advantage on checks to escape from nonmagical restraints or the Grappled condition."], {gain: (b, o) => b.note("checks", "Advantage to escape nonmagical restraints or the Grappled condition", o.src), finish: (b, o) => b.show(o, {label: "Roll", num: b.pbNum(), unit: "d6"})}),
	feat("stagger and sway|wow", ["reduce the damage you take by your Dexterity modifier (minimum of 1)."], {finish: (b, o) => b.show(o, {label: "Damage reduced by", num: least1(b, "dex")})}),
	feat("touch of death|rhw", ["You have Disadvantage on Death Saving Throws."], {gain: (b, o) => b.note("death", "Disadvantage on Death Saving Throws", o.src)}),
	feat("aberrant anatomy|rhw", ["You have proficiency in the Perception skill, if you lack it.", "You also gain Expertise in that skill."], {replaces: ["skillProficiencies", "expertise"], gain: (b, o) => { b.trainSkill("perception", o.src); b.expertSkill("perception", o.src); }}),
];

// ------------------------------------------------------------------ fighting styles and other options

const styled = (b: Build) => hooks(b);
export const OPTIONS: Rule[] = [
	option("archery|phb", ["You gain a +2 bonus to attack rolls you make with ranged weapons."], {gain: (b, o) => { styled(b).hit.push(i => (isRanged(i) ? {label: "Archery", value: 2, src: o.src} : null)); }}),
	option("defense|phb", ["While you are wearing armor, you gain a +1 bonus to AC."], {gain: (b, o) => { b.acBonus.push({value: 1, src: o.src, when: s => !!s.armor}); }}),
	option("dueling|phb", ["When you are wielding a melee weapon in one hand and no other weapons, you gain a +2 bonus to damage rolls with that weapon."], {gain: (b, o) => { styled(b).damage.push((i, how) => (isMelee(i) && how === "one" ? {label: "Dueling", value: 2, src: o.src, when: "with no other weapon in hand"} : null)); }}),
	option("great weapon fighting|phb", ["you can reroll the die and must use the new roll, even if the new roll is a 1 or a 2.", "The weapon must have the two-handed or versatile property for you to gain this benefit."], {gain: (b, o) => { styled(b).notes.push(i => (isMelee(i) && (prop(i, "2H") || prop(i, "V")) ? {on: "damage", text: "Held in two hands, you may reroll each 1 or 2 on a damage die once", from: o.src} : null)); }}),
	option("two-weapon fighting|phb", ["you can add your ability modifier to the damage of the second attack."], {gain: b => { styled(b).offhandMod.push(() => true); }}),
	option("thrown weapon fighting|tce", ["when you hit with a ranged attack using a thrown weapon, you gain a +2 bonus to the damage roll."], {gain: (b, o) => { styled(b).damage.push((i, how) => (how === "thrown" && prop(i, "T") ? {label: "Thrown Weapon Fighting", value: 2, src: o.src} : null)); }}),
	option("unarmed fighting|tce", ["Your unarmed strikes can deal bludgeoning damage equal to 1d6 + your Strength modifier on a hit.", "If you aren't wielding any weapons or a shield when you make the attack roll, the d6 becomes a d8."], {gain: (b, o) => { styled(b).unarmed.push({dice: "1d6", src: o.src}, {dice: "1d8", src: o.src, when: "with no weapon or shield in hand"}); }}),
	option("interception|tce", ["reduce the damage the target takes by 1d10 + your proficiency bonus (to a minimum of 0 damage)."], {finish: (b, o) => b.show(o, plus("Damage reduced by 1d10", pbPart(b)))}),
	option("superior technique|tce", [DIE, "You learn one maneuver of your choice from among those available to the Battle Master archetype.", "You regain your expended superiority dice when you finish a short or long rest."], extraDie),
	...([["blessed warrior|tce", "cleric", "cha"], ["druidic warrior|tce", "druid", "wis"]] as const).map(([uid, list]) => option(uid, [`You learn two cantrips of your choice from the ${list} spell list.`, `Whenever you gain a level in this class, you can replace one of these cantrips with another cantrip from the ${list} spell list.`], {
		swaps: {spells: {count: 1, when: "level", quote: `Whenever you gain a level in this class, you can replace one of these cantrips with another cantrip from the ${list} spell list.`}},
	})),

	// Pacts and invocations
	option("pact of the tome|phb", ["When you gain this feature, choose three cantrips from any class's spell list.", "The cantrips do not need to be from the same spell list."], {replaces: ["additionalSpells"], gain: (b, o) => b.askSpells(`${o.id}:cantrips`, [{levels: [0]}], 3, true, o, uid => b.addSpell({uid, how: "cantrip", ability: "cha", from: o.src}))}),
	option("pact of the tome|xphb", ["choose three cantrips, and choose two level 1 spells that have the Ritual tag.", "The spells can be from any class's spell list, and they must be spells you don't already have prepared."], {
		replaces: ["additionalSpells"],
		gain: (b, o) => {
			const quote = "When the book appears, choose three cantrips, and choose two level 1 spells that have the Ritual tag.";
			b.askSpells(`${o.id}:cantrips`, [{levels: [0]}], 3, true, o, uid => b.addSpell({uid, how: "cantrip", ability: "cha", from: o.src}), {swap: {count: 99, when: "rest", quote}});
			b.askSpells(`${o.id}:rituals`, [{levels: [1], ritual: true}], 2, false, o, uid => b.addSpell({uid, how: "always", ability: "cha", from: o.src}), {swap: {count: 99, when: "rest", quote}});
		},
	}),
	option("book of ancient secrets|phb", ["Choose two 1st-level spells that have the ritual tag from any class's spell list.", "The spells needn't be from the same spell list.", "With your Book of Shadows in hand, you can cast the chosen spells as rituals."], {
		replaces: ["additionalSpells"], gain: (b, o) => b.askSpells(`${o.id}:rituals`, [{levels: [1], ritual: true}], 2, false, o, uid => b.addSpell({uid, how: "ritual", ability: "cha", from: o.src})),
	}),
	option("pact of the blade|phb", ["You can choose the form that this melee weapon takes each time you create it (see chapter 5 for weapon options).", "You are proficient with it while you wield it."], {gain: (b, o) => { hooks(b).notes.push(i => (isMelee(i) && !b.knowsWeapon(i) ? {on: "attack", text: "You are proficient with it as your pact weapon", from: o.src} : null)); }}),
	option("pact of the blade|xphb", ["you can use your Charisma modifier for the attack and damage rolls instead of using Strength or Dexterity", "you have proficiency with the weapon"], {gain: (b, o) => { hooks(b).ability.push(i => (i === "unarmed" ? null : {use: "cha", src: o.src, when: "as your pact weapon"})); hooks(b).notes.push(i => (isMelee(i) && !b.knowsWeapon(i) ? {on: "attack", text: "You are proficient with it as your pact weapon", from: o.src} : null)); }}),
	option("improved pact weapon|xge", ["the weapon gains a +1 bonus to its attack and damage rolls, unless it is a magic weapon that already has a bonus to those rolls."], {gain: (b, o) => { hooks(b).notes.push(() => ({on: "attack", text: "+1 to hit and damage as your pact weapon, unless it has a magic bonus already", from: o.src})); }}),
	...(["phb", "xphb"] as const).map(s => option(`thirsting blade|${s}`, [s === "phb" ? "You can attack with your pact weapon twice, instead of once, whenever you take the Attack action on your turn." : "you can attack twice with the weapon instead of once when you take the Attack action on your turn."], {gain: (b, o) => { hooks(b).notes.push(() => ({on: "attack", text: `${b.options.has("devouring blade|xphb") ? "Three" : "Two"} attacks per Attack action as your pact weapon`, from: o.src})); }})),
	option("devouring blade|xphb", ["The Extra Attack of your Thirsting Blade invocation confers two extra attacks rather than one."], {by: "Thirsting Blade counts it"}),
	option("lifedrinker|phb", ["the creature takes extra necrotic damage equal to your Charisma modifier (minimum of 1)."], {finish: (b, o) => b.show(o, plus("Extra necrotic damage", least1(b, "cha").parts[0]))}),
	option("agonizing blast|phb", ["add your Charisma modifier to the damage it deals on a hit."], {finish: (b, o) => b.show(o, plus("Added to each beam's damage", b.modPart("cha")))}),
	option("agonizing blast|xphb", ["Choose one of your known Warlock cantrips that deals damage.", "You can add your Charisma modifier to that spell's damage rolls.", "Each time you do so, choose a different eligible cantrip."], {finish: (b, o) => b.show(o, plus("Added to the damage", b.modPart("cha")))}),
	option("repelling blast|xphb", ["Choose one of your known Warlock cantrips that requires an attack roll.", "Each time you do so, choose a different eligible cantrip."], {by: "Each eligible cantrip is offered as its own invocation"}),
	option("eldritch spear|xphb", ["Choose one of your known Warlock cantrips that deals damage and has a range of 10+ feet.", "its range increases by a number of feet equal to 30 times your Warlock level.", "Each time you do so, choose a different eligible cantrip."], {finish: (b, o) => b.show(o, {label: "Extra range, in feet", num: num(30 * level(b, o), "30 × Warlock level")})}),
	option("lessons of the first ones|xphb", ["allowing you to gain one Origin feat of your choice.", "Each time you do so, choose a different Origin feat."], {gain: (b, o) => askFeat(b, {...o, id: `${o.id}:feat`}, {title: "Lessons of the First Ones: feat", ask: "Choose an Origin feat.", wanted: f => f.category === "O"})}),
	option("gift of the protectors|xphb", ["which can contain a number of names equal to your Charisma modifier (minimum of one name)."], {finish: (b, o) => b.show(o, {label: "Names", num: least1(b, "cha")})}),
	...(["gift of the protectors|tce", "far scribe|tce"] as const).map(u => option(u, ["which can contain a number of names equal to your proficiency bonus."], {finish: (b, o) => b.show(o, {label: "Names", num: b.pbNum()})})),
	option("tomb of levistus|xge", ["You gain 10 temporary hit points per warlock level, which take as much of the triggering damage as possible."], {uses: (_b, o) => [{max: num(1, "Uses", o.src), back: SHORT}], finish: (b, o) => b.show(o, {label: "Temporary Hit Points", num: num(10 * level(b, o), "10 × Warlock level")})}),
	option("cloak of flies|xge", ["takes poison damage equal to your Charisma modifier (minimum of 0 damage)."], {finish: (b, o) => b.show(o, {label: "Poison damage", num: num(Math.max(0, b.mod("cha")), "Charisma modifier")})}),
	option("maddening hex|xge", ["The psychic damage equals your Charisma modifier (minimum of 1 damage)."], {finish: (b, o) => b.show(o, {label: "Psychic damage", num: least1(b, "cha")})}),
	option("curse of corruption|wow", ["take Necrotic damage equal to your Charisma modifier."], {finish: (b, o) => b.show(o, {label: "Necrotic damage", num: sum([b.modPart("cha")])})}),
	...(["phb", "xphb"] as const).flatMap(s => ["careful spell", "empowered spell"].map(n => option(`${n}|${s}`, [n === "careful spell" ? "choose a number of those creatures up to your Charisma modifier (minimum of one creature)." : "reroll a number of the damage dice up to your Charisma modifier (minimum of one)"], {finish: (b, o) => b.show(o, {label: n === "careful spell" ? "Creatures" : "Dice", num: least1(b, "cha")})}))),

	// Runes
	option("cloud rune|tce", ["you have advantage on Dexterity (Sleight of Hand) checks and Charisma (Deception) checks."], {gain: (b, o) => adv(b, o, ["skill:sleight of hand", "skill:deception"], "Advantage while you carry the rune")}),
	option("fire rune|tce", ["your proficiency bonus is doubled for any ability check you make that uses your proficiency with a tool."], {gain: (b, o) => b.note("checks", "Your Proficiency Bonus counts double with tools while you carry the rune", o.src)}),
	option("frost rune|tce", ["you have advantage on Wisdom (Animal Handling) checks and Charisma (Intimidation) checks."], {gain: (b, o) => adv(b, o, ["skill:animal handling", "skill:intimidation"], "Advantage while you carry the rune")}),
	option("hill rune|tce", ["you have advantage on saving throws against being poisoned, and you have resistance against poison damage."], {gain: (b, o) => { b.note("saves", "Advantage against being poisoned while you carry the rune", o.src); b.addResist("Poison", o.src, "while you carry the rune"); }}),
	option("stone rune|tce", ["you have advantage on Wisdom (Insight) checks, and you have darkvision out to a range of 120 feet."], {gain: (b, o) => adv(b, o, ["skill:insight"], "Advantage while you carry the rune")}),
	option("storm rune|tce", ["you have advantage on Intelligence (Arcana) checks, and you can't be surprised as long as you aren't incapacitated."], {gain: (b, o) => adv(b, o, ["skill:arcana"], "Advantage while you carry the rune")}),
	{kind: "optionalfeature", uid: "replicate magic item|tce", quotes: ["You can learn this infusion multiple times; each time you do so, choose a magic item that you can make with it, picking from the Replicable Items tables below.", "A table's title tells you the level you must be in the class to choose an item from the table."], by: "Each item is offered as its own infusion"},
	...(["banishing arrow", "beguiling arrow", "bursting arrow", "enfeebling arrow", "grasping arrow", "piercing arrow", "seeking arrow", "shadow arrow"] as const).map(n => option(`${n}|xge`, [n === "banishing arrow" ? "After you reach 18th level in this class, a target also takes 2d6 force damage when the arrow hits it." : "when you reach 18th level in this class."], {
		finish: (b, o) => { const late = level(b, o) >= 18, base = /piercing|seeking/.test(n) ? 1 : n === "banishing arrow" ? 0 : 2; const dice = late ? (base === 1 ? 2 : base === 0 ? 2 : 4) : base; if (dice) b.show(o, {label: "Extra damage", num: num(dice, late ? "Fighter level 18" : "Below level 18"), unit: "d6"}); },
	})),
];
export {ABILITIES, die};
