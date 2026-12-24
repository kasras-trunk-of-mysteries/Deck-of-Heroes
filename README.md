# Deck of Heroes

A D&D 5e character builder for Windows. One file to double-click: no installation, no download, no internet. You build a hero by choosing cards at a candle-lit table.

## Using it

1. Put `Deck of Heroes.exe` in a folder of its own and double-click it. It needs Windows 11 and nothing else.
2. Choose "New hero", then the 2014 or the 2024 rules.

Beside the exe a folder called `Deck of Heroes Data` appears. Its `characters` folder holds one file per hero, saved after every change. Copy these files to back up or share heroes. Heroes you remove are moved to `characters\removed`.

If Windows shows "Windows protected your PC", click *More info*, then *Run anyway*. That appears because the program isn't signed with a paid certificate.

Good to know:

- **Decide later** is on every screen. What is still open is listed on the sheet and under "Name".
- **Search** is on every long list and forgives spelling: "firbal" finds Fireball.
- **DM override**: tap any number on the sheet to see how it adds up, and to change it if your Dungeon Master says so. Choices the rules forbid can be allowed the same way.
- **Add something your DM gave you** (sheet, Features) gives feats, blessings, spells, skills and more outside the rules of your class.
- **Table rules** (top right while building) has the switch that mixes both editions, and for 2014 heroes the one that lets them change what their species brings.

## What it can build

Everything a player can choose in the books by Wizards of the Coast that 5etools 2.42.0 contains, in both editions: 43 classes counting each edition and setting (25 by name), 367 subclasses, 372 species and lineages, 175 backgrounds, 326 feats, 1038 spells, every item, multiclassing, companions, familiars, Wild Shape, sidekicks, blessings, charms and dark gifts. The World of Warcraft books and the playtest Mystic are included and marked with their book. Books by other publishers aren't in it.

It builds and levels up heroes. It doesn't track Hit Points or spell slots during play.

## Building it

Needs Node.js 26, the .NET SDK 10 and the `data` folder of the [5etools 2.42.0 release](https://github.com/5etools-mirror-3/5etools-src/releases/tag/v2.42.0) in `rules-dev/data`.

```
npm install
npm run build
```

The result is `dist\Deck of Heroes.exe`. Development, tests and how the code is laid out: [AGENTS.md](AGENTS.md).

## Private use

The exe carries the full rules text, which belongs to Wizards of the Coast. Keep it within your own table and don't publish it. Pictures are in the public domain or free to use, listed in [art/CREDITS.md](art/CREDITS.md).
