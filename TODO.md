# TODO

All rules for the hero itself in both editions, search, "Decide later", DM override, creatures, gifts, pictures, backups, game words, levels 1 to 20, comparing, "My turn", play mode, the PDF, scores handed out by the DM, custom gear, campaign worlds, "Make your own", factions and renown, Bastions, optional table rules, lycanthropes and vampires, DM allowance on everything, the deck of potions, scrolls and supplies, and the Omniscient Grimoire are done (2026-12-25). The program is one exe with the rules inside.

## Next, asked for on 2026-12-26 and stopped there to save the player's limit
Magic items on the sheet and gear and proficiencies handed out by the DM are done and tested, but not yet built into the exe.
- [ ] The rule check: `IN_PLAY` notes and accepted sentences (`readKey`) must count per entry and sentence, not for the same words everywhere: that is how the monk's blindsight hid. Items need a place in the ledger (`RULE_KINDS`), and one field must not settle a sentence that promises two things (2024 Abjurer)
- [ ] Two missing features: Ascendant Dragon monk 17 "You gain blindsight out to 10 feet." (`ascendant aspect`), 2024 Abjurer 14 Spell Resistance (model: the 2014 one in `rules/subclasses.ts`)
- [ ] Nine choices never asked: astral elf (AAG), eladrin, sea elf and shadar-kai (MPMM) proficiencies after a rest, kalashtar (EFA) skill, Planar Wanderer (SatO) resistance, 2024 Wild Heart barbarian 6, Path of the Beast barbarian 6, Mystic Nomad 1. Githyanki already works and is the model
- [ ] Tap an attack to throw exactly its dice, `Attack.extras` as things to switch on
- [ ] Read all hand-written rules again beside their sources, also the sentences with "if", "when" and "while"
- [ ] Then all click-throughs, the exe tests, version 1.7.0 and the player's folder

## Next, put off on 2026-12-25 to deliver a usable version. The steps are in [PLAN.md](PLAN.md)
- [ ] Life story, Heroic Chronicle, name lists, trinket tables (step 6)
- [ ] Crafting calculator, downtime, Warcraft professions, headquarters and staff, Strixhaven exams (steps 5 and 7)
- [ ] Demonic boons, marks of prestige, Mystic disciplines for others, vehicles and their upgrades (step 8)
- [ ] Grimoire: draw from a deck and roll on a table (rest of step 9)
- [ ] A status with a reason for every chapter of the data (step 1). Every file and list has one since the Grimoire, checked by `tests/grimoire.test.ts`. The adventures' passages for players can be searched and read, but nobody has gone through them for rules yet
- [ ] The smaller things listed in PLAN.md under "Found while reading the books"
- [ ] A second review of every rule written on 2026-12-25 against its source (step 10)

## Not tested yet
- [ ] A person who doesn't know D&D builds a hero without help
- [ ] The "Choose another folder" dialog by hand, the real print dialog, the PDF on a phone, a second PC

## Ideas
- [ ] Tap an attack or a die in a text to take exactly these dice in the hand
- [ ] Svelte prints deprecation warnings for `class:` and `{@const}`. Harmless, but worth a tidy-up

## When a new 5etools release should be used
1. Replace `rules-dev/data`, run `node tools/parity.mjs` and `node tools/parity-text.mjs`, and put the two new fingerprints (rules, adventures) into `tools/rulesdata.ts`.
2. `npm run audit` then lists every entry whose text changed or is new. Read them, write rules where needed, `node tools/audit.ts --accept`.
