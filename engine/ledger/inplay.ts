// Sentences that sound permanent but only matter while playing. Each was read and given a reason.
// The rule text is still shown in full on the character's cards, with the hero's own numbers filled in.
const ATTACK = "Decided attack by attack";
const HEAL = "Healing or damage rolled in play. The number it adds is filled into the card's text";
const TARGET = "Picking a target in play";
const TEMPORARY = "Lasts for a short time in play";

export const IN_PLAY: [quote: string, why: string][] = [
	// Fighter
	["you can replace that property with the Push, Sap, or Slow property for that attack.", ATTACK],
	["you have Advantage on your next attack roll against that creature before the end of your next turn.", ATTACK],
	["you know whether that creature has any Immunities, Resistances, or Vulnerabilities", "Something learned in play"],
	["you or the other creature (your choice) gains a bonus to AC equal to the number rolled.", TEMPORARY],
	["you can replace one of your attacks to direct one of your companions to strike.", ATTACK],
	["choose a willing creature who can see or hear you", TARGET],
	["drop one object of your choice that it's holding", TARGET],
	["You have Advantage on your next attack roll against that target this turn.", ATTACK],
	["reduce the damage by the number you roll on your Superiority Die plus your Strength or Dexterity modifier (your choice).", HEAL],
	["Choose an ally of yours within 30 feet of yourself who can see or hear you.", TARGET],
	["That creature gains Temporary Hit Points equal to the Superiority Die roll plus half your Fighter level (round down).", HEAL],
	["Choose another creature within 5 feet of the original target and within your reach.", TARGET],
	["it takes damage equal to the number you roll on your Superiority Die.", HEAL],
	["You learn a ritual that creates a magical bond between yourself and one weapon.", "A ritual done in play. The bond changes no number"],
	["you can replace one of the attacks with a casting of one of your Wizard cantrips", ATTACK],
	["You learn how to make your weapon strikes undercut a creature's ability to withstand your spells.", "Introduces the feature. The effect is the next sentence"],
	["you can replace two of the attacks with a casting of one of your level 1 or level 2 Wizard spells", ATTACK],
	["choose one target you can see within 30 feet of yourself; the target must be a loose object", TARGET],
	["you gain a Fly Speed equal to twice your Speed until the end of the current turn.", TEMPORARY],

	// Species
	["The creature regains a number of Hit Points equal to the total rolled.", HEAL],
	["(choose the option each time you transform)", "Chosen in play, each time"],
	["Until the transformation ends, you have a Fly Speed equal to your Speed.", TEMPORARY],
	["each creature within 10 feet of you takes Radiant damage equal to your Proficiency Bonus.", TEMPORARY],
	["(choose the shape each time)", "Chosen in play, each time"],
	["During that time, you have a Fly Speed equal to your Speed.", TEMPORARY],
	["you choose one of those options for the device when you create it.", "Chosen in play, each time"],
	["if you choose the spell's ignite-extinguish effect", "An example"],
	["For that duration, you have Advantage on Strength checks, and your Speed increases by 10 feet.", TEMPORARY],

	// Feats
	["The chosen cantrips count as Paladin spells for you", "Only Paladins can take this feat. It is finished together with the Paladin, and isn't offered before"],
	["Whenever you gain a Paladin level, you can replace one of these cantrips", "Only Paladins can take this feat. It is finished together with the Paladin, and isn't offered before"],
	["The chosen cantrips count as Ranger spells for you", "Only Rangers can take this feat. It is finished together with the Ranger, and isn't offered before"],
	["Whenever you gain a Ranger level, you can replace one of these cantrips", "Only Rangers can take this feat. It is finished together with the Ranger, and isn't offered before"],
	["or take damage equal to 2d12 plus your Constitution modifier.", HEAL],
	["you can regain additional Hit Points equal to your Constitution modifier.", HEAL],
	["regain a number of Hit Points equal to half your Hit Point maximum.", HEAL],
	["regain a number of Hit Points equal to the roll's total.", HEAL],
	["your Speed increases by 10 feet for that action.", TEMPORARY],
	["gain a 1d8 bonus to the attack's damage roll, or push the target", ATTACK],
	["gain a number of Temporary Hit Points equal to your Proficiency Bonus.", HEAL],
	["you can craft one piece of gear from the Fast Crafting table", "Gear made in play that lasts a day"],
	["attack rolls against that creature have Advantage until the start of your next turn.", ATTACK],
	["regain a number of Hit Points equal to the roll.", HEAL],
	["You have Advantage on attack rolls against a creature Grappled by you.", ATTACK],
	["The creature regains a number of Hit Points equal to the roll plus your Proficiency Bonus.", HEAL],
	["choose up to six allies (which can include yourself)", TARGET],
	["you have Advantage on attack rolls against any unmounted creature within 5 feet of your mount", ATTACK],
	["you can play a song on a Musical Instrument with which you have proficiency", "Done in play"],
	["you can roll the weapon's damage dice twice and use either roll against the target.", ATTACK],
	["cause it to have the Prone condition (your choice).", ATTACK],
	["you can increase the spell's range by 60 feet.", "Decided spell by spell"],
	["its range and the distance it can be away from you both increase by 30 feet when you cast it.", "Changes how one cantrip is cast"],
	["Your telepathic utterances are in a language you know", "Describes the telepathy"],
];
