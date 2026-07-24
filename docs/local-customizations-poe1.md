# Local customizations — PoE1

FilterBlade re-downloads **overwrite `POE1_3_29.filter` wholesale**. Anything hand-edited into the file is lost.

This is the re-apply log for the PoE1 filter. Record every local hand edit here, so that after an update it can be either re-applied to the fresh file or — better — entered into FilterBlade (`https://www.FilterBlade.xyz?game=Poe1`) so it becomes permanent.

## How to record an entry

```
### <short name>
- **Where:** anchor on the `$type->` / `$tier->` tag or section banner, not a line number (lines shift).
- **Change:** the exact lines added/modified.
- **Why:** what it achieves in-game.
- **FilterBlade equivalent:** the setting that would make this survive updates, or "none — must re-apply by hand".
```

## Current entries

_None. The file is a byte-identical copy of the stock NeverSink 5-UBER-STRICT tier (v8.20.0b) — it has never been through FilterBlade._

The 8.20.0 → 8.20.0b upgrade was therefore a straight re-copy of the new stock tier: nothing to re-apply, nothing lost.

That fact is load-bearing for `npm run update`: current-vs-stock currently derives **zero customizations**, so the first real FilterBlade export will show every customization as NEW, none AT RISK.

## Sound bundle

There is none, deliberately: stock PoE1 uses only built-in `PlayAlertSound` — **zero mp3 files are needed** and `poe1/3.29/` ships none. If a future customization adds a `CustomAlertSound`, put the mp3 in `poe1/3.29/`, deploy it next to the filter, and update `poe1/3.29/ReadMe.txt` — a missing sound file is silent, not an error.
