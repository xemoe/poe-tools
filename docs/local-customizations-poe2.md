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
