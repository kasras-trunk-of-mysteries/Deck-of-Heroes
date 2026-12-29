# AGENTS.md: notes for AI assistants working on this repo

## What this is
Deck of Heroes: a D&D 5e character builder for Windows, with a play mode for the finished hero. One exe (C#, .NET Framework 4.8, WebView2) around an embedded
Svelte interface and a pure TypeScript rules engine. The rules data is a pinned 5etools release packed into the exe, so it works offline from the first start.
The old browser version lies under the tag `browser-version`.

## What matters most
1. **No rule from memory.** Names, texts, tables and numbers come from the data. A rule that exists only as prose is written by
   hand and must quote the exact sentence it implements. `npm run audit` fails if the quote isn't in the data.
2. **Nothing skipped silently.** Every entry in scope has a status, and every sentence that sounds permanent is accounted for.
   If a later data release changes a text, the sheet marks it as not reviewed. Nothing is guessed.
3. **For someone who never saw a rulebook.** One decision and one main button per screen, plain words, no save button, undo everywhere.
   Every choice can wait ("Decide later"), every long list has the forgiving search, every number and forbidden option has a DM override.
4. **Fantasy without clutter.** One metal, one ink, one deep colour per class, in each of the eight places to play. Text never lies over pictures. No sidebars,
   pill badges or grey panels. No AI-made art, no official D&D art or logos. Animations under half a second, and they can be switched off.

## Layout
- `engine/`: no DOM, no I/O. `derive(character, db)` returns the finished sheet and all open choices.
  - `loader/`: reads the 5etools files and resolves copies, versions and variants exactly as 5etools does (`tools/parity.mjs` compares)
  - `derive/`: the calculation. `build.ts` has the `Build` class that rules talk to (`pick`, `note`, `flag`, `modPart`...)
  - `derive/readers.ts` and `derive/autonumbers.ts`: read lasting effects, save DCs, limited uses and free castings from the wording
  - `derive/when.ts` and `derive/turn.ts`: "My turn". What a sentence costs is read from its wording; anything unclear goes to "check the text", never into a guess
  - `derive/worn.ts`: reads what a magic item does from its sentences, `rules/items.ts` has the rules for those that ask something, lean on another item, or are only true at times. The data's own fields (`bonusAc`, `resist`...) are never applied by themselves: they don't say when they hold. A doubtful sentence counts only if a rule names it in `holds`, a field that isn't always there is named in `replaces`. `Attack.extras` are dice that come with a condition
  - `derive/toss.ts`: what is thrown for an attack: its dice, what may come along (`riders`), Critical Hits, and how the result is shared among the kinds of damage. Nothing is thrown for a text that wasn't understood
  - `derive/spelldice.ts`: what a spell throws at a slot (`spellDice`) and for this hero (`spellstrike`), shaped like an attack so that the tray treats both alike. `AFTERWARDS` and `BEFORE` name the spells whose dice don't fall with the casting; they were read one by one. `check` means a higher slot changes something that wasn't understood, and the tray says so. `rules/boosts.ts` has what features add, each with its quote, checked by the audit. `GrantedSpell.at` is the level a feature casts it at
  - `Sheet.shaped`: weapons that stand in no list of gear, because a feature makes them or an item has a second shape, each with its text. `game.item` looks there too, `tests/shaped.test.ts` checks every subclass
  - `derive/made.ts`: gear changed by the Dungeon Master (`Character.made`). Only differences from the book are saved; the changed copy has the key `uid#tag`
  - `derive/worlds.ts`: the campaign's world and the rules that stand only in the chapters of its book. A quote's `book` may name a chapter file such as `adventure/adventure-dsotdq`
  - `chapters/`: cuts out of the books' chapters what stands in no list of the data. `tools/chapters.ts` packs it into `chapters.json`; a heading that moved stops the build. The kind `group`: factions, guilds, houses, gods, patrons, company positions, students. The kind `section` (`chapters/sections.ts`): rules a player reads, so far for Bastions. `chapters/tales.ts` and `chapters/cards.ts` add rewards: what a character keeps from an adventure's running text, and the cards of the magic decks that stay with a hero. Their rules stand in `rules/tales.ts` and `rules/cards.ts`
  - `derive/extras.ts`: what the DM hands out (`Character.extras`): training, feats, blessings... Gear from there goes into the pack like any other (`item:` keys, `game.give`)
  - `derive/beyond.ts`: what the DM allowed although the rules don't. `derive/trinkets.ts`: which trinket table a hero rolls on
  - `derive/supplies.ts`: everything that is used up, by shelf. A scroll is `Character.gear[].spell` beside the scroll's uid, its key is `uid#spelluid`; what was used up is `Character.used`
  - `loader/more.ts`: every list a hero doesn't need, read only when the Grimoire opens. Each entry gets `_line` and `_page`, built from all its fields. `LEFT` names the files left out, each with its reason
  - `loader/books.ts`: books and adventures cut into passages, addressed `book/chapter/passage`, and `Words`, the full-text search
  - `derive/groups.ts`: `Character.groups` with their score. Each step reached is a feature with the uid `<group>#<step>`, and its rules stand in `rules/groups.ts`
  - `derive/bastion.ts`, `rules/facilities.ts` and `days.ts`: rooms of a Bastion, what they give, and orders, builders and events while days pass. `days.ts` is meant to carry crafting and downtime too
  - `derive/free.ts` and `rules/freecasts.ts`: castings without a spell slot, counted per spell, in total or per moon phase, as each text says
  - `derive/whence.ts`: says of every spell which feature brings it and in which part of that feature's table it stands (moon phase, land, genie), read from the entries themselves. `whence(spell)` puts it in words for the sheet, play mode and the PDF
  - `derive/optional.ts`: optional rules of a table (`Character.table.rules`). `TABLE_RULES` are carried out, `rulesToRead` are only shown under "My turn"
  - `derive/cursed.ts`: lycanthropy and vampirism, put together at loading from the Monster Manual's rule and the creature (kind `curse`)
  - `derive/tables.ts`: a dice table of a book as a question: roll, or pick a line
  - `own.ts`: things made at the table (`Character.own`). Each saved form becomes an entry shaped like the book's, laid over the data while its hero is on the table (`Db.lay`). `derive/gains.ts` lists the effects it can have. What the player writes is shown, never read for effects
  - `play.ts`: damage, dying, rests and everything that runs out. `PLAY_RULES` holds the quotes it follows, checked by the audit
  - `loader/terms.ts`: the words of the game that can be tapped, each in the hero's own edition
  - `rules/`: hand-written rules, each with its quotes. One rule per entry (or named part, `uid#part`); two for the same one stop the engine. Whatever can be chosen anew after a rest needs a `swap` with its quote; `askArms`, `askOne` and `askSkillOrTool` ask such things
  - `ledger/`: what is in scope, what counts as covered, and `reviewed.json` with a fingerprint per reviewed entry. `open.ts` finds the sentences no rule accounts for. A sentence that was read counts only for its own entry (`readKey`). `things.ts` holds magic items to the same standard: what `worn.ts` doesn't understand and no rule quotes must be in `read-things.ts`, which only the audit uses
- `ui/src/`: `places.css` (every colour, picture and title font of the eight places, see "Places"), `table/` (screens around the table), `stops/` (one per kind of decision), `cards/`, `sheet/`, `play/`, `text/` (book text), `lib/`
  - `lib/game.svelte.ts`: all state, undo, autosave. `lib/path.ts`: which decisions come in which order
  - `lib/forms.ts`: what each "Make your own" form asks, and which form belongs to which question. `table/Owning.svelte` draws them all
  - `lib/ahead.ts` and `lib/facts.ts`: levels 1 to 20, and what two cards are compared by
  - `lib/grimoire.svelte.ts`: the Omniscient Grimoire's search and pages, drawn by `table/Grimoire.svelte` and `text/Chapter.svelte`. There `game.read_` turns the page instead of opening a note
  - `text/Table.svelte`: every table of a book; one with dice (`tableRoll`) can be rolled on. `table/Draw.svelte`: a deck to draw from. Dice in a text are a piece of their own (`lib/rich.ts`) and go into `hand.take`
  - `dice/`: the dice tray, opened by the die in the corner that `App.svelte` shows on every screen. `solids.ts` shapes and numbering and `HOLDS`, the equal ways of holding each die; `throw.ts` the physics (worked out before the first picture; the face on top decides, nothing else). One of the `HOLDS` is drawn for each die apart from the fall, which makes every number exactly equally likely: never choose or repeat a throw by what it shows, and keep that draw even (`rollDie`), `count.ts` what is added up, `light.ts` the ray tracer's programs for the graphics card and `tracer.ts` around it (see "Shaders"), `plain.ts` the painted fallback, `engrave.ts` numbers and drawings, `sound.ts` the clatter, `themes.ts` what they are made of
  - `sheet/official.ts`: which words go into which box of the official character sheets, without any PDF in it. `sheet/paper.ts` writes them down with pdf-lib (sizes, columns, boxes that stay fillable) and puts the pages of `Print.svelte` behind them, `sheet/make.ts` brings both together. The empty sheets lie in `rules-dev/sheets` and never go into the repository; `tools/rulesdata.ts` says where they come from. The letters in `sheet/pens` were made by `tools/pens.py`: PDF writers know only the widths of plain letters, so they have no ligatures and no kerning
  - `lib/bridge.ts`: messages to the exe. In a plain browser it uses local storage instead
- `app/`: the exe. `Table.cs` (window, serves the interface and the packed rules, answers the bridge;
  if Windows ends the browser or its page, `Again` sets the table anew), `HeroStore.cs` (one file per hero, dated copies, games, PDFs), `Folder.cs` (where things live)
  - `table/Safe.svelte` holds every page, paper and sheet page: what can't be drawn is replaced by `Stuck.svelte` and everything around it goes on. No hero may ever keep the others from being opened. What went wrong goes to `trouble.txt` in the cache
  - `lib/keyed.ts`: keys for every list on screen. The same key twice stops a whole page in Svelte, and heroes do have things twice
- `art/`: `art.json` lists the pictures with sources and crops, `family.json` says which subclasses, species and backgrounds share one. `tools/art.mjs` turns them into cards. `tools/tome.mjs` makes the Grimoire's pages and cover from two scans, `tools/drawings.mjs` picks the drawings on the dice
- `docs/`: the guide for players and the pictures of README and guide. `tools/showcase.mjs` takes them all anew from the running interface, banner included (`docs/images/social.jpg` is the repository's preview picture)
- `.github/`: issue forms and a check that runs without the rules data: types, dice, places
- `tests/`: rules, whole heroes worked out by hand (`golden`), sweeps, ledger, book text on screen, and `tests/exe/run.mjs` for the real exe

## Saved characters
Only decisions are saved (`Character` in `engine/model.ts`); everything else is derived. Choice ids such as
`fighter|xphb:L1:fighting style` must stay stable, or saved heroes lose picks. Picks that no longer fit are reported in `choice.lost`, not deleted.
`whole()` fills in what an old, cut off or hand-written file lacks, as for a new hero.
What happens during play is a file of its own (`Play` in `engine/play.ts`, `characters/play/<id>.json`) and never touches the hero.

## Adding rules
1. Run `node tools/audit.ts --list` and read every sentence it names. It also lists sentences that only a wording pattern settled.
2. Write the rule in `engine/rules/` with its quotes, or list it as used in play with a reason (`ledger/inplay.ts`).
3. Test it with a number worked out from the text by hand, at the level where it begins and at one below: things that only begin later were missed once by looking at level 20 alone. Then `node tools/audit.ts --accept`.

## Commands
Rules data for development goes in `rules-dev/data` (git-ignored): the `data` folder of the 5etools 2.42.0 release. The two empty character sheets go in `rules-dev/sheets`.

- `npm run dev`: the interface on http://localhost:5317
- `npm test`: rules, sweeps, ledger and book-text tests
- `npm run check`: types. `npm run audit`: rules ledger
- `node tools/walks.mjs`: clicks through everything at five window sizes, checks that all of it is visible and clickable, takes pictures
- `node tools/sheets.mjs`: the sheet, play mode, casting and rests of every class and subclass at low, middle and high levels in a real browser; `DOH_WHAT=choices` every decision screen instead. `DOH_PART=1/3` runs a third. Run it after every change to the engine or the sheet
- `node tools/monkey.mjs [seconds] [seed]`: eight players who click around at random and report whatever breaks, with the clicks that led there. `tools/stuck.mjs` clicks through every fault of this kind that was ever found. New seeds find new things: the seeds up to 9 found four faults in version 1.5.1 that no planned test had
- `node tools/keys.mjs`: builds a hero by keyboard only. `tools/later.mjs`: skips everything, then fills it in; DM override. `tools/creatures.mjs`: companions, Wild Shape,
  sidekicks, gifts. `tools/table.mjs`: looking ahead, comparing, "My turn", a whole game with damage, dying and rests, earlier versions. `tools/given.mjs`: scores handed out by the DM. `tools/made.mjs`: gear changed by the DM. `tools/offers.mjs`: optional choices are offered once, a new level shows its swaps. `tools/worlds.mjs`: campaign worlds. `tools/own.mjs`: "Make your own". `tools/groups.mjs`: factions and renown. `tools/bastion.mjs`: Bastions and days between adventures. `tools/optional.mjs`: optional rules, a werewolf. `tools/allow.mjs`: what the rules forbid and the DM allows, a mage of High Sorcery. `tools/supplies.mjs`: potions, scrolls and supplies, taken and used up. `tools/grimoire.mjs`: the Grimoire. `tools/castings.mjs`: free castings and the moon phase. `tools/places.mjs`: every screen in every place, and whether each word can be read (`DOH_PART=1` to `6`). `tools/strike.mjs`: attacks thrown from the sheet. `tools/spelldice.mjs`: spells thrown as they are cast (`DOH_PART=1` to `3`). `tools/sheet.mjs`: the official character sheet as a PDF. `tools/draw.mjs`: rolling on tables, drawing cards, dice from a text. `tools/dice.mjs`: the dice, painted; with `DOH_GPU=1` ray traced. `tools/grain.mjs`: how clean they are while they roll. `DOH_ONE=1` runs only the first window size, for developing. Several at once are too much for `npm run dev`: build the interface, start `npx vite preview --config ui/vite.config.ts` and set `DOH_URL=http://localhost:5318/`. `tools/stage.mjs` is the shared start for new click-throughs. `tools/cards.mjs`: every class, species and background card
- `npm run build`: audit, interface, rules data, exe. Fails if the data isn't the pinned release (`tools/rulesdata.ts`) or a picture is missing
- `node tests/exe/run.mjs`: the real exe from an empty folder: first day, next day, no internet, read-only folder, a folder of an older version, a damaged hero file with and without a copy, a hero that can't be drawn, Windows ending the browser under it, the Grimoire, the dice, a game, earlier versions, the PDF.
  `tests/exe/quiet.ps1 "<command>" <log>` runs it on a desktop nobody sees, at low priority: no window comes up while somebody works on this PC. `tests/exe/pdf.ps1` draws a PDF with Windows' own reader. Only the exe shows what printing really looks like: its window colour once filled the margins
- `node tools/parity.mjs` and `node tools/parity-text.mjs`: our loader and the words we show for every link, compared with 5etools' own code. Needs their `js/` and `node/` folders, see `DOH_5E_JS`

On this PC, Git and Node may be missing from PATH in new shells: `C:\Program Files\Git\cmd`, `C:\Program Files\nodejs`.

## Places
The themes are places to play in: `ui/src/lib/places.ts` lists them, `ui/src/places.css` says what each looks like, `table/Places.svelte` lets the player choose. The tavern is the one everything was drawn for first.
- **Never write a fixed colour into a screen.** Take a variable from `places.css`; its first lines say what each is for. Colours that also come half transparent are kept as three numbers (`rgb(var(--edge) / .4)`)
- Text on the table is `--chalk`, text on paper `--ink`, text on leather and cards `--gilt`. On light tables (frost, temple) chalk is dark, in the castle ink is light: never assume which. Cards carry the class `.leather`, which sets the table's colours to those of the leather
- `Print.svelte` always lies in the tavern, so paper and PDF never change
- The title fonts stand in `@font-face` rules with a `size-adjust` that makes them as wide as Almendra, and without digits, so nothing runs over and numbers look the same everywhere
- `Settings.place` is the place of the **next** start: with "a different one every time" the next one is already drawn while this one is open. `Settings.window` keeps the window's colours, which `Table.cs` needs before any page is there (`Recall`, and the bridge's `dress` when the place changes)
- A new place: a line in `places.ts`, a block in `places.css`, jobs in `tools/textures.mjs` (table, leather, paper) and `tools/tome.mjs` (cover and initial of the Grimoire), its sources in `tools/art.mjs` and `art/CREDITS.md`. Then `node tools/places.mjs`: it lays 30 screens in every place, looks for anything cut off and measures how well every single word can be read. `tests/places.test.ts` checks that a place leaves nothing out

## Shaders
No picture of the dice starts from nothing, or it would be blurred or full of grain. The steps of one picture: SEE (what each point shows, and its own colour) → TRACE (rays, light only) → PART and MERGE (joined with the light the last picture found at the same spots, wherever they moved) → SMOOTH → JOIN (light times colour) → SOFT, SHOW, EDGE.
- Nothing that can be worked out may be left to chance: rays go through the middle of a point, the lantern on cloth and rim is looked at in twelve parts, the room in the polished rim in twelve directions and what a die itself mirrors of it in six (a ray then only finds out what stands in the way), a glowing die is looked at on purpose from cloth and rim, flakes and glow are drawn by SEE. Soft outlines come from EDGE alone
- What is left to chance is spread evenly: the first sixteen numbers of a ray go on from point to point by the steps in `EVEN`, so neighbours look in different directions. The weights in SMOOTH let nothing of such a pattern through; change them only together
- A bright thing found by luck is a spark, and taking sparks away takes light away: moving dice were 6 % darker than lying ones until light scattered inside a die was only asked for and no longer found
- What a die mirrors is old after one turn, so dice remember about two rays, the still cloth forty. A shadow of a die is marked by a distance below 0 in the guide, and there the past counts less
- The depth of a point says how many rays it gets. The card skips whole blocks that way; a check inside the program saves nothing
- `node tools/grain.mjs` measures a moment in mid-throw against a clean picture of it. In version 1.5.2, at step 10, the cloth has a grain of about .4 and the dice .6 to 2.2, with a brightness of 96 to 101 % in all nine sets. Differences to look for show only enlarged: put both pictures side by side at four times their size

Windows' own compiler (FXC) decides whether `light.ts` works, and it is picky: give `vec3()` real numbers only (`0.`, not `0`), no `continue` and no second loop with a changing end inside the bounce loop, `textureLod` instead of `texture`. If it fails, the browser only says "Error compiling dynamic pixel executable" and the dice are painted instead, so run `DOH_GPU=1 node tools/dice.mjs` after every change.

## Conventions
Tabs. Comments say why, in plain English. In code comments the person using the program is "the player"; the interface says "you".
Never commit `rules-dev/`, `dist/` or `build/`, and never publish the exe: it holds the full rules text. README, `docs/GUIDE.md`, CHANGELOG.md, AGENTS.md and TODO.md are kept up to date with each commit. What a player notices gets a line under "Unreleased" in CHANGELOG.md, and a new version a tag such as `v1.7.0`.
The repository on GitHub is for the program alone: no rules data, no exe (not as a release either), no long passages, nothing about the people who play.
