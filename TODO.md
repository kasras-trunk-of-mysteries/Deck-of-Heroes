# TODO

All rules for the hero itself in both editions, search, "Decide later", DM override, creatures, gifts, pictures, backups, game words, levels 1 to 20, comparing, "My turn", play mode, the PDF and scores handed out by the DM are done (2026-12-24). The program is one exe with the rules inside.

## Next, not started
- [ ] The rest of 5etools: Bastions, renown, optional table rules, group patrons, life story, crafting, a library. The steps are in [PLAN.md](PLAN.md). Start only when asked

## Not tested yet
- [ ] A person who doesn't know D&D builds a hero without help
- [ ] The "Choose another folder" dialog by hand, the real print dialog, the PDF on a phone, a second PC

## Ideas
- [ ] Lunar Sorcery, Circle Spells and other features that let you pick one spell from a list to cast for free are counted as uses, not per spell
- [ ] Svelte prints deprecation warnings for `class:` and `{@const}`. Harmless, but worth a tidy-up

## When a new 5etools release should be used
1. Replace `rules-dev/data`, run `node tools/parity.mjs` and `node tools/parity-text.mjs`, and put the new fingerprint into `tools/rulesdata.ts`.
2. `npm run audit` then lists every entry whose text changed or is new. Read them, write rules where needed, `node tools/audit.ts --accept`.
