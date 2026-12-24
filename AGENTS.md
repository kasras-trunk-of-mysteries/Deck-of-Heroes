# AGENTS.md: notes for AI assistants working on this repo

## What this is
Deck of Heroes: a D&D 5e character builder for Windows. One exe (C#, .NET Framework 4.8, WebView2) around an embedded
Svelte interface and a pure TypeScript rules engine. The rules data is a pinned 5etools release packed into the exe, so it works offline from the first start.
The old browser version is on the `master` branch.

## What matters most
1. **No rule from memory.** Names, texts, tables and numbers come from the data. A rule that exists only as prose is written by
   hand and must quote the exact sentence it implements. `npm run audit` fails if the quote isn't in the data.
2. **Nothing skipped silently.** Every entry in scope has a status, and every sentence that sounds permanent is accounted for.
   If a later data release changes a text, the sheet marks it as not reviewed. Nothing is guessed.
3. **For someone who never saw a rulebook.** One decision and one main button per screen, plain words, no save button, undo everywhere.
   Every choice can wait ("Decide later"), every long list has the forgiving search, every number and forbidden option has a DM override.
4. **Fantasy without clutter.** One metal (brass), one ink, one deep colour per class. Text never lies over pictures. No sidebars,
   pill badges or grey panels. No AI-made art, no official D&D art or logos. Animations under half a second, and they can be switched off.

## Layout
- `engine/`: no DOM, no I/O. `derive(character, db)` returns the finished sheet and all open choices.
  - `loader/`: reads the 5etools files and resolves copies, versions and variants exactly as 5etools does (`tools/parity.mjs` compares)
  - `derive/`: the calculation. `build.ts` has the `Build` class that rules talk to (`pick`, `note`, `flag`, `modPart`...)
  - `derive/readers.ts` and `derive/autonumbers.ts`: read lasting effects, save DCs, limited uses and free castings from the wording
  - `rules/`: hand-written rules, each with its quotes. One rule per entry (or named part, `uid#part`); two for the same one stop the engine
  - `ledger/`: what is in scope, what counts as covered, and `reviewed.json` with a fingerprint per reviewed entry. `open.ts` finds the sentences no rule accounts for
- `ui/src/`: `table/` (screens around the table), `stops/` (one per kind of decision), `cards/`, `sheet/`, `text/` (book text), `lib/`
  - `lib/game.svelte.ts`: all state, undo, autosave. `lib/path.ts`: which decisions come in which order
  - `lib/bridge.ts`: messages to the exe. In a plain browser it uses local storage instead
- `app/`: the exe. `Table.cs` (window, serves the interface and the packed rules, answers the bridge),
  `HeroStore.cs` (one file per hero), `Folder.cs` (where things live)
- `art/`: `art.json` lists the pictures with sources and crops, `family.json` says which subclasses, species and backgrounds share one. `tools/art.mjs` turns them into cards
- `tests/`: rules, whole heroes worked out by hand (`golden`), sweeps, ledger, book text on screen, and `tests/exe/run.mjs` for the real exe

## Saved characters
Only decisions are saved (`Character` in `engine/model.ts`); everything else is derived. Choice ids such as
`fighter|xphb:L1:fighting style` must stay stable, or saved heroes lose picks. Picks that no longer fit are reported in `choice.lost`, not deleted.

## Adding rules
1. Run `node tools/audit.ts --list` and read every sentence it names. It also lists sentences that only a wording pattern settled.
2. Write the rule in `engine/rules/` with its quotes, or list it as used in play with a reason (`ledger/inplay.ts`).
3. Test it with a number worked out from the text by hand. Then `node tools/audit.ts --accept`.

## Commands
Rules data for development goes in `rules-dev/data` (git-ignored): the `data` folder of the 5etools 2.42.0 release.

- `npm run dev`: the interface on http://localhost:5317
- `npm test`: rules, sweeps, ledger and book-text tests
- `npm run check`: types. `npm run audit`: rules ledger
- `node tools/walks.mjs`: clicks through everything at five window sizes, checks that all of it is visible and clickable, takes pictures
- `node tools/keys.mjs`: builds a hero by keyboard only. `tools/later.mjs`: skips everything, then fills it in; DM override. `tools/creatures.mjs`: companions, Wild Shape,
  sidekicks, gifts. `tools/offers.mjs`: optional choices are offered once, a new level shows its swaps. `tools/cards.mjs`: every class, species and background card
- `npm run build`: audit, interface, rules data, exe. Fails if the data isn't the pinned release (`tools/rulesdata.ts`) or a picture is missing
- `node tests/exe/run.mjs`: the real exe from an empty folder: first day, next day, no internet, read-only folder, a folder of an older version, a damaged hero file

On this PC, Git and Node may be missing from PATH in new shells: `C:\Program Files\Git\cmd`, `C:\Program Files\nodejs`.

## Conventions
Tabs. Comments say why, in plain English. In code comments the person using the program is "the player"; the interface says "you".
Never commit `rules-dev/`, `dist/` or `build/`, and never publish the exe: it holds the full rules text. README, AGENTS.md and TODO.md are kept up to date with each commit.
