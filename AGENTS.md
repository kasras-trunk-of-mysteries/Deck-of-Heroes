# AGENTS.md — notes for AI assistants working on this repo

## What this is
A browser-only D&D 5e character builder. No build step, no npm. Plain ES modules served by
`python3 -m http.server` from the root of a local 5etools clone (`5etools-src/`, git-ignored).
`run.sh` clones/updates 5etools, symlinks `charbuilder.html` and `charbuilder/` into it, and serves it.

The app must sit at the 5etools site root: 5etools loaders fetch `data/...` relative to the page.

## Key idea: reuse 5etools' own code
`charbuilder.html` loads the 5etools core scripts (parser.js, utils.js, utils-dataloader.js, render.js,
hist.js, render-dice.js...). We call:
- `DataUtil.class.loadJSON()`: classes/subclasses with `classFeatures` / `subclassFeatures` already resolved to objects
- `DataUtil.race.loadJSON({isAddBaseRaces: true})`: subraces merged; `_copy` resolved
- `DataUtil.background|feat|optionalfeature.loadJSON()`, `DataUtil.spell.pLoadAll()` (spells carry `classes.fromClassList`), `Renderer.item.pBuildList()`
- `DataUtil.proxy.getVersions(prop, ent)` expands `_versions` (lineages, feat variants)
- `Renderer.get().render(...)` and `Renderer.<kind>.getCompactRenderedString(ent)` for text
- `SourceUtil.*` for source categories (UA / partnered / Universes Beyond / web supplements)

5etools ships XPHB-adapted copies of 2014 subclasses (`classSource: "XPHB"`, levels remapped).
`Database.subclassesFor()` de-duplicates and prefers the copy matching the class's source.

## Files
- `charbuilder/js/data.js`: `Database`: loading, source filter/settings, lookups (`find`, `idx`, `byName`), spell/item filters
- `charbuilder/js/engine.js`: the rules engine. `derive(char, db)` is pure (no DOM) and returns the full derived state
- `charbuilder/js/effects.js`: hand-coded mechanics for prose-only features (AC formulas, Tough, Alert, fighting styles, expertise counts...)
- `charbuilder/js/store.js`: roster in localStorage, JSON import/export
- `charbuilder/js/main.js`: app shell, routing (`#page`), event delegation, autosave, print
- `charbuilder/js/ui/*.js`: pages (`pages-build`, `pages-play`, `pages-misc`) and widgets (`components`)
- `tests/`: browser test pages + `harness.js` (auto-fills every choice)

## Data model (saved character)
Only *decisions* are saved; everything else is derived each render.
- `levels: [{cls:{name,source}, hp}]` in the order taken (index 0 = character level 1)
- `subclasses: {"<class name>|<class source>" lowercased: {name, source}}`
- `choices: {choiceId: [values]}`
- `spells: {casterKey: {cantrips, known, prepared, book, arcanum:{6:[...]}, extraBook}}` (uids `name|source` lowercased)
- `inventory`, `currency`, `overrides` (manual adjustments), `flags`, `extraFeats`

## Choice IDs (must stay stable, or saved characters lose choices)
Owner prefix + suffix, e.g.
- `sp:skill:c0` (species), `bg:abil:w0` (background weighted ability)
- `c:<classUid>:start:skill:c0`, `c:<classUid>:L4:asi`, `c:<classUid>:L4:asi>feat uid:...` (feat nested under the choice that took it)
- `c:<classUid>:ofp:<progression name>` (invocations etc.), `c:<classUid>:fp:<name>:<i>` (feat progressions)
- `x:feat:<i>` extra feats
The engine's `Ctx.choice()` registers a choice, returns only valid saved values, and marks `pending`.
Options with `invalid: true` are dropped from saved values; `disabled` only blocks new picks.

## Adding a prose-only mechanic
Add it to `applyEffects` in `effects.js`, keyed by feature name (and class/species where names collide).
Use `ctx.mods.*` (ac, acFormulas, hpPerLevel, speed, init, saves, attack, damage, skillBonus...) or
`ctx.grant(kind, name, from)`. For extra choices on a feature, extend `featureCountsFor`.

## Testing
`./run.sh --dev`, then open in a browser:
- `/cb-engine-test.html`: sample characters with hand-checked numbers (JSON output)
- `/cb-sweep-test.html`: every class × subclass to 20, every species, background and feat; must report 0 errors

Headless (as used during development): Playwright + Chrome, load the page, read `#out`.

## Workflow conventions
README + AGENTS.md + TODO.md + git commits. Keep `derive()` DOM-free. Never commit `5etools-src/`.
