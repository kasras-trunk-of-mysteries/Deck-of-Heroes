# Deck of Heroes

A D&D 5e character builder for Windows. One file to double-click, no installation. You build a hero by choosing cards at a candle-lit table.

## Using it

1. Put `Deck of Heroes.exe` in a folder of its own and double-click it.
2. The first start downloads the rulebooks (48 MB), once. Afterwards it works without the internet.
3. Choose "New hero".

Beside the exe a folder called `Deck of Heroes Data` appears:

- `characters` holds one file per hero, saved after every change. Copy these files to back up or share heroes. Heroes you remove are moved to `characters\removed`.
- `rules` holds the downloaded rulebooks. If you delete it, it is fetched again.

If Windows shows "Windows protected your PC", click *More info*, then *Run anyway*. That appears because the program isn't signed with a paid certificate.

No internet on the PC? Put `5etools-v2.42.0.zip` from the [5etools release page](https://github.com/5etools-mirror-3/5etools-src/releases/tag/v2.42.0) beside the exe before the first start.

## What it can build so far

2024 Player's Handbook: the Fighter from level 1 to 20 with all four subclasses, every species, background and feat, and the book's spells and equipment. All other classes and the 2014 rules are in the download, but lie face down until each of their rules has been read and tested. See [TODO.md](TODO.md).

## Building it

Needs Node.js 26 and the .NET SDK 10.

```
npm install
npm run build
```

The result is `dist\Deck of Heroes.exe`. Development, tests and how the code is laid out: [AGENTS.md](AGENTS.md).

## Private use

The exe carries no book text; that arrives with the download. The text belongs to Wizards of the Coast, so keep the program within your own table. Pictures are in the public domain, listed in [art/CREDITS.md](art/CREDITS.md).
