<p align="center"><img src="docs/images/banner.jpg" alt="Deck of Heroes: build a hero card by card at a candle-lit table"></p>

<p align="center">
<a href="https://github.com/kasras-trunk-of-mysteries/Deck-of-Heroes/actions/workflows/check.yml"><img src="https://github.com/kasras-trunk-of-mysteries/Deck-of-Heroes/actions/workflows/check.yml/badge.svg" alt="Check"></a>
<img src="https://img.shields.io/badge/version-1.9.0-c8a154?style=flat-square&labelColor=2b1d11" alt="Version 1.9.0">
<img src="https://img.shields.io/badge/rules-2014_and_2024-8d221c?style=flat-square&labelColor=2b1d11" alt="Rules of 2014 and 2024">
<img src="https://img.shields.io/badge/Windows_11-one_file,_no_install-7a5a22?style=flat-square&labelColor=2b1d11" alt="Windows 11, one file, no install">
<img src="https://img.shields.io/badge/internet-not_needed-6a5136?style=flat-square&labelColor=2b1d11" alt="No internet needed">
</p>

<p align="center">
<a href="docs/GUIDE.md"><b>Adventurer's guide</b></a> &nbsp;·&nbsp;
<a href="CHANGELOG.md"><b>Chronicle of changes</b></a> &nbsp;·&nbsp;
<a href="#forge-it-yourself"><b>Forge it yourself</b></a> &nbsp;·&nbsp;
<a href="CONTRIBUTING.md"><b>House rules</b></a> &nbsp;·&nbsp;
<a href="TODO.md"><b>Quests still open</b></a>
</p>

> *The candle is lit, the table is old oak, and somebody has left a deck of cards on it. Take a seat and draw the first one.*

**Deck of Heroes** is a character builder for Dungeons & Dragons fifth edition. It asks one question at a time, and you answer by choosing a card. At the end a finished hero lies on the table, ready to play, print or level up.

It is made for people who have never opened a rulebook. It is also made for the person at the table who has read all of them and notices when a number is wrong.

<p align="center"><img src="docs/images/deck.jpg" alt="Choosing a class from a fan of cards" width="820"></p>

## What lies on the table

| | |
|---|---|
| 🃏 **A deck for every decision** | Class, species, background, feats, spells, gear. One question per screen, and "Decide later" on every one of them. |
| 📜 **A sheet that explains itself** | Tap any number to see how it adds up, and any word of the game to read its rule. |
| ⚔️ **Play mode** | Hit Points, spell slots, limited uses, conditions, Concentration, death saves and rests. "My turn" sorts what you can do right now. |
| 🎲 **Ray-traced dice** | A d20 waits in the corner of every screen. Nine sets, real physics, and every number exactly as likely as any other. Tap an attack or cast a spell, and its own dice fall. |
| 👁️ **The Omniscient Grimoire** | One search through 22,819 entries, 69 books and 104 adventures. It forgives spelling: *firbal* finds Fireball. |
| 👑 **The DM has the last word** | Any number can be overruled, any forbidden choice allowed, and gear, training, feats and blessings handed out. |
| 🔨 **Make your own** | Classes, species, feats, spells, items, gods and more, with effects that count on the sheet. |
| 🏰 **A life between adventures** | 27 campaign worlds, 238 factions, gods and patrons with renown, and a Bastion to build. |

## Eight places to play

The same table can stand somewhere else tonight. Each place has its own wood or stone, paper, leather, metal, light and lettering, and one switch takes you to a different one every time you sit down.

<p align="center"><img src="docs/images/places.jpg" alt="The eight themes: Candlelit Tavern, Three Moons, Elven Glade, Dragon's Lair, Captain's Cabin, Haunted Castle, Frozen North, Sunlit Temple"></p>

## A look around

<table>
<tr>
<td width="50%"><img src="docs/images/sheet.jpg" alt="The character sheet as an open book"><br><b>The sheet</b>, with everything already added up</td>
<td width="50%"><img src="docs/images/play.jpg" alt="Play mode with Hit Points, spell slots and actions"><br><b>Play mode</b>, for the evening itself</td>
</tr>
<tr>
<td><img src="docs/images/dice.jpg" alt="Golden dice in a red felt tray"><br><b>The dice tray</b>, here with Dragon's Hoard</td>
<td><img src="docs/images/grimoire.jpg" alt="The Omniscient Grimoire, an old open book"><br><b>The Omniscient Grimoire</b></td>
</tr>
<tr>
<td><img src="docs/images/override.jpg" alt="How an Armor Class of 17 adds up, with a DM override"><br><b>Every number shows its working</b>, and the DM may change it</td>
<td><img src="docs/images/handout.jpg" alt="A list of what the DM can hand out"><br><b>What did your DM give you?</b></td>
</tr>
</table>

The [Adventurer's guide](docs/GUIDE.md) walks through all of it, from the first card to the last rest.

## Who can sit down

Both editions, the rules of 2014 and of 2024, chosen for each hero. From the books by Wizards of the Coast in the 5etools 2.42.0 data:

**43** classes (25 by name) · **367** subclasses · **372** species and lineages · **175** backgrounds · **326** feats · **1,038** spells · every item · multiclassing · companions, familiars and Wild Shape · sidekicks · blessings, charms and dark gifts · lycanthropes and vampires

The World of Warcraft books and the playtest Mystic are in it, marked with their book. Books by other publishers aren't.

**Not in it yet:** life stories and name lists to roll on, a crafting and downtime calculator, vehicles of your own, and demonic boons that count on the sheet. The Grimoire can show all of them. [TODO.md](TODO.md) keeps the list.

## The oath

A builder that gets a rule wrong is worse than none. So this one is sworn to three things:

1. **No rule from memory.** Names, texts, tables and numbers come from the data. A rule that exists only as prose is written by hand and quotes the exact sentence it carries out. If the quote isn't in the book, the build stops.
2. **Nothing skipped in silence.** Every entry in scope has a status, and sentences that sound permanent are tracked until a rule or a reason accounts for them.
3. **Checked again and again.** 1,245 hand-written rules with 1,907 quotes, 4,567 entries and 5,479 magic items on the ledger, and more than 580 automatic tests, among them heroes worked out by hand. On top of that come click-throughs of the screens, and players who tap around at random until something breaks.

The oath doesn't make it perfect. Known gaps stand openly in [TODO.md](TODO.md), and [reporting a wrong rule](CONTRIBUTING.md#you-found-a-wrong-rule) is the most useful thing anybody can do.

## Forge it yourself

This repository holds the program but **no rulebook and no finished exe**. The exe carries the full rules text, which isn't ours to hand out. You need:

- Windows 11
- [Node.js 26](https://nodejs.org) and the [.NET SDK 10](https://dotnet.microsoft.com/download)
- the `data` folder of the 5etools 2.42.0 release, laid into `rules-dev/data`
- the two empty character sheets that Wizards of the Coast gives away, laid into `rules-dev/sheets` (`tools/rulesdata.ts` has the addresses)

```powershell
npm install
npm run build
```

The result is `dist\Deck of Heroes.exe`. Put it into a folder of its own and double-click it. Nothing gets installed, and your heroes are saved beside it.

To work on it, `npm run dev` opens the interface on http://localhost:5317 and `npm test` runs the tests.

<details>
<summary><b>How it is built</b></summary>

```mermaid
flowchart LR
    D[(5etools data<br>2.42.0)] --> L[Loader<br>copies, versions, variants]
    L --> E{{Rules engine<br>pure TypeScript}}
    R[Hand-written rules<br>each with its quote] --> E
    H([Saved hero<br>decisions only]) --> E
    E --> S[Finished sheet<br>and open choices]
    S --> U[Svelte interface]
    U --> H
    U --> X[[One Windows exe<br>C# and WebView2]]
    A[Audit] -. checks every quote .-> R
```

Only decisions are saved, and everything else is worked out from them each time. That is why undo works everywhere and a repaired rule also repairs heroes made long ago.

| Folder | What lives there |
|---|---|
| `engine/` | The rules: loader, calculation, hand-written rules, the ledger |
| `ui/` | The interface: table, cards, sheet, play mode, dice, Grimoire |
| `app/` | The Windows program around it |
| `art/` | Where every picture comes from |
| `tools/` | Build, audit, click-throughs and picture making |
| `tests/` | Rules, whole heroes, sweeps, and the real exe |

[AGENTS.md](AGENTS.md) goes into every corner.
</details>

## Credits and small print

The pictures are by Arthur Rackham, Howard Pyle, N. C. Wyeth, Gustave Doré, John William Waterhouse and many others. They are in the public domain or free to use, and each one is named in [art/CREDITS.md](art/CREDITS.md), with the fonts, textures and dice drawings.

Deck of Heroes is an unofficial fan project. It isn't affiliated with, sponsored or endorsed by Wizards of the Coast. Dungeons & Dragons and its rules, names and settings belong to them. What belongs to whom stands in [NOTICE.md](NOTICE.md).

<p align="center"><i>May your twenties be natural and your ones forgotten.</i></p>
