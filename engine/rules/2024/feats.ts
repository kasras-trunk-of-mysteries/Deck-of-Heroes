// 2024 feats whose effects exist only as prose. Everything else about feats comes from the data's own fields.
import {ABILITIES, ABILITY_NAME, cap, num, sum, type Ability, type Option} from "../../model.ts";
import {weaponName} from "../kit.ts";
import {SKILLS, type Build, type Owner, type Rule} from "../../derive/build.ts";
import {hooksOf} from "../../derive/derive.ts";
import {parseSpellFilter} from "../../derive/spellfilter.ts";
import type {Ent} from "../../loader/copy.ts";

const has = (i: Ent, prop: string): boolean => (i.property || []).some((p: any) => String(p.uid ?? p).split("|")[0] === prop);
const type = (i: Ent): string => String(i.type).split("|")[0];
const pb = (b: Build, label: string, extra: {label: string; value: number}[] = []) => ({label, num: sum([...extra, {label: "Proficiency Bonus", value: b.pb}])});

const feat = (uid: string, quotes: string[], r: Omit<Rule, "kind" | "uid" | "quotes">): Rule => ({kind: "feat", uid: `${uid}|xphb`, quotes, ...r});

/** Keen Mind and Observant: proficiency in one listed skill, or Expertise if the hero already has it. */
const trainOrMaster = (b: Build, o: Owner): void => {
	const from: string[] = o.ent.skillProficiencies[0].choose.from;
	b.defer(24, () => {
		const options: Option[] = from.map(s => {
			const have = b.skills.get(s);
			return {
				id: s, label: cap(s), kind: "skill", uid: `${s}|xphb`, note: have ? "You already have it, so you gain Expertise" : `${ABILITY_NAME[SKILLS[s]]}: you gain proficiency`,
				blocked: have?.expert ? "You already have Expertise in it" : undefined,
			};
		});
		for (const s of b.pick({id: `${o.id}:skill`, kind: "skill", title: `${o.src.label}: skill`, ask: "Choose one skill. You gain proficiency in it, or Expertise if you already have proficiency.", count: 1, options, owner: o})) {
			if (b.skills.has(s)) b.expertSkill(s, o.src);
			else b.trainSkill(s, o.src);
		}
	});
};

export const FEATS_2024: Rule[] = [
	feat("actor", ["While you're disguised as a real or fictional person, you have Advantage on Charisma (Deception or Performance) checks to convince others that you are that person."], {
		gain: (b, o) => { for (const s of ["deception", "performance"]) b.note(`skill:${s}`, "Advantage while disguised as someone else, to convince others you are that person", o.src); },
	}),
	feat("alert", ["When you roll Initiative, you can add your Proficiency Bonus to the roll."], {
		finish: (b, o) => { b.initiative.push({label: "Alert", value: b.pb, src: o.src}); b.flag("proficient initiative", o.src); },
	}),
	feat("archery", ["You gain a +2 bonus to attack rolls you make with Ranged weapons."], {
		gain: (b, o) => { hooksOf.get(b)!.hit.push(i => (type(i) === "R" ? {label: "Archery", value: 2, src: o.src} : null)); },
	}),
	feat("athlete", ["You gain a Climb Speed equal to your Speed."], {
		gain: (b, o) => { b.speedAs.set("Climb", {times: 1, from: o.src}); },
	}),
	feat("boon of energy resistance", [], {swaps: {resist: {count: 2, when: "rest", quote: "Whenever you finish a Long Rest, you can change your choices."}}}),
	feat("boon of fortitude", ["Your Hit Point maximum increases by 40."], {
		finish: (b, o) => { b.hp.push({label: "Boon of Fortitude", value: 40, src: o.src}); },
	}),
	feat("boon of irresistible offense", ["When you roll a 20 on the d20 for an attack roll, you can deal extra damage to the target equal to the ability score increased by this feat."], {
		finish: (b, o) => { if (o.ability) b.show(o, {label: "Extra damage on a 20", num: num(b.score(o.ability), `${ABILITY_NAME[o.ability]} score`)}); },
	}),
	feat("boon of recovery", ["You have a pool of ten d10s.", "You regain all the expended dice when you finish a Long Rest.", "Once you use this benefit, you can't use it again until you finish a Long Rest."], {
		uses: (_b, o) => [{name: "Last Stand", max: num(1, "Uses", o.src), back: "Long Rest"}, {name: "Recover Vitality", max: num(10, "Dice in the pool", o.src), back: "Long Rest", die: "d10"}],
	}),
	feat("boon of speed", ["Your Speed increases by 30 feet."], {
		gain: (b, o) => { b.speed.push({label: "Boon of Speed", value: 30, src: o.src}); },
	}),
	feat("boon of the night spirit", ["While within Dim Light or Darkness, you have Resistance to all damage except Psychic and Radiant."], {
		gain: (b, o) => { b.addResist("All damage except Psychic and Radiant", o.src, "in Dim Light or Darkness"); },
	}),
	feat("chef", ["You can prepare enough of this food for a number of creatures equal to 4 plus your Proficiency Bonus.", "you can cook a number of treats equal to your Proficiency Bonus if you have ingredients and Cook's Utensils on hand."], {
		finish: (b, o) => {
			b.show(o, pb(b, "Creatures fed", [{label: "Base", value: 4}]));
			b.show(o, pb(b, "Treats"));
		},
	}),
	feat("crafter", ["Whenever you buy a nonmagical item, you receive a 20 percent discount on it."], {
		gain: (b, o) => { b.priceCut = {percent: 20, src: o.src}; },
	}),
	feat("crossbow expert", ["When you make the extra attack of the Light property, you can add your ability modifier to the damage of the extra attack if that attack is with a crossbow that has the Light property and you aren't already adding that modifier to the damage.", "Being within 5 feet of an enemy doesn't impose Disadvantage on your attack rolls with crossbows."], {
		gain: (b, o) => {
			const crossbow = (i: Ent) => ["hand crossbow", "heavy crossbow", "light crossbow"].includes(weaponName(i));
			const h = hooksOf.get(b)!;
			h.offhandMod.push(i => crossbow(i) && has(i, "L"));
			h.notes.push(i => (crossbow(i) ? {on: "attack", text: "Ignores Loading, and no Disadvantage next to an enemy", from: o.src} : null));
		},
	}),
	feat("defense", ["While you're wearing Light, Medium, or Heavy armor, you gain a +1 bonus to Armor Class."], {
		gain: (b, o) => { b.acBonus.push({value: 1, src: o.src, when: s => !!s.armor}); },
	}),
	feat("defensive duelist", ["If you're holding a Finesse weapon and another creature hits you with a melee attack, you can take a Reaction to add your Proficiency Bonus to your Armor Class, potentially causing the attack to miss you."], {
		finish: (b, o) => { b.show(o, {...pb(b, "Parry bonus to AC"), plus: true}); },
	}),
	feat("dueling", ["When you're holding a Melee weapon in one hand and no other weapons, you gain a +2 bonus to damage rolls with that weapon."], {
		gain: (b, o) => { hooksOf.get(b)!.damage.push((i, how) => (type(i) === "M" && how === "one" ? {label: "Dueling", value: 2, src: o.src, when: "with no other weapon in hand"} : null)); },
	}),
	feat("durable", ["You have Advantage on Death Saving Throws."], {
		gain: (b, o) => { b.note("death", "Advantage on Death Saving Throws", o.src); },
	}),
	feat("elemental adept", ["Choose one of the following damage types: Acid, Cold, Fire, Lightning, or Thunder.", "You can take this feat more than once, but you must choose a different damage type each time for Energy Mastery."], {
		gain: (b, o) => {
			const options = ["Acid", "Cold", "Fire", "Lightning", "Thunder"].map(t => ({id: t.toLowerCase(), label: t, blocked: b.flags.has(`elemental adept ${t}`) ? "You chose this type the last time you took the feat" : undefined}));
			for (const t of b.pick({id: `${o.id}:element`, kind: "damage", title: "Elemental Adept: damage type", ask: "Choose the damage type your spells master.", count: 1, options, owner: o})) b.flag(`elemental adept ${cap(t)}`, o.src);
		},
	}),
	feat("great weapon fighting", ["When you roll damage for an attack you make with a Melee weapon that you are holding with two hands, you can treat any 1 or 2 on a damage die as a 3.", "The weapon must have the Two-Handed or Versatile property to gain this benefit."], {
		gain: (b, o) => { hooksOf.get(b)!.notes.push(i => (type(i) === "M" && (has(i, "2H") || has(i, "V")) ? {on: "damage", text: "Held in two hands, any 1 or 2 on a damage die counts as a 3", from: o.src} : null)); },
	}),
	feat("great weapon master", ["When you hit a creature with a weapon that has the Heavy property as part of the Attack action on your turn, you can cause the weapon to deal extra damage to the target.", "The extra damage equals your Proficiency Bonus."], {
		gain: (b, o) => { hooksOf.get(b)!.damage.push(i => (has(i, "H") ? {label: "Great Weapon Master", value: b.pb, src: o.src, when: "with the Attack action on your turn"} : null)); },
	}),
	feat("heavy armor master", ["When you're hit by an attack while you're wearing Heavy armor, any Bludgeoning, Piercing, and Slashing damage dealt to you by that attack is reduced by an amount equal to your Proficiency Bonus."], {
		finish: (b, o) => { b.show(o, pb(b, "Damage reduced by")); },
	}),
	feat("inspiring leader", ["The chosen creatures each gain Temporary Hit Points equal to your character level plus the modifier of the ability you increased with this feat."], {
		finish: (b, o) => { if (o.ability) b.show(o, {label: "Temporary Hit Points", num: sum([{label: "Character level", value: b.level}, b.modPart(o.ability)])}); },
	}),
	feat("interception", ["you can take a Reaction to reduce the damage dealt to the target by 1d10 plus your Proficiency Bonus."], {
		finish: (b, o) => { b.show(o, {...pb(b, "Damage reduced by 1d10"), plus: true}); },
	}),
	feat("keen mind", ["Choose one of the following skills: Arcana, History, Investigation, Nature, or Religion.", "If you lack proficiency in the chosen skill, you gain proficiency in it, and if you already have proficiency in it, you gain Expertise in it."], {replaces: ["skillProficiencies"], gain: trainOrMaster}),
	feat("lucky", ["You have a number of Luck Points equal to your Proficiency Bonus and can spend the points on the benefits below.", "You regain your expended Luck Points when you finish a Long Rest."], {
		uses: b => [{name: "Luck Points", max: b.pbNum(), back: "Long Rest"}],
	}),
	feat("magic initiate", ["You can take this feat more than once, but you must choose a different spell list each time."], {
		by: "Each spell list is offered as its own feat, which can be taken once",
		swaps: {spells: {count: 1, when: "level", quote: "Whenever you gain a new level, you can replace one of the spells you chose for this feat with a different spell of the same level from the chosen spell list."}},
	}),
	feat("medium armor master", ["While you're wearing Medium armor, you can add 3, rather than 2 to your AC if you have a Dexterity score of 16 or higher."], {
		gain: (b, o) => { b.mediumDexCap = {value: 3, src: o.src}; },
	}),
	feat("musician", ["The number of allies you can affect in this way equals your Proficiency Bonus."], {
		finish: (b, o) => { b.show(o, pb(b, "Allies inspired")); },
	}),
	feat("observant", ["Choose one of the following skills: Insight, Investigation, or Perception.", "If you lack proficiency with the chosen skill, you gain proficiency in it, and if you already have proficiency in it, you gain Expertise in it."], {replaces: ["skillProficiencies"], gain: trainOrMaster}),
	feat("poisoner", ["you can create a number of poison doses equal to your Proficiency Bonus."], {
		finish: (b, o) => { b.show(o, pb(b, "Doses")); },
	}),
	feat("polearm master", ["you can use a Bonus Action to make a melee attack with the opposite end of the weapon.", "The weapon deals Bludgeoning damage, and the weapon's damage die for this attack is a d4."], {
		gain: (b, o) => {
			hooksOf.get(b)!.notes.push(i => (["quarterstaff", "spear"].includes(weaponName(i)) || (has(i, "H") && has(i, "R"))
				? {on: "damage", text: "Bonus Action after attacking: hit with the other end for a d4 of Bludgeoning damage", from: o.src} : null));
		},
	}),
	feat("resilient", ["Choose one ability in which you lack saving throw proficiency. Increase the chosen ability score by 1, to a maximum of 20.", "You gain saving throw proficiency with the chosen ability."], {
		replaces: ["ability", "savingThrowProficiencies"],
		gain: (b, o) => {
			const options = ABILITIES.map(a => ({id: a, label: ABILITY_NAME[a], note: String(b.score(a) || "–"), blocked: b.saves.has(a) ? "You already have this saving throw" : undefined}));
			for (const a of b.pick({id: `${o.id}:ability`, kind: "save", title: "Resilient: ability", ask: "Choose an ability. Its score rises by 1, to at most 20, and you gain its saving throw.", count: 1, options, owner: o}) as Ability[]) {
				b.raise(a, 1, 20, o.src);
				b.saves.set(a, o.src);
				o.ability = a;
			}
		},
	}),
	feat("ritual caster", ["Choose a number of level 1 spells equal to your Proficiency Bonus that have the Ritual tag.", "You always have those spells prepared, and you can cast them with any spell slots you have.", "Whenever your Proficiency Bonus increases thereafter, you can add an additional level 1 spell with the Ritual tag to the spells always prepared with this feature.", "The spells' spellcasting ability is the ability increased by this feat."], {
		replaces: ["additionalSpells"],
		gain: (b, o) => {
			b.askSpells(`${o.id}:spell`, [parseSpellFilter("level=1|components & miscellaneous=ritual")], b.pb, false, o, uid => b.addSpell({uid, how: "always", ability: o.ability ?? null, from: o.src}),
				{ask: `Choose ${b.pb} level 1 spells that can be cast as rituals.`});
		},
	}),
	feat("skulker", ["You exploit the distractions of battle, gaining Advantage on any Dexterity (Stealth) check you make as part of the Hide action during combat."], {
		gain: (b, o) => { b.note("skill:stealth", "Advantage when you Hide during combat", o.src); },
	}),
	feat("speedy", ["Your Speed increases by 10 feet."], {
		gain: (b, o) => { b.speed.push({label: "Speedy", value: 10, src: o.src}); },
	}),
	feat("tavern brawler", ["When you hit with your Unarmed Strike and deal damage, you can deal Bludgeoning damage equal to 1d4 plus your Strength modifier instead of the normal damage of an Unarmed Strike."], {
		gain: (b, o) => { hooksOf.get(b)!.unarmed.push({dice: "1d4", src: o.src}); },
	}),
	feat("thrown weapon fighting", ["When you hit with a ranged attack roll using a weapon that has the Thrown property, you gain a +2 bonus to the damage roll."], {
		gain: (b, o) => { hooksOf.get(b)!.damage.push((i, how) => (how === "thrown" && has(i, "T") ? {label: "Thrown Weapon Fighting", value: 2, src: o.src} : null)); },
	}),
	feat("tough", ["Your Hit Point maximum increases by an amount equal to twice your character level when you gain this feat.", "Whenever you gain a character level thereafter, your Hit Point maximum increases by an additional 2 Hit Points."], {
		finish: (b, o) => { b.hp.push({label: `Tough: 2 × level ${b.level}`, value: 2 * b.level, src: o.src}); },
	}),
	feat("two-weapon fighting", ["When you make an extra attack as a result of using a weapon that has the Light property, you can add your ability modifier to the damage of that attack if you aren't already adding it to the damage."], {
		gain: b => { hooksOf.get(b)!.offhandMod.push(() => true); },
	}),
	feat("unarmed fighting", ["When you hit with your Unarmed Strike and deal damage, you can deal Bludgeoning damage equal to 1d6 plus your Strength modifier instead of the normal damage of an Unarmed Strike.", "If you aren't holding any weapons or a Shield when you make the attack roll, the d6 becomes a d8."], {
		gain: (b, o) => { hooksOf.get(b)!.unarmed.push({dice: "1d6", src: o.src}, {dice: "1d8", src: o.src, when: "with no weapon or Shield in hand"}); },
	}),
	feat("war caster", ["You have Advantage on Constitution saving throws that you make to maintain Concentration."], {
		gain: (b, o) => { b.note("save:con", "Advantage to keep Concentration", o.src); },
	}),
	feat("weapon master", ["Your training with weapons allows you to use the mastery property of one kind of Simple or Martial weapon of your choice, provided you have proficiency with it.", "Whenever you finish a Long Rest, you can change the kind of weapon to another eligible kind."], {
		gain: (b, o) => { b.askMastery(`${o.id}:mastery`, 1, o, {count: 1, when: "rest", quote: "Whenever you finish a Long Rest, you can change the kind of weapon to another eligible kind."}); },
	}),
];
