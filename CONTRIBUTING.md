# House rules

Good to have you at the table. Here is how to help.

## You found a wrong rule

That is the most useful thing you can bring. Open an issue with **A rule is wrong** and say:

1. the hero: edition, class, level, and what they wear or chose
2. what the sheet says
3. what it should say, with the book and page

Please name the page instead of copying it. One sentence is plenty.

## Something broke

Open an issue with **Something broke**. If a note stands where a page should be, it has a button that copies what went wrong. Leave out anything from your hero's story that you don't want strangers to read.

## You want to build something

1. Set up the project as the [README](README.md#forge-it-yourself) says.
2. Read [AGENTS.md](AGENTS.md). It explains every corner of the code.
3. Make your change, then run what fits:

```powershell
npm run check
```

```powershell
npm test
```

```powershell
npm run audit
```

If you changed a screen, run its click-through from `tools/` as well.

### The oath for rules

- **No rule from memory.** Quote the exact sentence it carries out. The audit looks it up.
- **Nothing skipped in silence.** If something can't be done, say so where a reader will find it.
- **A number worked out by hand** belongs in the test, at the level where the rule begins and at one below.

### The oath for screens

- One decision and one main button per screen, in words somebody understands who never saw a rulebook.
- Every choice can wait, everything can be undone.
- No fixed colours. Take a variable from `ui/src/places.css`, so it fits in all eight places.
- No official D&D art, no pictures made by AI, no text over pictures.

### Never commit

The rules data (`rules-dev/`), a finished exe (`dist/`), or long passages from the books.
