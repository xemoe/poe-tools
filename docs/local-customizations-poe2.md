# Local customizations — PoE2

FilterBlade re-downloads **overwrite `POE2_0_0_5.filter` wholesale**. Anything hand-edited into the file is lost.

This is the re-apply log. Record every local hand edit here, so that after an update it can be either re-applied to the fresh file or — better — entered into FilterBlade so it becomes permanent.

## How to record an entry

```
### <short name>
- **Where:** anchor on the `$type->` / `$tier->` tag or waypoint, not a line number (lines shift).
- **Change:** the exact lines added/modified.
- **Why:** what it achieves in-game.
- **FilterBlade equivalent:** the setting that would make this survive updates, or "none — must re-apply by hand".
```

## Current entries

_None. The file is currently pristine FilterBlade output._

Two things that look like local edits but are **not** — do not "fix" them:

- **L3315** — a bare, untagged `Hide` for `Arcanist's Etcher`, marked `# FilterBlade: Conditional Entry`, with its actions listed before its conditions. This is FilterBlade UI output and lives in the account profile; it survives regeneration.
- **Column-0 `CustomAlertSound` lines** (all 135 of them). Generator convention, not stray formatting.

## Sound bundle

All 7 referenced mp3s are present in `poe2/0.5/`; it deploys cleanly to a fresh machine. `1maybevaluable.mp3`, `2currency.mp3`, and `6veryvaluable.mp3` were restored from the game folder after they were found missing.

The 7 unreferenced mp3s in `poe2/0.5/` (`sound2_rag`, `sound3`, `sound4`, `sound5`, `sound7`, `sound8`, `Voiceline_Little_Princess_JP_072`) are unused by this filter but **`sound3/4/7/8` are used by `oMySelf.filter` in the game folder** — do not delete them.

## Stock tiers with custom sounds — `POE2_1_0_REGULAR` … `POE2_1_0_UBER-PLUS-STRICT`

Six files in `poe2/1.0/`, one per stock tier from `1-REGULAR` to `6-UBER-PLUS-STRICT`. There is no `0-SOFT` variant. None is a FilterBlade export: each is a NeverSink stock tier from `poe2/1.0/neversink/` with only the alert sounds changed. They were made locally at the user's request. REGULAR was first made on 2026-12-12 from 1.0.0a. REGULAR through UBER-STRICT were then made on 2026-12-17 from **1.0.1a**. UBER-PLUS-STRICT was added on 2026-12-20, also from 1.0.1a. On 2026-12-24 all six were remade from **1.0.3**, and on 2026-12-26 from **1.0.3b**. Both times UBER-STRICT and UBER-PLUS-STRICT came first, then the other four. None is the PoE2 deliverable that `GAME_CONFIGS.poe2` and the goldens read. That is still `poe2/0.5/POE2_0_0_5.filter`, until the user's own FilterBlade 1.0 export lands as `poe2/1.0/POE2_1_0.filter`.

All six are built from **1.0.3b**:

| file | made from stock | lines | sound lines (active + disabled) |
|------|-----------------|-------|------|
| `POE2_1_0_REGULAR.filter` | `1-REGULAR` | 5621 | 233 (215 + 18) |
| `POE2_1_0_SEMI-STRICT.filter` | `2-SEMI-STRICT` | 5621 | 233 (215 + 18) |
| `POE2_1_0_STRICT.filter` | `3-STRICT` | 5617 | 233 (214 + 19) |
| `POE2_1_0_VERY-STRICT.filter` | `4-VERY-STRICT` | 5574 | 220 (201 + 19) |
| `POE2_1_0_UBER-STRICT.filter` | `5-UBER-STRICT` | 5552 | 214 (187 + 27) |
| `POE2_1_0_UBER-PLUS-STRICT.filter` | `6-UBER-PLUS-STRICT` | 5487 | 193 (150 + 43) |

### Built-in alert sounds → custom mp3s
- **Where:** every `PlayAlertSound` line in the stock file. The counts are in the table above. Disabled lines sit inside disabled `#Show` blocks.
- **Change:** each `PlayAlertSound <id> <vol>` was replaced on its own line with `CustomAlertSound "<file>" <vol>`. The tab, any `#` prefix and the volume are kept. The mapping is 1:1 by number. Active refs per file:

  | id | file | REGULAR = SEMI-STRICT | STRICT | VERY-STRICT | UBER-STRICT | UBER-PLUS-STRICT |
  |----|------|------|------|------|------|------|
  | 1 | `1maybevaluable.mp3` | 21 | 21 | 21 | 21 | 21 |
  | 2 | `2currency.mp3` | 68 | 68 | 68 | 61 | 39 |
  | 3 | `3uniques.mp3` | 92 | 91 | 91 | 87 | 74 |
  | 4 | `4maps.mp3` | 18 | 18 | 5 | 2 | 0 |
  | 5 | `5highmaps.mp3` | 4 | 4 | 4 | 4 | 4 |
  | 6 | `6veryvaluable.mp3` | 12 | 12 | 12 | 12 | 12 |

  In every file, 2 of the `2currency.mp3` refs are at volume 100. UBER-PLUS-STRICT has no active `4maps.mp3` ref because its stock has no active `PlayAlertSound 4`. That is upstream's choice, not a missed swap.

  Nothing else differs from stock. The output is CRLF, while the stock file is LF (it stays LF, byte-for-byte upstream). Compare with `diff <(tr -d '\r' < poe2/1.0/POE2_1_0_STRICT.filter) "poe2/1.0/neversink/NeverSink's filter 2 - 3-STRICT.filter"`, and likewise for each tier. Expect exactly that tier's sound-line count of changed lines, all of them sound lines.
- **Why:** the user wanted their own sound files in place of the built-in alert sounds.
- **FilterBlade equivalent:** set the six default sounds to these custom files on FilterBlade (`?game=Poe2`). FilterBlade then writes the `CustomAlertSound` line at column 0 as the last line of the block, not in place. Expect that layout difference when diffing a FilterBlade export against these files.
- **Regenerate** (for a new NeverSink stock release): import the new stock into `poe2/1.0/neversink/` first. Then run the same in-place `sed` over each tier, one rule per id: `` s/^(#?\t)PlayAlertSound <id> ([0-9]+)$/\1CustomAlertSound "<file>" \2/ ``. Convert the result to CRLF. Before you start, check that every `PlayAlertSound` line in the new stock still matches `^#?\tPlayAlertSound [1-6] [0-9]+$`. Git Bash's `sed` needs `-b` to keep the CRs it writes. Afterwards, check that the CR count equals the line count and that no `PlayAlertSound` is left. On 2026-12-17 the recipe was proven by rerunning it on 1.0.0a `1-REGULAR`: the output was byte-identical (same SHA-256) to the REGULAR file committed on 2026-12-12. On 2026-12-20 it was proven again: rerun on 1.0.1a `5-UBER-STRICT`, it reproduced the committed UBER-STRICT byte for byte. On 1.0.1a, the engine parsed UBER-PLUS-STRICT and its stock to the same 547 blocks (281 enabled), with identical conditions. On 2026-12-24 the recipe was checked once more before it ran on 1.0.3. Rerun on the 1.0.1a stock from git, it reproduced all six committed 1.0.1a files byte for byte. On 1.0.3, the engine parses each file and its stock to the same 547 blocks with identical conditions. The enabled counts are: REGULAR 475, SEMI-STRICT 470, STRICT 451, VERY-STRICT 400, UBER-STRICT 316 and UBER-PLUS-STRICT 278. On 2026-12-26 the recipe was rerun on the 1.0.3 stock and reproduced all six committed 1.0.3 files byte for byte, before it ran on 1.0.3b. On 1.0.3b, the engine parses each file and its stock to the same 546 blocks with identical conditions. The enabled counts are each one lower: REGULAR 474, SEMI-STRICT 469, STRICT 450, VERY-STRICT 399, UBER-STRICT 315 and UBER-PLUS-STRICT 277.

### Upstream check (2026-12-20)
1.0.1a is still the newest NeverSink PoE2 release. Upstream has only one branch, `main`. Its head, `8188bc66` (2026-12-18), changes only `CHANGELOG.md`. That changelog announces **1.0.2** ("More tiering": Conquerors of Wraeclast currencies, more eco-tiered uniques and expedition currencies, base finetuning), but 1.0.2's filters are not published yet. All 7 stock files in `poe2/1.0/neversink/` have the same git blob SHAs as upstream `main`. No 1.0.2 filters were ever published: upstream went straight to 1.0.3 (see below).

### 1.0.3 → 1.0.3b (2026-12-26)
Imported from upstream `main` at `10608720` (2026-12-25). All 7 tiers there say `# VERSION: 1.0.3b`. They are LF, and their git blob SHAs match upstream. **1.0.3b has no tag, GitHub release or changelog entry** (as of 2026-12-26). The newest tagged release is `1.0.3a`, from earlier the same day. 1.0.3b is 1.0.3a plus `Marching Mace` and `Plated Vestments` in `uniques->hideable`, the lowest uniques tier (hidden in UBER-STRICT and UBER-PLUS-STRICT, shown in the other five). The change from 1.0.3 is the same in all 7 tiers:
- **New in the top fragments tier** (`fragments->generic` s, `6veryvaluable.mp3`): `Ancient` / `Faded` / `Weathered Crisis Fragment` and `Sevira's First` / `Second` / `Third Signet`.
- **Moved up:** `Bat Idol` goes from tier a to tier s in `sockets->general`, so its sound changes from `1maybevaluable.mp3` to `6veryvaluable.mp3`.
- **Uniques:** `Condemned Talisman` joins t2, and also three `exotic->exceptional` chancing tiers (`chancingoverqual`, `chancingoversocket2`, `chancingoversocket3`). `Construct Hammer`, `Studded Boots` and `Sturdy Crossbow` join t3. `Marching Mace` and `Plated Vestments` join `hideable` (`Plated Vestments` also stays in t3).
- **`Expedition Logbook`** moves from its own block into `fragments->generic` tier a. Its look and sound are unchanged. That is the one block, and the one id 1 sound line, that every tier loses.
- `Head of the King` joins `fragments->generic` tier a. `Sacred Bloom` is no longer named.

All six custom tiers above were regenerated from it. With the 1.0.3 stock replaced, `npm run update` on a 1.0.3 export now reports `STOCK VERSION MISMATCH`. The 1.0.3 stock is in git history (`267fac4`).

### 1.0.1a → 1.0.3 (2026-12-24)
NeverSink released **1.0.3** ("New Bases and Stable Update") on 2026-12-23: upstream `main` at `35db8ea8`, tag `1.0.3`. All 7 tiers were imported byte for byte. They are LF, and their git blob SHAs match upstream. 1.0.3 renames and removes no item names. It adds 31 names (listed in `docs/filter-dsl-poe2.md`) and re-tiers bases and economy items. Every tier still has 547 blocks, but 3 fewer of them are active. Upstream calls it likely the last tiering update for the SSF/Stable PoE2 filters. All six custom tiers above were regenerated from it. **Any filter still on 1.0.1a lacks 1.0.3's new bases and tiering.** That includes any 1.0.1a FilterBlade export. With the 1.0.1a stock replaced, `npm run update` on a 1.0.1a export now reports `STOCK VERSION MISMATCH`. The 1.0.1a stock is in git history (`9c2e049`).

### 1.0.0a → 1.0.1a (2026-12-17)
NeverSink 1.0.1a renames three currencies. `Crimson Copper`, `Crimson Leather` and `Crimson Silver` are gone, and `Sanguar Oil`, `Sanguar Resin` and `Sanguar Thread` appear (`Crimson Iron` stays). The release also adds weapon and trap bases, among them `Commander Sword`, `Dread Longsword`, `Parrying Dagger`, `Runic Shortsword`, `Simple Dagger`, `Lead Trap` and `Medallion Trap`. Every tier gains one active block. **Any filter still on 1.0.0a misses the renamed currencies.** That includes `POE2_1_0_fubgun-early` and `POE2_1_0_fubgun-endgame` (both `1.0.0a`). The fix for those is a fresh FilterBlade export, not a hand edit. With the 1.0.0a stock replaced, `npm run update` on a 1.0.0a export now reports `STOCK VERSION MISMATCH`. The 1.0.0a stock is in git history (`edc0ff5`).

### Their sound bundle
All 6 mp3s sit in `poe2/1.0/`, copied from `custom-sounds/` at the repo root. They are byte-identical to the same-named files in the PoE2 game folder as of 2026-12-12. They are **not** the same audio as the same-named files in `poe2/0.5/`: only `4maps.mp3` matches. `1maybevaluable`, `2currency` and `5highmaps` are three copies of one sound.

## `poe2/1.0/POE2_1_0_fubgun-early.custom.filter` — fubgun's early preset with custom sounds

Made locally on 2026-12-12 at the user's request from `poe2/1.0/POE2_1_0_fubgun-early.filter`. That source is a FilterBlade export of fubgun's "early" preset: NeverSink `# VERSION: 1.0.0a.2026.346.5`, `# TYPE: 2-SEMI-STRICT`, 549 blocks. The user supplied it, and it is committed alongside, unmodified. Neither file is the PoE2 deliverable, and no config or golden reads them.

### Built-in alert sounds → custom mp3s
- **Change:** the same in-place swap as `POE2_1_0_REGULAR.filter`, using the same 1:1 id → file mapping. It covers all 232 `PlayAlertSound` lines: 215 active and 17 inside disabled blocks. Active refs:

  | id | file | active refs |
  |----|------|-------------|
  | 1 | `1maybevaluable.mp3` | 22 |
  | 2 | `2currency.mp3` | 66 (2 of them at volume 100) |
  | 3 | `3uniques.mp3` | 93 |
  | 4 | `4maps.mp3` | 18 |
  | 5 | `5highmaps.mp3` | 4 |
  | 6 | `6veryvaluable.mp3` | 12 |

  35 of the lines (6 for id 2, 29 for id 3) sit at **column 0** in fubgun's export. These are FilterBlade's layout, and they belong to the block above. They stay at column 0. Nothing else differs, and the engine parses both files to the same 549 blocks. Both files are CRLF, so a plain `diff poe2/1.0/POE2_1_0_fubgun-early.filter poe2/1.0/POE2_1_0_fubgun-early.custom.filter` should show exactly 232 changed lines, all sound lines.
- **Sounds that stay silent:** fubgun removed the alert from `currency|d` and `ut->magic|anyremaining5gear`. This swap adds no sound where the source has none.
- **Regenerate** (for a new fubgun export): the source is already CRLF, so the line ending must be captured rather than appended. Git Bash's `sed` strips CRs unless it is given `-b`. One rule per id: `` sed -b -E 's/^(#?\t?)PlayAlertSound <id> ([0-9]+)(\r?)$/\1CustomAlertSound "<file>" \2\3/' ``. First check that every sound line matches `^#?\t?PlayAlertSound [1-6] [0-9]+\r$`, and afterwards that the CR count equals the line count.
- **Sound bundle:** the same six mp3s already in `poe2/1.0/` (see the REGULAR section above).

## `poe2/1.0/POE2_1_0_fubgun-mapping.filter` — fubgun's mapping preset, as supplied

Committed unmodified on 2026-12-12 at the user's request. It is a FilterBlade export of fubgun's mapping preset: `# VERSION: 0.10.4`, `# TYPE: 4-VERY STRICT`, 5256 lines, CRLF, built-in `PlayAlertSound` only (151 lines). **The version predates the folder:** 0.10.4 is a pre-1.0 NeverSink release, not the 1.0.0a stock in `poe2/1.0/neversink/`. That stock is the wrong base to diff it against, and `npm run update` would report `STOCK VERSION MISMATCH` for it. Its custom-sound variant is below. It is not the deliverable, and no config or golden reads it.

## `poe2/1.0/POE2_1_0_fubgun-mapping.custom.filter` — fubgun's mapping preset with custom sounds

Made locally on 2026-12-12 at the user's request from `poe2/1.0/POE2_1_0_fubgun-mapping.filter`. The base is still NeverSink 0.10.4, which predates 1.0 (see above). It is not the deliverable, and no config or golden reads it.

- **Change:** the same in-place swap and id → file mapping as `POE2_1_0_fubgun-early.custom.filter`. It covers all 151 `PlayAlertSound` lines: 137 active and 14 inside disabled blocks. Active refs: `1maybevaluable` 18, `2currency` 39 (2 of them at volume 100), `3uniques` 53, `4maps` 5, `5highmaps` 4, `6veryvaluable` 18. 13 of the lines sit at column 0 and stay there. Nothing else differs: the engine parses both files to the same 518 blocks, and a plain `diff` of the two CRLF files shows exactly 151 changed lines, all sound lines.
- **Regenerate:** use the same `sed -b` recipe as the early custom filter.
- **Sound bundle:** the same six mp3s already in `poe2/1.0/`.

## `poe2/1.0/POE2_1_0_fubgun-endgame.filter` — fubgun's endgame preset, as supplied

The user supplied it on 2026-12-14 and it is committed unmodified. It is a FilterBlade export of fubgun's endgame preset: `# VERSION: 1.0.0a`, `# TYPE: 4-VERY STRICT`, 5599 lines, CRLF, no BOM. It uses built-in `PlayAlertSound` only (181 lines). Its version matches the 1.0.0a stock in `poe2/1.0/neversink/`. It is not the deliverable, and no config or golden reads it. Its custom-sound variant is described below.

## `poe2/1.0/POE2_1_0_fubgun-endgame.custom.filter` — fubgun's endgame preset with custom sounds

Made locally on 2026-12-14 at the user's request from `poe2/1.0/POE2_1_0_fubgun-endgame.filter`. It is not the deliverable, and no config or golden reads it.

- **Change:** the same in-place swap and id → file mapping as `POE2_1_0_fubgun-early.custom.filter`. It covers all 181 `PlayAlertSound` lines: 158 active and 23 inside disabled blocks. Active refs: `1maybevaluable` 19, `2currency` 46 (2 of them at volume 100), `3uniques` 67, `4maps` 5, `5highmaps` 4, `6veryvaluable` 17. 30 of the active lines (3 for id 1, 7 for id 2, 14 for id 3, 6 for id 6) sit at column 0, and so does one disabled line (`#CustomAlertSound "3uniques.mp3" 300`, `uniques->earlyleague`). They stay at column 0. Nothing else differs. The engine parses both files to the same 554 blocks with identical conditions, and a plain `diff` of the two CRLF files shows exactly 181 changed lines, all of them sound lines.
- **Regenerate:** use the same `sed -b` recipe as the early custom filter.
- **Sound bundle:** the same six mp3s already in `poe2/1.0/`.
