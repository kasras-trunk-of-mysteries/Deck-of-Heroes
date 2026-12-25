# Plan: the rest of 5etools

Status: **approved on 2026-12-25. Steps 1b, 2, 3, 4 and 11 are done and delivered as version 1.3.0; the rest was put off on the same day** and goes on when asked. Written 2026-12-24, after version 1.1.0. All counts come from the pinned 5etools 2.42.0 data.

## Why something was missed
The hero's own rules are complete: classes, species, backgrounds, feats, spells, items, creatures and languages match 5etools' own code with 0 differences.
But the rules ledger only watches the lists the program loads. A list it never loads, such as `bastions.json`, was never reported as missing. The same goes for rules that exist only as text in a book chapter. Step 1 closes that hole before anything is added.

## Rules for all steps
- The rules in AGENTS.md stay: no rule from memory, a quote for every hand-written rule, nothing skipped silently.
- Nothing new shows up unless the table uses it. Every part is one question that can be answered with "Not at our table", or put off with "Decide later".
- Each new choice uses the existing `pick` system, so undo, search, "Decide later" and the DM override work without extra code.
- Saved heroes stay valid. New fields in `Character` are optional, and all choice ids stay as they are.
- What the hero decided goes into `Character`. What happens during play goes into `Play`.
- After every step: all tests, the audit, the click-throughs, the exe tests, then a commit. The exe in the user's folder is replaced only when a step is finished and passes.

## Step 1: A list of everything, so nothing can hide again
- Give each of the 94 kinds of list in the data a status: in the program, in the library (step 9), or left out with a reason. The build fails if a list has none.
- Do the same for book chapters. They have 20,811 headings, and a first search found 1,387 passages that sound like a character gains something. Read them all and mark each one: already covered, belongs to a step below, or not a rule.
- **This is the biggest unknown.** Those passages are counted but not read yet, so this step may add work to the steps below. Report what it finds before going on.
- Correct the README, which says that everything a player can choose is included.

## Step 1b: Campaign worlds (done 2026-12-25)
- The world a hero plays in is asked right after class and level: 27 worlds, from Dragonlance to Wildemount. Its own cards come first in every deck and list.
- Rules that stand only in a setting book's chapters now count: bonus feats at level 1 and 4 (Dragonlance, Planescape, Bigby's giants), supernatural gifts (Theros, Wildemount), Dark Gifts instead of an Origin feat, secrets (Icewind Dale), other background features (Tyranny of Dragons, Out of the Abyss).

## Step 2: Memberships and renown (done 2026-12-25)
238 groups from 16 books, with the patrons, company positions and student life of step 5.
Comes before Bastions, because 21 of the 34 rooms with a requirement ask for a membership or renown.
- Pick the organisations the hero belongs to and keep a renown score for each. The sheet shows which perks are reached and what comes next.
- Sources: 10 Ravnica guilds, 13 Dragonmarked Houses, the factions in Heroes of Faerûn (8 renown tables), 9 magical factions (AU), the Warcraft factions, Ravenloft and Dalelands renown, the general renown rules, and the Adventurers League faction guide.
- Theros piety gets a score too. Its 60 traits can already be given by hand, and will then unlock by themselves.

## Step 3: Bastions (done 2026-12-25)
Left for later: craft orders for magic items use the calculator of step 7 (days and gold are typed until then), and treasure events link to the loot tables of step 9.
The biggest missing part: 70 rooms (6 basic, 64 special) from five books.
- **Building:** at level 5 one card asks whether the table uses Bastions. Then two basic and two special rooms, with two more special rooms at level 9, one at 13 and one at 17, and one swap per level. Rooms the hero doesn't qualify for say why.
- **Growing:** adding and enlarging basic rooms and building walls, with cost and days. Hirelings can be named.
- **Playing:** a "Bastion turn" button in play mode. Give orders to the rooms or maintain the whole Bastion, roll the event, keep track of defenders and of what is being made.
- What a room gives the hero, such as a charm or a discount, appears on the sheet with its source.
- Also: mobile Bastions (Eberron), and the Bastion and event rules for Ravenloft, the Dalelands and Icewind Dale.
- 2024 heroes get this directly, 2014 heroes through the switch that mixes editions.

## Step 4: Optional table rules (done 2026-12-25)
Also lycanthropes and vampires as characters, which stood in the Monster Manual and nowhere in the program.
Switches in the drawer where mixing editions already is, each with its own text. All off by default.
- **Change the sheet:** spell points, Hero Points, Honor and Sanity scores, proficiency dice, variant encumbrance, the three skill variants, skills with different abilities, and the alternatives to epic boons.
- **Change play mode:** the two rest variants, slow natural healing, healing surges, and needing a healer's kit.
- **Shown as text in "My turn" or the word search:** extra combat actions, flanking, injuries, massive damage, plot points and the like.

## Step 5: Group patrons, company positions, student life
- Group patrons from Tasha's (8), Eberron (11), magical patrons (6), giants (6), the Ravenloft Darklords, the Solar Bastion and Minsc and Boo, with their perks.
- Acquisitions Incorporated: 8 company positions with 4 ranks each. They give proficiencies and items, so they go on the sheet. Headquarters and staff are part of this.
- Strixhaven: exams, jobs, extracurriculars and relationships.

## Step 6: Life story and names
- "This Is Your Life" from Xanathar's: 12 class and 13 background tables, life events, and 100 trinkets.
- The Heroic Chronicle from Wildemount. Some of its results give proficiencies or items, so they go on the sheet and not only into the story.
- Name lists for 10 species, on a "Suggest a name" button.
- Roll or pick, one question at a time, and the answers become the hero's story text.

## Step 7: Crafting and downtime
- "What can I make?": items, potions and spell scrolls with tools, days and cost from the hero's own proficiencies, for both editions and including magic items.
- Downtime activities from both Dungeon Master's Guides, the Player's Handbook and Xanathar's.
- Warcraft professions: 5 for gathering, plus the crafting ones with their recipes.

## Step 8: Remaining things a DM can hand out
- The 12 demonic boons, marks of prestige, and the 52 Mystic disciplines for heroes who aren't Mystics.
- Vehicles as something a hero can own: 39 vehicles and 31 upgrades, with Hit Points in play mode.
- Small gap from version 1.1.0: features that give one free casting from a list are counted in total, not per spell.

## Step 9: The library (done 2026-12-25 as the "Omniscient Grimoire", except drawing cards and rolling on tables)
One door on the table, away from the hero, for everything that isn't about building one. It is read-only, with the same forgiving search and tappable words.
- All 5,060 creatures with their lore and lairs, 37 traps, 81 hazards, 37 objects, 30 cults, 35 decks with 765 cards, treasure and encounter tables, about 2,450 other tables, item and spell lore, 316 recipes and 20 crochet patterns.
- Decks can be drawn from and tables rolled on.
- It loads only when opened, so the start doesn't get slower.

## Step 10: Second review and delivery
- Read every new hand-written rule against its source text again.
- New hand-checked heroes: one with a Bastion at levels 5, 9, 13 and 17, one with spell points, one guild member, one with a company position.
- Click through all new screens at the five window sizes and by keyboard, print the PDF, run the exe tests on the final file, update README, AGENTS.md and TODO.md.

## Step 11: Make your own (done 2026-12-25)
Asked for on 2026-12-25: a form for every kind of thing a player can choose, reachable from the deck or list where it is chosen.
- What is made is written in the same shape as the book's own entries, so the engine reads it with the same code. It is saved inside the hero's file and can be brought over from another hero.
- Effects are picked from a list in plain words. The description is shown but never read for effects, so nothing is guessed or counted twice.

## Found while reading the books, and not in the steps above
The headings of all books were read. The 4,859 passages in the 104 adventures that sound like a character gains something were counted, **not read**. These are for a player and still missing. Each one belongs to the step in brackets:
- **Life story (6):** regrets and "200 gold" tables (Eberron), contacts and bonds (Ravnica), human languages (Sword Coast), horror trinkets (Ravenloft), survivors of Lamordia, heroic drive (Theros). About 45 "… Trinket" items can feed the trinket roll. Changing a skill or subclass, and personalizing spells (Tasha's).
- **Crafting and downtime (7):** the crafting rules of the 2024 Player's Handbook ch. 6 were read; magic items stand in the 2024 Dungeon Master's Guide ch. 7. Training to gain levels, businesses, hirelings, franchise tasks (Acquisitions Inc.), Strixhaven exams, Warcraft recipes, tattoo inking (Thay).
- **Handed out (8):** marks of prestige and the Marks of Mystery, dragonmarks with backgrounds and aberrant marks (Eberron), Mark of Asmodeus, Mark of the Donjon, Card Sparks and destinies (Book of Many Things), Epic Destinies (Faerûn), Circle Magic, Dragonscarred blessings, Darklord blessings, fey contracts and archfey gifts, divine ordeals (Theros), evolving magic items (AU), Vestiges (Wildemount), powers of sentient weapons, special features and minor properties of magic items, Dunamancy for non-Dunamancers, charms of the Heralds of Dust, mounts and companion creatures (Warcraft), airship crew stations.

## Stays out
- The adventures and the full book chapters were on this list. They are in the Grimoire since 2026-12-25, to search and to read. Rules for players that appear only in adventure text are still part of step 1.
- **Official pictures, maps, logos and sound**, because of copyright. Books by other publishers and homebrew.
- Files that only serve the 5etools website or other programs (converter, `foundry-*`, card maker, monster maker).
