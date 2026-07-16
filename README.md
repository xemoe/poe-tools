# poe2-filters-xemoe

A customized [NeverSink](https://www.filterblade.xyz/?game=Poe2) loot filter for **Path of Exile 2**, plus the tooling built to answer the two questions that keep coming up about it: *what does this filter actually do to my drops?* and *did that FilterBlade re-download just silently drop one of my customizations?*

The repo has two halves, and they are deliberately independent:

| | What it is | What it needs |
|---|---|---|
| **`poe2/0.5/`** | The deliverable: one `.filter` file + its alert sounds. | Nothing. Copy it into the game folder. |
| **`tools/` + `src/`** | Read-only inspection tooling for filters. | Nothing to *run*. npm only to *develop*. |

Nothing in this repo ever writes to a `.filter`. FilterBlade regenerates that file wholesale and it is your live game config — a tool that wrote to it could destroy work irrecoverably. Every tool here reads and reports; deploying stays a human action.

---

## The filter

`poe2/0.5/POE2_0_0_5.filter` — NeverSink's `5-UBER STRICT` tier, customized on FilterBlade and downloaded. 5172 lines, CRLF, machine-generated.

One folder per game patch (`poe2/0.5/`, later `0.6/`, …). Work in the newest one.

**`poe2/0.5/` is staging.** The game loads from `C:\Users\User\Documents\My Games\Path of Exile 2\`. Editing `poe2/0.5/` has zero in-game effect until you copy it there.

### Deploy

1. Copy `poe2/0.5/POE2_0_0_5.filter` into `…\My Games\Path of Exile 2\`. No build step — the game reads it verbatim.
2. Copy the **7 referenced `.mp3`s** into that same folder. Sounds resolve relative to the loaded `.filter`, and a `CustomAlertSound` whose file is absent is *silent, not an error* — PoE2 does not warn you. `poe2/0.5/ReadMe.txt` is the authoritative list.
3. In-game: `Escape → Options → UI → scroll down → select the filter`. Re-select to reload after any edit; there is no reload hotkey.

To confirm a deploy landed, `Get-FileHash` both copies and compare them. Nothing outside the game can verify a filter is live — only a human re-selecting it in the client.

The game folder also holds credentials, hideouts, and other people's filters. Only ever write `POE2_0_0_5.filter` and its mp3s into it.

### FilterBlade is the source of truth

Customizations are made on FilterBlade.xyz and re-downloaded. **Any re-download replaces this file wholesale** and destroys local hand edits — including anything placed in the file's own "OVERRIDE AREA".

So: prefer changing the setting on FilterBlade over patching the file locally. If you do hand-edit, record it in [`docs/local-customizations.md`](docs/local-customizations.md) so it can be re-applied or, better, entered into FilterBlade where it becomes permanent.

`docs/filter-dsl.md` is the syntax reference. Read it before touching conditions, colors, or sounds. A few things that bite:

- **First-match-wins.** A rule placed below a broader one never fires.
- **Two mid-file `Hide` catch-alls swallow endgame gear.** A "show this endgame base" rule below them is dead code — the most common reason a custom rule does nothing.
- **Never append at EOF.** The tail of the file has a zero-condition `Show` that matches everything.
- **Disabled blocks are `#`-prefixed on every line** (1541 lines of them). Most greps land inside one. Re-enable whole blocks or nothing.
- **Never let git normalize line endings.** The file is CRLF and `.gitattributes` pins it `-text`. A formatter, `dos2unix`, or a retabbing editor rewrites all 5172 lines and breaks the hash-compare against the deployed copy.
- **Preserve the `$type->` / `$tier->` / `!style` tags** on any block you touch. The game ignores them; they are FilterBlade's identity keys, and the tooling here diffs on them.

Commit before and after any edit. Git is the only undo, and a diff against `HEAD` is the only way to see what a re-download actually changed.

---

## The tools

### Compare two filters — `tools/filter-compare.html`

Double-click it. Drag a `.filter` into each drop zone. It tells you how the two filters differ *in what they do to items*, not in their bytes — which item classes one shows and the other hides, where the sounds and colors diverge, which rules moved.

Everything runs locally in the page. Nothing is uploaded, nothing on disk is touched.

It works on a bare machine with nothing installed, and that constraint is load-bearing. TypeScript compiles to ES modules, and `type="module"` dies on `file://` — so the engine ships as `tools/engine.bundle.js`, a **committed** classic-script IIFE. Never point the HTML at `src/`, never make the pages load modules, never delete the committed bundle.

### Survive a FilterBlade update — `npm run update`

```
npm run update -- <path-to-new-export.filter> [--all]
```

The report a plain diff cannot give you. A FilterBlade export is NeverSink's base *fused with* your customizations, so a two-way diff (current vs. new) tells you the bytes changed and nothing about **why**. The third file — the stock, unmodified NeverSink base for the same tier, kept in `poe2/0.5/neversink/` — is what turns "changed" into "yours" or "theirs":

```
MY CUSTOMIZATIONS, OLD  = current vs stock
MY CUSTOMIZATIONS, NEW  = export  vs stock
AT RISK                 = in OLD, not in NEW      ← the headline
NEVERSINK'S CHANGES     = current vs export, minus yours
```

It compares one *facet* at a time — presence, Show/Hide, enabled, style, sound, visuals, conditions — so it can say "your custom sound on this rule is gone, but your Show→Hide flip survived" instead of collapsing both into a useless "this rule changed".

It does not guess. The stock bases are a fixed NeverSink version while exports carry a build stamp, so "differs from stock" also picks up NeverSink's own economy re-tiering. The report attributes only the facets re-tiering provably cannot produce, and refuses to attribute condition deltas at all — those land in an `UNATTRIBUTABLE` section that says so plainly.

**The update workflow:** commit first → drop the new export over the old file → `npm run update` and `git diff` to see what changed and whether anything of yours was lost.

---

## Development

Three dependencies: `typescript`, `vitest`, `esbuild`.

```bash
npm install
npm test              # the vitest suite; goldens read the real filter from disk
npm run typecheck     # tsc --noEmit, strict
npm run build         # rebuild tools/engine.bundle.js
npm run verify:bundle # fails if the committed bundle is stale
```

**Edited `src/engine/*.ts`? Run `npm run build` and commit the bundle too** — otherwise the page a user double-clicks runs stale code. `npm run verify:bundle` is what catches that.

### Layout

```
poe2/0.5/
  POE2_0_0_5.filter        the filter
  ReadMe.txt               authoritative sound manifest (7 mp3s)
  *.mp3                    alert sounds
  neversink/               the 7 stock NeverSink tiers, unmodified — reference data
src/engine/                parser, item-set, evaluator, comparator, rule diff
src/cli/update.ts          the three-way update report (pure; scripts/update.mjs owns process)
tests/engine/              the suite
tools/filter-compare.html  the app — double-click to run
tools/tests.html           smoke test of the shipped bundle in a real browser
tools/engine.bundle.js     generated + committed. Never hand-edit.
```

### There is no toolchain for the filter itself

No build, no lint, no CI, no validator. **PoE2 loading the file is the only thing that validates filter syntax.** The npm toolchain exists for `src/` and `tests/` only. Keeping that line clean is what keeps the browser tool double-clickable.

Tests that need a modified filter build the variant **in memory**. Never on disk.
</content>
</invoke>
