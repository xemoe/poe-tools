# TypeScript port + FilterBlade update automation — design

**Date:** 2026-07-13
**Status:** approved

## Goals

1. **Make the engine safer to change.** Every bug this project hit was a *shape* bug — the UI reading `item.class` after it became `classCandidates`, `args` vs `values`, `coverage.withClass` renamed under a caller. Types catch all of them.
2. **Automate the FilterBlade update workflow.** Today, "did my customizations survive the re-download?" is answered by hand, or not at all.

Explicitly **not** goals: a published npm package, a general-purpose CLI, or writing to a `.filter`.

## The risk this design exists to contain

The engine took **ten design corrections** to make honest. Its failures were never crashes — they were the tool confidently reporting "these two filters agree" when they did not. A rewrite that passes the test suite can still lose one of those properties silently, because the suite pins specific numbers, not the full behaviour space.

So the port needs a gate stronger than the tests.

## 1. Differential testing — the safety gate

Keep the legacy JS engine (`tools/engine/*.js`) in the repo **for the duration of the port**. Run both engines side by side over real data and assert **identical output**:

- the user's filter (`0.5/POE2_0_0_5.filter`) and all 7 stock NeverSink tiers (`0.5/neversink/*.filter`)
- for every pair: every derived item (1,286 for the 5-UBER-STRICT pairing), every bucket, every row's visibility and style, every `ruleDiff` entry, the coverage object, and the totals

A single disagreement on a single item fails the port.

This checks ~9,000 item outcomes across the tier matrix rather than the ~130 the tests pin. It is the only mechanism that can prove the port preserved behaviour rather than merely preserving the assertions.

**The differential test is a one-time port gate, not a permanent regression guard.** Once it is green across every tier, the legacy engine **and the differential test are deleted together** — the test cannot outlive the oracle it compares against. Both remain in git history. What remains as the permanent guard is the golden suite, which pins real measured numbers against the real filter (293/218/75 blocks, the 388/220/562 acceptance split, 165 `onlyTheirsShows` vs stock, and the rest).

**Known limit:** differential testing proves the TS engine matches the JS engine. If the JS engine is wrong somewhere untested, the TS engine will be wrong identically. That is acceptable — the goal of the port is type safety, not new correctness.

**One thing the port makes strictly better:** golden tests currently require a human to drag the real filter onto a browser page, because `fetch()` of a local file is CORS-blocked on `file://`. Under vitest they read it directly from disk, so the golden tests run automatically on every `npm test` instead of only when someone remembers to drop the file in.

## 2. Keeping the browser tool double-clickable

A naive port breaks the original requirement. TypeScript compiles to ES modules, and `type="module"` **fails on `file://`** — the moment the engine is compiled as modules, `tools/filter-compare.html` stops opening by double-click.

**Fix:** bundle with esbuild to a single **classic-script IIFE** exposing the same global `FC`:

```
src/engine/*.ts  ──esbuild──►  tools/engine.bundle.js   (IIFE, no modules, committed)
```

Both HTML pages load it with a plain `<script src>`, exactly as they load the engine today. Double-click still works, with nothing installed.

The bundle is a **build artifact that is committed**, which is normally poor practice. It is correct here: it is the only way the browser tool stays zero-install. To stop it rotting, `npm run verify:bundle` rebuilds and fails if the committed bundle differs from the source. That check runs in the test suite.

## 3. The FilterBlade update report — three-way, not two-way

A two-way diff (current vs new export) tells you the file changed. It cannot tell you *why*, because a FilterBlade export contains **NeverSink's base plus your customizations**, fused into one file.

We now have the stock bases (`0.5/neversink/`), so a three-way comparison is possible:

```
  your current filter  ──┐
  new FilterBlade export ─┼──►  What did NeverSink change?
  stock base, same tier  ──┘     What are your customizations?
                                 DID ANY CUSTOMIZATION GET LOST?
```

The third line is the point. It is the failure mode `CLAUDE.md` warns about and that you currently cannot detect.

`npm run update -- <new-export.filter>` reports:

| Section | Content |
|---|---|
| NeverSink's changes | Rules changed between the old and new stock base, and what that does to your visible loot |
| Your customizations | Derived as `export vs stock` — sounds, Show→Hide flips, disabled blocks |
| **Customizations at risk** | Anything present in `current vs old stock` but **absent** in `export vs new stock` — i.e. silently dropped by the update |
| Sound integrity | Every `CustomAlertSound` in the new export resolves to an mp3 that exists in `0.5/` |
| Item-level impact | What you would newly see, and newly miss |

**It never writes to a `.filter`.** Report only. Deployment stays a human action.

Tier detection: read the `# TYPE:` header of the new export and select the matching stock base. If no matching stock base is present, say so and fall back to a two-way diff rather than guessing.

## 4. Stack and layout

Three dependencies, no frameworks: `typescript`, `vitest`, `esbuild`.

| Path | Role |
|---|---|
| `package.json`, `tsconfig.json` | Dev toolchain. `strict: true`. |
| `src/engine/types.ts` | `Block`, `Condition`, `Action`, `Item`, `Context`, `Outcome`, buckets — the real types. |
| `src/engine/parser.ts` | Port of `parser.js` |
| `src/engine/itemset.ts` | Port of `itemset.js` |
| `src/engine/evaluator.ts` | Port of `evaluator.js` |
| `src/engine/compare.ts` | Port of `compare.js` |
| `src/engine/rulediff.ts` | Port of `rulediff.js` |
| `src/engine/index.ts` | Assembles the `FC` global for the browser bundle |
| `src/cli/update.ts` | The three-way update report |
| `tests/engine/*.test.ts` | The 130 ported tests (unit + golden) |
| `tests/differential.test.ts` | **The gate.** TS vs legacy JS over the real filter matrix. |
| `tools/engine.bundle.js` | Committed IIFE the HTML pages load |
| `tools/engine/*.js` | Legacy — the differential oracle. Deleted once the port is green. |

Scripts: `build` (esbuild → bundle), `verify:bundle`, `test` (vitest), `typecheck` (`tsc --noEmit`), `update` (the CLI).

## 5. Typing rules that carry weight

The port is worthless if the types are loose. `strict: true`, plus:

- **The tri-state is a real type**, not `boolean | string`: `type Tri = true | false | 'unknown'`. Every condition evaluator returns it, and the compiler forces every caller to handle `'unknown'`. This is the single most valuable type in the codebase — the "unknown is contagious" bug and the "both uncertain means agreement" bug were both failures to handle it.
- **Buckets are a discriminated union / exhaustive record**, so adding a bucket (as `bothHideSoundDiffer` was added) forces every consumer to handle it. The UI silently ignoring a new bucket is exactly the class of bug types exist to prevent.
- **`Item.classCandidates` is `string[] | null`** — never optional, never `undefined`. The null case is the honest one and must be unforgettable.
- No `any`. No non-null assertions (`!`) in engine code.

## 6. Error handling

Unchanged in substance — the engine's existing contracts are the spec:

- Unparsed lines surface; they are never dropped.
- An `unevaluatable` block forces an unknown branch point; it never over-matches.
- `FC.compare` throws `engineBugError` if a fully-pinned world still evaluates `uncertain`. That invariant must survive the port and be covered by the differential test.

## 7. Testing

1. **Port all 130 tests** (91 unit, 39 golden) to vitest. They must pass unchanged in meaning — same pinned numbers. Golden tests now read the real filter from disk instead of waiting for a drag-and-drop.
2. **Differential test** across the tier matrix (the gate above). Deleted with the legacy engine once green.
3. **`verify:bundle`** — the committed bundle matches the TypeScript source.
4. **`tsc --noEmit` clean under `strict`.**
5. The acceptance test still holds: a filter compared against itself, via **two separate parses** (never the same array reference), yields zero differences and zero uncertain. This test was once vacuous because it passed through a reference-identity shortcut; the two-parse form is the only valid one.

**`tools/tests.html` survives, in reduced form.** vitest tests the TypeScript *source*; nothing else would test the *shipped bundle* in a *real browser* — and that artifact is what the user actually double-clicks. So the page keeps a small smoke test: load `engine.bundle.js`, confirm `FC` is exposed, parse the real filter (dropped in), and run the acceptance test. It proves the thing that ships works where it ships. It is not a second copy of the suite.

## 8. Consequences for the repo docs

`CLAUDE.md` currently states there is no build, no package manifest, and no npm. That becomes false and must be rewritten: npm exists **for development**, while the browser tool still requires nothing installed to run. The distinction is the point and must be stated plainly, or a future agent will either ignore the toolchain or break the double-click property.

## Out of scope

- Publishing to npm.
- Writing to any `.filter`, or deploying to the game folder.
- Changing engine behaviour. The port is behaviour-preserving by construction; the differential test enforces it.
- A general-purpose CLI beyond the update report.
