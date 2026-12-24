# Agent Instructions

Customization of **NeverSink loot filters for BOTH Path of Exile games**, plus read-only tooling.
The deliverable per game is one `.filter` text file (+ its `.mp3` alert sounds, if any).
`tools/` is a separate, read-only browser app for comparing two filters — nothing in this
repo ever writes to a `.filter`.

## The two games

| | PoE2 | PoE1 |
|---|---|---|
| Current filter | `poe2/0.5/POE2_0_0_5.filter` (5172 lines) | `poe1/3.29/POE1_3_29.filter` (10704 lines) |
| Status | Customized FilterBlade export | **Pristine stock** NeverSink 5-UBER-STRICT v8.20.0b — never FilterBlade'd |
| Sounds | 7 referenced mp3s in `poe2/0.5/` | **None** — stock uses built-in `PlayAlertSound` only |
| Deploys to | `C:\Users\User\Documents\My Games\Path of Exile 2\` | `C:\Users\User\Documents\My Games\Path of Exile\` |
| FilterBlade | `FilterBlade.xyz?game=Poe2` | `FilterBlade.xyz?game=Poe1` |
| Syntax reference | `docs/filter-dsl-poe2.md` | `docs/filter-dsl-poe1.md` |
| Hand-edit log | `docs/local-customizations-poe2.md` | `docs/local-customizations-poe1.md` |

Both are CRLF, no BOM. Each `<game>/<patch>/` folder also holds `neversink/` — the 7 stock
NeverSink tiers for that game, unmodified, read-only reference data for `npm run update`.
One folder per game patch (`poe2/0.5/`, `poe1/3.29`, later ones alongside). Work in the
newest; never edit an older one. The patch folders are **staging** — editing them has
**zero** in-game effect until copied to the game folder above.

**`poe2/1.0/` has no FilterBlade deliverable yet**: its `neversink/` holds NeverSink 1.0.3
(PoE2 1.0) byte-for-byte (1.0.1a from 2026-12-17, 1.0.0a before). The PoE2 deliverable stays
`poe2/0.5/POE2_0_0_5.filter` until the user's own FilterBlade 1.0 export is dropped in as
`poe2/1.0/POE2_1_0.filter` (then move `GAME_CONFIGS.poe2` in `src/cli/update.ts` and the
goldens' `REAL_FILTER_PATH` with it — `tests/cli/update-repo-layout.test.ts` fails until
both point at the same existing file, for either game). Never fabricate that file from stock.
Alongside it, at the user's request, sit six stock tiers with custom sounds:
`poe2/1.0/POE2_1_0_REGULAR.filter`, `…_SEMI-STRICT`, `…_STRICT`, `…_VERY-STRICT`,
`…_UBER-STRICT` and `…_UBER-PLUS-STRICT` (from stock `1-REGULAR` … `6-UBER-PLUS-STRICT`; no
`0-SOFT`). Each has only its `PlayAlertSound` lines swapped in place for `CustomAlertSound`
(ids 1–6 → the six numbered mp3s in the same folder). They are deployable but are **not** the
deliverable, and no config or golden reads them. Re-import new stock → regenerate all six. As of
2026-12-24 only `…_UBER-STRICT` and `…_UBER-PLUS-STRICT` are built from the 1.0.3 stock (the
user asked for just those two); the other four are still 1.0.1a builds. Their mapping, diff
check and regeneration recipe are in `docs/local-customizations-poe2.md`.

## Shared layout

| Path | Role |
|------|------|
| `custom-sounds/` | The user's own alert mp3s, named by NeverSink sound id (`1maybevaluable` … `6veryvaluable`). This is the source set: copy from here into any patch folder whose filter references them (as `poe2/1.0/` does). Keep it, and never delete or rename these files. |
| `tools/filter-compare.html` | Compare two filters (either game; auto-detects, warns cross-game). Double-click. Thin shell: theme bootstrap + `#root` + the two script tags. |
| `tools/economy-review.html` | Evaluate ONE filter (either game) against that game's poe.ninja price snapshot; data table of verdicts + values. Double-click. Loads engine → the two `economy.<game>.js` data files → `economy.bundle.js`, in that order. |
| `tools/tests.html` | Smoke test of the *shipped engine bundle* in a real browser. One acceptance section per game. Not the suite. |
| `tools/engine.bundle.js` | **Generated + committed.** The engine (global `FC`). Loaded FIRST. Never hand-edit. |
| `tools/app.bundle.js` | **Generated + committed.** The React + shadcn/ui compare page, minified IIFE. Reads the global `FC`. Never hand-edit. |
| `tools/economy.bundle.js` | **Generated + committed.** The economy-review page (React + react-data-table-component), minified IIFE. Reads `FC` + `FC_ECONOMY`. Never hand-edit. |
| `tools/economy.poe1.js`, `tools/economy.poe2.js` | **Generated + committed DATA** (`npm run economy` — the repo's ONLY networked command). poe.ninja price snapshots as classic scripts defining `FC_ECONOMY.<game>`. `verify:bundle` does NOT check them (no "fresh" without refetching). Never hand-edit. |
| `tools/app.css` | **Generated + committed.** Compiled Tailwind v4 CSS, shared by both pages (includes react-data-table-component's structural CSS). Never hand-edit. |
| `src/engine/*.ts` | The engine: parser, item-set, evaluator, comparator, rule diff, game detection, economy mapping (`economy.ts`: poe.ninja line → evaluable Item/Context; Normal rarity pins `HasExplicitMod` false — a game rule, not a guess). |
| `src/ui/*.tsx` | The compare page: React app + shadcn/ui components (`src/ui/components/ui/`, managed by `npx shadcn add`). Tokens in `src/ui/app.css`. |
| `src/ui/economy/*.tsx` | The economy-review page. Reuses the compare page's components (DropZone, OutcomeChip, ThemeToggle) + `react-data-table-component` themed via CSS-variable references (both themes from one theme object). |
| `src/cli/update.ts` | The three-way FilterBlade update report (per-game via `GAME_CONFIGS` + `--game`/auto-detect). |
| `src/cli/economy.ts` | The poe.ninja snapshot fetcher (per-game bucket lists + curated class hints in `GAME_APIS`; pure normalize/dedupe/render functions, `scripts/economy.mjs` owns process/network/writes). poe.ninja sends NO CORS headers — that is WHY this is a CLI and the browser loads committed snapshots. |
| `tests/**/*.test.ts` | The suite: 324 tests (vitest). Goldens read BOTH real filters from disk. Economy tests use in-memory fixtures — never the committed data files (those regenerate). |
| `.github/workflows/pages.yml` | Deploys `tools/` to GitHub Pages (`https://xemoe.github.io/poe-tools/`; tools/ is the site root, economy-review doubles as `index.html`) on pushes to main that touch `tools/`. **No build** — the committed artifacts ARE the site; the workflow's `verify:bundle` step only guards against deploying a stale one. |

## Deploy (either game)

1. Copy the filter from its patch folder → its game folder from the table (verbatim; no build step).
2. Every referenced `.mp3` must sit in **that same folder** — sounds resolve relative to the loaded `.filter`. (PoE1 currently references none.)
3. In-game: `Escape → Options → UI → scroll down → select the filter`. Re-select to reload after any edit.

- Confirm a deploy landed: `Get-FileHash` both copies, compare. Do not hardcode a hash.
- The game folders also hold credentials, hideouts, and other people's filters. **Only ever write this repo's filter + its mp3s into them.** Never mirror, sync, or bulk-delete either. Note `Path of Exile` vs `Path of Exile 2` — one word apart; check which one you are writing into.
- There is no reload hotkey and no CLI. **Never claim a change is "live" or "verified in-game"** — only a human re-selecting the filter can confirm that.

## FilterBlade is the source of truth — hand edits are temporary

The user customizes on FilterBlade (per-game URLs above) and **re-downloads**. Any re-download or auto-update replaces that file wholesale and destroys local edits — including rules placed in the "OVERRIDE AREA".

- Before hand-editing, say so, and record the change in that game's `docs/local-customizations-<game>.md`.
- Prefer telling the user *what to change on FilterBlade* over silently patching the file, unless they ask for a local edit.
- Neither file has a "do not edit" banner. Do not fabricate or quote one.
- Preserve the `$type->` / `$tier->` / `!style` tags on any block you touch — FilterBlade's identity keys. The game ignores them; stripping them destroys round-tripping, diffing, and the update report.
- `# VERSION:` in each file's header is NeverSink's filter version (`0.10.3.x` PoE2 0.5, `1.0.3` PoE2 1.0 stock, `8.20.0b` PoE1), **not** the game patch. `npm run update` uses it to pick each side's stock (see Tooling). It has nothing to do with the folder names `0.5`/`3.29`. Never hand-edit it to reconcile them.
- **`poe1/3.29/POE1_3_29.filter` is currently byte-identical to its stock tier.** The update report derives zero customizations from it — expected, not a bug. That ends the first time the user runs it through FilterBlade.

## Editing rules

Commit before and after any edit to a `.filter` — git is the only undo. A diff against `HEAD` is also the only way to see what a FilterBlade re-download actually changed.

- **Never let git normalize a `.filter`'s line endings.** Both are CRLF; `.gitattributes` pins `*.filter -text`. No formatter, `dos2unix`, or retabbing editor — any of them rewrite every line and break the hash-compare against the deployed copy. (The stock `neversink/` dirs intentionally differ: PoE2 stock is LF, PoE1 stock CRLF — each matches its upstream repo byte-for-byte. Do not "fix" that.)
- **First-match-wins** in both games' DSLs; `Continue` is the only fall-through.
- **Never append at EOF** — both files end in zero-condition catch-alls; anything after them is dead code.
- **PoE2 insertion points and catch-all line numbers** (L126 override position; the L1912/L2251 endgame `Hide` catch-alls that swallow "show this endgame base" rules placed below them): see `docs/filter-dsl-poe2.md`. **These line numbers are PoE2's** — the PoE1 file's equivalents have never been mapped; derive them from the actual file before inserting, never assume they match.
- **Do not reformat.** Indentation is one tab or nothing in both files. The PoE2 file's 135 column-0 `CustomAlertSound` lines belong to the block *above* them — correct, not a bug. (The PoE1 stock file has zero column-0 body lines.)
- **Disabled blocks are `#`-prefixed on every line.** Most greps land inside one. Re-enable whole blocks or nothing; uncommenting a single line orphans it onto the previous block.
- Read that game's `docs/filter-dsl-<game>.md` before editing conditions, colors, or sounds. PoE1 and PoE2 keyword sets differ — **each game's client rejects the other's keywords** (the repo's tooling parses both; tool acceptance is not client acceptance).

## Sounds

- Syntax: `CustomAlertSound "<file>.mp3" <volume>` — volume is always present. Never drop it.
- PoE2: `3uniques.mp3` (64 active refs; 15 more inside disabled blocks) is the general **"valuable"** alert, not a uniques-only sound.
- An mp3's presence in a folder is never evidence the filter uses it. Grep before assuming.
- `sound3/4/5/7/8.mp3`, `sound2_rag.mp3` and `Voiceline_Little_Princess_JP_072.mp3` in `poe2/0.5/` are unreferenced *here* but **`oMySelf.filter` in the PoE2 game folder uses several**. Do not delete mp3s.
- PoE1 currently has **zero** `CustomAlertSound` lines (pinned by a golden test). If a customization ever adds one, add the mp3 to `poe1/3.29/` and its ReadMe — see `docs/local-customizations-poe1.md`.

## Keep each patch folder a self-contained bundle

`poe2/0.5/` has all 7 referenced mp3s; `poe1/3.29/` needs no files at all. Both deploy cleanly to a fresh machine, and must stay that way. **A `CustomAlertSound` whose file is absent is silent, not an error** — neither client warns. After adding or renaming any sound reference, re-run the check in Tooling below. Never resolve a missing-file mismatch by deleting the reference; add the file.

## Tooling

**There is no toolchain for the `.filter` files themselves.** No build, no lint, no CI, no validator — the game client loading the file is still the only thing that validates filter syntax. Never invent `npm test` / `make` / pre-commit steps *for the patch folders*.

**There IS an npm toolchain for `src/` + `tests/` — for DEVELOPMENT ONLY.** The distinction is the whole point, and breaking it breaks the tool:

- Developing needs npm: `typescript`, `vitest`, `esbuild` for the engine; `react`, `react-dom`, `tailwindcss`, `@tailwindcss/cli`, `radix-ui`, `lucide-react`, `react-data-table-component`, `class-variance-authority`, `clsx`, `tailwind-merge`, `tw-animate-css` for the UI (all devDependencies; shadcn/ui components are vendored source under `src/ui/components/ui/`, added via `npx shadcn@latest add`).
- **Running the browser tools needs nothing installed.** Both pages must keep opening by double-click on a bare machine. That is why `npm run build` produces **four committed artifacts** — `tools/engine.bundle.js`, `tools/app.bundle.js` and `tools/economy.bundle.js` (classic-script IIFEs: TypeScript compiles to ES modules and `type="module"` **dies on `file://`**) and `tools/app.css` (compiled Tailwind, shared by both pages). Script ORDER matters: engine first (defines global `FC`), then on economy-review the `economy.<game>.js` data files (define `FC_ECONOMY`), page bundle LAST. Never point the HTML at `src/`, never make the pages load modules, never delete a committed artifact, no CDN tags.
- Edited `src/engine/*.ts`, `src/ui/*` or `src/ui/app.css`? Run `npm run build` and **commit the artifacts too**, or the page a user double-clicks runs stale code. `npm run verify:bundle` is what catches that.
- **`verify:bundle` says STALE but you changed no source? Suspect `node_modules` first.** After pulling a dependency bump, run `npm ci`: an outdated local toolchain (e.g. Tailwind 4.3.3 installed vs 4.3.5 locked) builds different output than CI's `npm ci` does. Compare installed vs `package-lock.json` versions before touching an artifact — rebuilding from a stale toolchain commits artifacts CI then rejects.
- **CI never runs the suite.** `.github/workflows/pages.yml` runs only `npm ci` + `verify:bundle`; `npm test` and `npm run typecheck` run only locally, on Windows. The CLI builds every repo-relative path with platform `join` (the update report prints `poe2\1.0\neversink\…` here), so tests assert paths with `join(...)` — a hardcoded `/` literal passes on Linux and fails on this machine.
- `src/cli/update.ts` contains two deliberate raw NUL bytes (composite-key separators), so `grep` reports "Binary file matches" and `file` says `data`. Use `grep -a`. They are intentional, not corruption.
- **The browser pages fetch no data — the data comes to THEM.** poe.ninja sends no CORS headers, so `npm run economy` (Node, the repo's only networked command) fetches the price snapshots and commits them as `tools/economy.<game>.js`. Never add a fetch to a page; refresh the snapshot instead. ONE deliberate exception to "zero network": the economy page's item-detail panel shows item art via plain `<img>` tags pointing at `web.poecdn.com` (URLs bundled in the snapshot; browser-cached). No `fetch()`/XHR anywhere; offline, everything but the art still works.
- **`tools/` and `src/` are read-only w.r.t. filters.** They only ever read `.filter` files, never write one — a tool that wrote to the user's live game config could destroy work irrecoverably. Tests that need a modified filter build the variant **in memory**, never on disk.

| Check | How |
|-------|-----|
| Deployed copy is current | `Get-FileHash` the repo filter and the game-folder copy; compare (per game) |
| Every sound resolves | `grep -o '^CustomAlertSound "[^"]*"'` → confirm each file exists in the deploy folder |
| Line endings intact | `git ls-files --eol -- '*.filter'` → the two current filters must read `i/crlf w/crlf attr/-text` |
| Engine types | `npm run typecheck` (`tsc --noEmit`, strict) |
| Engine tests | `npm test` — 324 vitest tests. Goldens read both real filters straight from disk; no drag-and-drop, no human |
| Shipped artifacts are fresh | `npm run verify:bundle` — rebuilds all four committed built `tools/` artifacts (engine/app/economy bundles + CSS) and fails if any is stale. Does NOT cover the `economy.<game>.js` data snapshots |
| The bundle works where it ships | Open `tools/tests.html`, drop each game's real filter on its section. Only a browser can test the artifact |
| Update survival report | `npm run update -- <new-export.filter> [--game poe1\|poe2]` — game auto-detected from the export's header |
| Economy snapshots fresh | `npm run economy [-- --game poe1\|poe2 [--league "<name>"]]` — **the ONLY networked command in the repo** (poe.ninja; league auto-picked from its leagues endpoint). Rewrites `tools/economy.<game>.js`; commit them like the bundles. The price unit is whatever poe.ninja reports as `primary` (PoE1 chaos; PoE2 flips: exalted early in the 1.0 league, divine again by 2026-12-14) — code converts via `snapshot.rates`, never assume a unit. The browser pages themselves still fetch no data (item-art `<img>`s from the PoE CDN are the one external load) |

Upstream updates (either game): commit first, drop the new FilterBlade export over the old file, then `npm run update` + `git diff` to see exactly what NeverSink changed and whether any local edit was lost.

A NEW NeverSink release (e.g. PoE2 0.10.3 → 1.0.0a) first needs its 7 stock tiers in `<game>/<patch>/neversink/`, byte-for-byte. `npm run update` searches every such folder and matches each filter's `# VERSION:` to its own release's stock (current → old stock, export → new stock); with no matching release on disk it falls back to the primary folder and prints `STOCK VERSION MISMATCH`. Never "fix" that warning by editing a VERSION header.

The engine's PoE1/PoE2 keyword knowledge is a **census, not a guarantee** — NeverSink adds league-mechanic keywords. An unknown keyword degrades safely (the block becomes an honest unknown branch point, listed in the UI banner), but when one shows up: add it to `CONDITIONS` in `src/engine/parser.ts`, decide knob-vs-undecidable in the evaluator (see the Tier pattern in git history), rebuild the bundle, re-measure the goldens.

## PM2 Services

Local convenience only — the tools still open by double-click; this changes nothing about them.
`scripts/serve.mjs` (node stdlib, zero deps) serves `tools/` read-only on `127.0.0.1:8321`;
`/` serves `economy-review.html`, mirroring Pages. portless alias `poe-tools` fronts it at
`https://poe-tools.local`.

| Port | Name | Type |
|------|------|------|
| 8321 | poe-tools | static server for `tools/` (node stdlib) |

```bash
npm run pm2:start          # pm2 start ecosystem.config.cjs && pm2 save
npm run pm2:stop / pm2:restart
npm run serve              # foreground, no pm2
npm run portless:register  # one-time: portless alias poe-tools 8321
pm2 logs poe-tools / pm2 status
```
