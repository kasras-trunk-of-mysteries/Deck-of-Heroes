# AGENTS.md: notes for AI assistants working on this repo

## What this is
Deck of Heroes: a D&D 5e character builder for Windows. One exe (C#, .NET Framework 4.8, WebView2) around an embedded
Svelte interface and a pure TypeScript rules engine. The rules data is a pinned 5etools release that the exe downloads on first run.
The old browser version is on the `master` branch.

## What matters most
1. **No rule from memory.** Names, texts, tables and numbers come from the data. A rule that exists only as prose is written by
   hand and must quote the exact sentence it implements. `npm run audit` fails if the quote isn't in the data.
2. **Nothing skipped silently.** Every entry in scope has a status, and every sentence that sounds permanent is accounted for.
   What isn't reviewed yet is shown face down, never guessed.
3. **For someone who never saw a rulebook.** One decision and one main button per screen, plain words, no save button, undo everywhere.
4. **Fantasy without clutter.** One metal (brass), one ink, one deep colour per class. Text never lies over pictures. No sidebars,
   pill badges or grey panels. No AI-made art, no official D&D art or logos. Animations under half a second, and they can be switched off.

## Layout
- `engine/`: no DOM, no I/O. `derive(character, db)` returns the finished sheet and all open choices.
  - `loader/`: reads the 5etools files and resolves copies, versions and variants exactly as 5etools does (`tools/parity.mjs` compares)
  - `derive/`: the calculation. `build.ts` has the `Build` class that rules talk to (`pick`, `note`, `flag`, `modPart`...)
  - `rules/2024/`: hand-written rules, each with its quotes
  - `ledger/`: what is in scope, what counts as covered, and `reviewed.json` with a fingerprint per reviewed entry
- `ui/src/`: `table/` (screens around the table), `stops/` (one per kind of decision), `cards/`, `sheet/`, `text/` (book text), `lib/`
  - `lib/game.svelte.ts`: all state, undo, autosave. `lib/path.ts`: which decisions come in which order
  - `lib/bridge.ts`: messages to the exe. In a plain browser it uses local storage instead
- `app/`: the exe. `Table.cs` (window, serves the interface and rules, answers the bridge), `Installer.cs` (download, resume, check, unpack),
  `HeroStore.cs` (one file per hero), `Folder.cs` (where things live)
- `art/`: picture list with sources, crops and focus points. `tools/art.mjs` turns it into cards
- `tests/`: rules, sweeps, ledger, book text on screen, and `tests/exe/run.mjs` for the real exe

## Saved characters
Only decisions are saved (`Character` in `engine/model.ts`); everything else is derived. Choice ids such as
`fighter|xphb:L1:fighting style` must stay stable, or saved heroes lose picks. Picks that no longer fit are reported in `choice.lost`, not deleted.

## Adding rules
1. Add the entries to `engine/ledger/scope.ts` and `ready.ts`, run `node tools/audit.ts --list` and read every sentence it names.
2. Write the rule in `engine/rules/<edition>/` with its quotes, or list it as used in play with a reason (`ledger/inplay.ts`).
3. Test it with a number worked out from the text by hand. Then `node tools/audit.ts --accept`.

## Commands
Rules data for development goes in `rules-dev/data` (git-ignored): the `data` folder of the 5etools 2.42.0 release.

- `npm run dev`: the interface on http://localhost:5317
- `npm test`: rules, sweeps, ledger and book-text tests
- `npm run check`: types. `npm run audit`: rules ledger
- `node tools/walks.mjs`: clicks through everything at five window sizes, checks that all of it is visible and clickable, takes pictures
- `node tools/keys.mjs`: builds a hero by keyboard only
- `npm run build`: audit, interface, exe. Fails if book text ends up in the program or a picture is missing
- `node tests/exe/run.mjs`: the real exe from an empty folder (cut connection, damaged download, no internet, read-only folder, offline).
  Set `DOH_ZIP` to the release zip

On this PC, Git and Node may be missing from PATH in new shells: `C:\Program Files\Git\cmd`, `C:\Program Files\nodejs`.

## Conventions
Tabs. Comments say why, in plain English. In code comments the person using the program is "the player"; the interface says "you".
Never commit `rules-dev/`, `dist/` or `build/`. README, AGENTS.md and TODO.md are kept up to date with each commit.
