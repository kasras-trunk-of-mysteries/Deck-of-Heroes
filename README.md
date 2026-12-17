# Character Builder

A local D&D 5e character builder that runs in your browser and reads its game data straight from the
[5etools source repository](https://github.com/5etools-mirror-3/5etools-src). It covers every official
book in that data: 2014 and 2024 rules, mixed freely on one character.

For personal use at your own table. Nothing is hosted online; the app and data run on your computer.

## Start

You need `git`, `python3` and a web browser.

```bash
./run.sh
```

The first run downloads the 5etools data (about 190 MB; images and audio are skipped) into
`5etools-src/` next to this file, then opens `http://127.0.0.1:5050/charbuilder.html`.
Press Ctrl+C in the terminal to stop.

| Command | What it does |
|---|---|
| `./run.sh` | Start the app |
| `./run.sh --update` | Pull the newest 5etools data, then start |
| `./run.sh --port 5051` | Use another port |
| `./run.sh --no-browser` | Don't open a browser window |
| `./run.sh --dev` | Also serve the test pages |

On Windows use `run.bat` (needs Git for Windows and Python 3).

The full 5etools site is also served at `http://127.0.0.1:5050/index.html`. Links inside feature
text (spells, conditions, rules) open there.

## Where characters are saved

Characters are saved automatically in the browser's storage for `127.0.0.1:5050`.

- They stay there between sessions, but they belong to that browser and that port. If you change the
  port or the browser, you will not see them.
- Use **Export** (top bar) or **Characters → Export all** for backups, and **Import JSON** to load them
  back or move them to another computer.

## What it does

| Area | Automated |
|---|---|
| Ability scores | Point buy, standard array, 4d6 rolls, manual. Bonuses from species, background, feats, ASIs, capstones and magic items, each with its source |
| Species | All official species, subraces and lineages (e.g. Elf — Drow Lineage), size choice, traits, spells, resistances, senses. Optional Tasha's "Customizing Your Origin" |
| Background | 2014 and 2024 backgrounds, 2024 ability score choices (+2/+1 or +1/+1/+1), origin feats with their own choices |
| Classes | All official classes and subclasses, levels 1 to 20, multiclassing with requirement checks, the right saves and proficiencies for first class vs. multiclass, optional (Tasha's) class features |
| Choices | Skills, expertise, tools, languages, fighting styles, invocations, metamagic, maneuvers, infusions, pact boons, divine/primal orders, subclass options, weapon mastery, ASI or feat, epic boons |
| Feats | Prerequisites checked (can be overridden), versions such as Magic Initiate per class, nested choices, extra DM-granted feat slots |
| Spells | Cantrips, known, prepared and spellbook counts per class; multiclass and pact slots; subclass always-prepared and expanded lists; Mystic Arcanum; spells from species and feats with uses per day |
| Combat numbers | AC (armor, shields, Unarmored Defense, natural armor, magic items, Defense style), HP (fixed or rolled, Tough, Dwarven Toughness, Draconic Resilience), initiative, speed, saves, skills, passives, weapon attacks with mastery, spell DC and attack |
| Equipment | Search all items, starting equipment packages, equip and attune (max 3 warned), weight and carry capacity, currency |
| Level up | "Level up" adds a level; new choices are flagged on the page and counted in the left menu |
| Sheet | One-page printable sheet plus full feature text. Print or Save as PDF from the browser |

Anything whose rules exist only as prose in the data, and is not in the hand-coded list, is shown as
text. Use **Manual & notes** for those (extra proficiencies, AC/HP/speed/save bonuses, resistances).

## Content filter

Only official content is loaded. Unearthed Arcana playtest material and partnered third-party books are
excluded. Under **Sources & rules** you can switch off individual books, Universes Beyond crossovers and
free web supplements, hide 2014 versions that were reprinted in 2024, and allow options whose
prerequisites are not met.

## Licence and content

The app code here is yours. It runs the 5etools site code, which is MIT licensed. The game text in the
5etools data comes from the published D&D books (Wizards of the Coast), so keep this for private use
and don't publish the data or a hosted copy.
