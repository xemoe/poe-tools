# poe2-filters-xemoe

Customized [NeverSink](https://github.com/NeverSinkDev) loot filters for **Path of Exile 2 and Path of Exile 1**, plus the tooling built to answer the two questions that keep coming up about them: *what does this filter actually do to my drops?* and *did that FilterBlade re-download just silently drop one of my customizations?*

The repo has two halves, and they are deliberately independent:

| | What it is | What it needs |
|---|---|---|
| **`poe2/0.5/`** | The PoE2 deliverable: one `.filter` file + its alert sounds. | Nothing. Copy it into the game folder. |
| **`poe1/3.29/`** | The PoE1 deliverable: one `.filter` file (no sounds — stock uses built-ins). | Nothing. Copy it into the game folder. |
| **`tools/` + `src/`** | Read-only inspection tooling for filters, both games. | Nothing to *run*. npm only to *develop*. |

Nothing in this repo ever writes to a `.filter`. FilterBlade regenerates those files wholesale and they are your live game config — a tool that wrote to one could destroy work irrecoverably. Every tool here reads and reports; deploying stays a human action.

---

## The filters

**PoE2** — `poe2/0.5/POE2_0_0_5.filter`: NeverSink's `5-UBER STRICT` tier, customized on FilterBlade and downloaded. 5172 lines, CRLF, machine-generated.

**PoE1** — `poe1/3.29/POE1_3_29.filter`: currently a byte-identical copy of stock NeverSink `5-UBER-STRICT` v8.20.0b — a starting point that has **not yet been through FilterBlade** (`?game=Poe1`). 10704 lines, CRLF.

One folder per game patch (`poe2/0.5/`, `poe1/3.29/`, later ones alongside). Work in the newest one. Each folder also carries `neversink/` — that game's 7 stock tiers, unmodified, the reference data the update report diffs against.

**PoE2 1.0** — `poe2/1.0/neversink/` holds NeverSink's 7 stock tiers for PoE2 1.0 (filter VERSION `1.0.1a`), staged ahead of the deliverable. The tools already read 1.0 filters (every line parses; compare and economy review work), and `npm run update` diffs a 1.0 export against the 1.0 stock. `poe2/1.0/` gets its own `POE2_1_0.filter` once you download your customized 1.0 filter from FilterBlade.

**The patch folders are staging.** The games load from `…\My Games\Path of Exile 2\` and `…\My Games\Path of Exile\` respectively. Editing the repo has zero in-game effect until you copy the file there.

### Deploy

1. Copy the filter into its game's folder — `Path of Exile 2` for the PoE2 filter, `Path of Exile` for the PoE1 one. No build step; the game reads it verbatim.
2. **PoE2 only:** copy the 7 referenced `.mp3`s into that same folder. Sounds resolve relative to the loaded `.filter`, and a `CustomAlertSound` whose file is absent is *silent, not an error* — the game does not warn you. `poe2/0.5/ReadMe.txt` is the authoritative list. (The PoE1 filter references no sound files at all.)
3. In-game: `Escape → Options → UI → scroll down → select the filter`. Re-select to reload after any edit; there is no reload hotkey.

To confirm a deploy landed, `Get-FileHash` both copies and compare them. Nothing outside the game can verify a filter is live — only a human re-selecting it in the client.

The game folders also hold credentials, hideouts, and other people's filters. Only ever write this repo's filter and its mp3s into them.

### FilterBlade is the source of truth

Customizations are made on FilterBlade.xyz and re-downloaded. **Any re-download replaces the file wholesale** and destroys local hand edits — including anything placed in the file's own "OVERRIDE AREA".

So: prefer changing the setting on FilterBlade over patching the file locally. If you do hand-edit, record it in that game's [`docs/local-customizations-poe2.md`](docs/local-customizations-poe2.md) / [`docs/local-customizations-poe1.md`](docs/local-customizations-poe1.md) so it can be re-applied or, better, entered into FilterBlade where it becomes permanent.

[`docs/filter-dsl-poe2.md`](docs/filter-dsl-poe2.md) and [`docs/filter-dsl-poe1.md`](docs/filter-dsl-poe1.md) are the syntax references. Read the right one before touching conditions, colors, or sounds. A few things that bite:

- **First-match-wins.** A rule placed below a broader one never fires. (`Continue` is the only fall-through.)
- **The keyword sets differ per game.** `WaystoneTier` is PoE2; `MapTier` is PoE1; each client *rejects* the other game's keywords. The tools here parse both — tool acceptance is not client acceptance.
- **Two mid-file `Hide` catch-alls swallow endgame gear in the PoE2 file.** A "show this endgame base" rule below them is dead code — the most common reason a custom rule does nothing. (The PoE1 file's equivalents have not been mapped yet — derive before inserting.)
- **Never append at EOF.** Both files end with a zero-condition `Show` that matches everything.
- **Disabled blocks are `#`-prefixed on every line.** Most greps land inside one. Re-enable whole blocks or nothing.
- **Never let git normalize line endings.** Both filters are CRLF and `.gitattributes` pins `*.filter -text`. A formatter, `dos2unix`, or a retabbing editor rewrites every line and breaks the hash-compare against the deployed copy.
- **Preserve the `$type->` / `$tier->` / `!style` tags** on any block you touch. The game ignores them; they are FilterBlade's identity keys, and the tooling here diffs on them.

Commit before and after any edit. Git is the only undo, and a diff against `HEAD` is the only way to see what a re-download actually changed.

---

## The tools

### Compare two filters — `tools/filter-compare.html`

Double-click it. Drag a `.filter` into each drop zone — either game; each zone shows which game its file's header claims, and comparing across games raises a warning (but still runs). It tells you how the two filters differ *in what they do to items*, not in their bytes — which item classes one shows and the other hides, where the sounds and colors diverge, which rules moved.

Everything runs locally in the page. Nothing is uploaded, nothing on disk is touched.

It works on a bare machine with nothing installed, and that constraint is load-bearing. TypeScript compiles to ES modules, and `type="module"` dies on `file://` — so the engine ships as `tools/engine.bundle.js`, a **committed** classic-script IIFE. Never point the HTML at `src/`, never make the pages load modules, never delete the committed bundle.

### Review a filter against the economy — `tools/economy-review.html`

Double-click it. Drop **one** filter — either game — and every priced item from that game's poe.ninja snapshot is evaluated against it: a sortable, searchable table of verdicts (shown / hidden / uncertain), the rule that decided each one, the in-game styling, and the market value. Sort by value and filter to **Hidden** to see what the filter is throwing away — the headline tile totals it.

The prices are a **committed snapshot**, not a live feed — poe.ninja sends no CORS headers, so no browser page can call it. Refreshing the data is the one command in this repo that touches the network:

```
npm run economy [-- --game poe1|poe2 [--league "<name>"]]
```

It fetches the current challenge league for each game (override with `--league`), collapses market variants a filter cannot distinguish (keeping the most valuable representative, tagged "×N variants"), and rewrites `tools/economy.<game>.js` — classic-script data files the page loads next to the bundles. The browser page itself still makes **zero network requests**. Verdicts stay honest: an item whose fate hinges on something the engine cannot know (mods, influence, ambiguous class) reports *uncertain* with the reason, never a guess.

Run it again at league start (e.g. PoE1 3.29 on July 24, 2026) once poe.ninja has data for the new league, and commit the refreshed data files.

### Survive a FilterBlade update — `npm run update`

```
npm run update -- <path-to-new-export.filter> [--game poe1|poe2] [--all]
```

The game is read off the export's own header banner (`--game` overrides), and selects which side of the repo is "current". The report a plain diff cannot give you: a FilterBlade export is NeverSink's base *fused with* your customizations, so a two-way diff (current vs. new) tells you the bytes changed and nothing about **why**. The third file — the stock, unmodified NeverSink base for the same tier, kept in each game's `neversink/` — is what turns "changed" into "yours" or "theirs":

```
MY CUSTOMIZATIONS, OLD  = current vs stock
MY CUSTOMIZATIONS, NEW  = export  vs stock
AT RISK                 = in OLD, not in NEW      ← the headline
NEVERSINK'S CHANGES     = current vs export, minus yours
```

It compares one *facet* at a time — presence, Show/Hide, enabled, style, sound, visuals, conditions — so it can say "your custom sound on this rule is gone, but your Show→Hide flip survived" instead of collapsing both into a useless "this rule changed".

Each side is diffed against the stock of **its own NeverSink release**: every `<game>/<patch>/neversink/` folder is searched, and a filter whose `# VERSION:` is `1.0.0a.<build>` gets the `1.0.0a` stock while a `0.10.3.<build>` one gets `0.10.3`. That is what makes a cross-release update (0.10.3 → 1.0.0a) honest — one shared stock would bill every new 1.0 rule to you as a "customization". When no folder holds the export's release, the report prints a `STOCK VERSION MISMATCH` warning instead of pretending.

It does not guess. The stock bases are a fixed NeverSink version while exports carry a build stamp, so "differs from stock" also picks up NeverSink's own economy re-tiering. The report attributes only the facets re-tiering provably cannot produce, and refuses to attribute condition deltas at all — those land in an `UNATTRIBUTABLE` section that says so plainly.

(Since the PoE1 filter is still pristine stock, its report currently derives zero customizations — the first real FilterBlade export will show everything as NEW and nothing AT RISK.)

**The update workflow:** commit first → drop the new export over the old file → `npm run update` and `git diff` to see what changed and whether anything of yours was lost.

---

## Development

Three dependencies: `typescript`, `vitest`, `esbuild`.

```bash
npm install
npm test              # the vitest suite; goldens read BOTH real filters from disk
npm run typecheck     # tsc --noEmit, strict
npm run build         # rebuild the committed tools/ bundles + CSS
npm run verify:bundle # fails if any committed bundle is stale
npm run economy       # refresh tools/economy.<game>.js from poe.ninja (network!)
```

**Edited `src/engine/*.ts`? Run `npm run build` and commit the bundle too** — otherwise the page a user double-clicks runs stale code. `npm run verify:bundle` is what catches that.

### Layout

```
poe2/0.5/
  POE2_0_0_5.filter        the PoE2 filter (customized FilterBlade export)
  ReadMe.txt               authoritative sound manifest (7 mp3s)
  *.mp3                    alert sounds
  neversink/               the 7 stock NeverSink PoE2 tiers — reference data (LF, as upstream)
poe2/1.0/
  neversink/               NeverSink 1.0.1a stock tiers for PoE2 1.0 (LF, as upstream) — staged;
                           the deliverable stays in poe2/0.5/ until its 1.0 FilterBlade export lands
poe1/3.29/
  POE1_3_29.filter         the PoE1 filter (stock copy, pre-FilterBlade)
  ReadMe.txt               deploy notes; no sounds needed yet
  neversink/               the 7 stock NeverSink PoE1 tiers — reference data (CRLF, as upstream)
src/engine/                parser, item-set, evaluator, comparator, rule diff, game detection,
                           economy mapping (poe.ninja line -> evaluable item)
src/ui/                    the filter-compare page (React + shadcn/ui)
src/ui/economy/            the economy-review page (React + react-data-table-component)
src/cli/update.ts          the three-way update report (pure; scripts/update.mjs owns process)
src/cli/economy.ts         the poe.ninja snapshot fetcher (pure; scripts/economy.mjs owns process)
tests/                     the suite — engine + CLI + per-game goldens
tools/filter-compare.html  compare two filters — double-click to run
tools/economy-review.html  review one filter against the economy — double-click to run
tools/tests.html           smoke test of the shipped engine bundle in a real browser (one section per game)
tools/*.bundle.js          generated + committed (engine, app, economy). Never hand-edit.
tools/app.css              generated + committed (Tailwind). Never hand-edit.
tools/economy.<game>.js    generated + committed poe.ninja price snapshots (npm run economy)
```

The stock dirs' line endings differ on purpose — each matches its upstream NeverSink repo byte-for-byte, which is what keeps hash-identity with upstream releases meaningful.

### There is no toolchain for the filters themselves

No build, no lint, no CI, no validator. **The game client loading the file is the only thing that validates filter syntax.** The npm toolchain exists for `src/` and `tests/` only. Keeping that line clean is what keeps the browser tool double-clickable.

Tests that need a modified filter build the variant **in memory**. Never on disk.

---

## Credits

Everything here builds on other people's work:

- **[NeverSink](https://github.com/NeverSinkDev)** — both filters are his: [NeverSink-Filter](https://github.com/NeverSinkDev/NeverSink-Filter) for PoE1 and [NeverSink-Filter-for-PoE2](https://github.com/NeverSinkDev/NeverSink-Filter-for-PoE2) for PoE2. The stock tiers in each `neversink/` dir are unmodified copies of those releases.
- **[FilterBlade](https://www.filterblade.xyz)** — the filter editor by NeverSink and the FilterBlade team, where all customization actually happens. This repo just version-controls its exports and reports on them.
- **[poe.ninja](https://poe.ninja)** — the economy data behind `economy-review`. The committed `tools/economy.<game>.js` snapshots are fetched from its API by `npm run economy`.

This repo is not affiliated with any of them. If the filters are useful to you, consider supporting NeverSink and FilterBlade directly.
