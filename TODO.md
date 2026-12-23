# TODO

## Where the work stands (checkpoint, 2026-12-24)

Checks at this checkpoint: 0 type errors; Tests 162 passed (162); audit: 0 sentences open, 0 problems.

In the middle of: companions, gifts and boons (last part of the rules).

- Just written, not yet confirmed on a sheet: companion bonuses (`engine/rules/pets.ts`), 2024 Potent Spellcasting, Feral Senses, Wind Soul, Superior Mobility, Draconic Disciple language, One with the Word, Animate Dead and Polymorph in the 2014 spellbook, Aura of Elemental Shielding, Taunka armor, Astral Arms, the Armorer's extra plan, Boons of Quick Casting and Spell Mastery, Stonecunning-style notes. `build/chk.ts` and `build/chk2.ts` print most of them.
- Found: the audit lets some lasting rules through, because wording patterns in `ledger/open.ts` (MOMENT, EXPLAINS, NO_NUMBER, "says nothing lasting") settle them. All such sentences that name something the sheet counts were listed by `build/hole.ts` and read through, except 691 that are plainly about a moment in play. The gaps found are the rules above.
- Next: make the audit ask for a read mark when only a pattern settles such a sentence, so this can't happen again. Then rerun audit, tests and the sweep (`build/sweepall.sh --quick`; its one dead end, Spell Sniper, has been fixed but not swept again).
- After that: pictures for the other classes and species; full test of every hero, screen and saved file; README, AGENTS.md and this file rewritten (they still describe the Fighter-only version with a download); then one exe with the rules data inside that needs only Windows.

## Order of work
- [x] 1. Setup, data loader, rules ledger
- [x] 2. First playable exe: the 2024 Fighter
- [ ] 2b. Two players try it. Adjust look and flow before going wider
- [ ] 3. All 2024 rules: the other 11 classes and their subclasses, optional features
- [ ] 4. The 2014 rules, with Xanathar's, Tasha's and the setting books
- [ ] 5. Multiclassing, mixed editions, magic items, companions, Wild Shape. World of Warcraft crossover last, off by default
- [ ] 6. Second review of every hand-written rule against its text, about 30 full characters checked by hand, final exe

## To test when those rules are written (known mistakes of the old builder)
- [ ] 2024 Draconic Resilience is 10 + Dexterity + Charisma
- [ ] A Barbarian/Monk only has the first Unarmored Defense gained
- [ ] Thrown Weapon Fighting must not add to melee hits
- [ ] Monk weapons use Dexterity when it is higher

## Smaller things
- [ ] Plain questions that narrow the class deck for beginners ("fight up close", "cast spells", "sneak"), once there is more than one class
- [ ] Not tested yet: the "Choose another folder" dialog by hand, the real print dialog, a second PC
- [ ] Class pages show what a multiclass character gains (data field `multiclassing`), together with step 5
- [ ] Scan the adventures, which aren't kept, for character options missing from the kept data (before the final release)
- [ ] Rebuild a hand-made level 6 sheet and compare it line by line, once that class is done
- [ ] Svelte prints deprecation warnings for `class:` and `{@const}`. Harmless, but worth a tidy-up
