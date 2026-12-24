# TODO

## Checkpoint, 2026-12-24: seven features written, not finished
Backups and earlier versions, tapping game words, "Levels 1 to 20", comparing cards, "My turn", play mode and "Save as PDF" are written and committed. Still to do:
- `npm test` passes (265 of 265), types and audit are clean. `node tools/table.mjs` (new: clicks through all of the above) gets to its last step at all three sizes, then looks for a menu entry "Earlier versions" on the hero card and doesn't find it: check the wording in `Heroes.svelte`, then look at its pictures in `build/walks/table`
- Run `tools/walks.mjs`, `keys`, `later`, `creatures`, `offers` and `cards` again
- Compile the exe: the C# for backups, repairing a damaged hero, the play file and the PDF (`HeroStore.cs`, `Table.cs`) has never been compiled or run
- Extend `tests/exe/run.mjs` with those four, then build, test, and replace the exe in the player's folder. That one is still the build of 6c4a589, where a wizard's prepared spells are listed as not prepared (fixed here in `addSpell`)
- Bring README.md and AGENTS.md up to date: new files, new commands, and it no longer only builds heroes

All rules of both editions, search, "Decide later", DM override, creatures, gifts and pictures are done (2026-12-24). The program is one exe with the rules inside.

## Not tested yet
- [ ] A person who doesn't know D&D builds a hero without help
- [ ] The "Choose another folder" dialog by hand, the real print dialog, a second PC

## Ideas
- [ ] Lunar Sorcery, Circle Spells and other features that let you pick one spell from a list to cast for free are counted as uses, not per spell
- [ ] Svelte prints deprecation warnings for `class:` and `{@const}`. Harmless, but worth a tidy-up

## When a new 5etools release should be used
1. Replace `rules-dev/data`, run `node tools/parity.mjs` and put the new fingerprint into `tools/rulesdata.ts`.
2. `npm run audit` then lists every entry whose text changed or is new. Read them, write rules where needed, `node tools/audit.ts --accept`.
