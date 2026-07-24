# PoE1 Filter DSL — reference for `poe1/3.29/POE1_3_29.filter`

Everything below was verified against the current file (stock NeverSink 5-UBER-STRICT v8.20.0b — **not yet a FilterBlade export**; the numbers change wholesale the first time it is customized and re-downloaded). Counts are of **active** (non-commented) lines unless said otherwise. Same DSL family as PoE2 (`docs/filter-dsl-poe2.md`): first-match-wins, `Continue` falls through, `$type->`/`$tier->` tags are the identity keys. This file documents where PoE1 **differs**.

## Block anatomy

- 892 blocks, **593 active: 481 `Show`, 112 `Hide`**; 299 generator-disabled.
- **All 892 blocks carry the `$type->`/`$tier->` tag** (the PoE2 file has one bare exception; this one has none — but tooling still must not assume a tag exists).
- 29 active `Continue` statements. 11 ambiguous commented-out lines inside disabled blocks (the engine surfaces them; they are expected).

## Conditions — where PoE1 differs from PoE2

Keywords used in this file that PoE2 does not have:

```
MapTier  HasInfluence  LinkedSockets  SocketGroup  CorruptedMods
EnchantmentPassiveNum  EnchantmentPassiveNode  MemoryStrands  ZanaMemory
FracturedItem  SynthesisedItem  Replica  Foulborn  Vestigial  Imbued
BlightedMap  UberBlightedMap  TransfiguredGem  HasCruciblePassiveTree
HasImplicitMod
```

Plus stable PoE1 keywords absent from this stock export but real: `ShaperItem ElderItem ElderMap ShapedMap Scourged GemQualityType AlternateQuality ArchnemesisMod HasEnchantment BaseDefencePercentile BaseWard HasSearingExarchImplicit HasEaterOfWorldsImplicit` (the last two were used by 8.19.3's UBER-STRICT and still appear in other 8.20.0b tiers).

- **`MapTier` is PoE1's `WaystoneTier`** (`MapTier >= 14` gates red maps). PoE2 keywords (`WaystoneTier`, `UnidentifiedItemTier`, …) do not exist here and would make the **PoE1 client reject the filter**.
- **`Vestigial` is 3.29's league-mechanic boolean** (`Vestigial True`, one uniques-tierlist block). It is an evaluator knob like `Replica`/`Foulborn`, default `False`.
- **`Sockets` takes letter forms**: `Sockets >= AA`, `>= AAAA` (A = abyssal, W = white) alongside plain numbers. The engine has no model of rolled socket colors — but **zero sockets is zero sockets of every color**, so under a sockets-0 context a monotone-positive letter form (and `SocketGroup`) is decidably false; only a socketed context leaves them honestly `unknown`.
- **`CorruptedMods` is a numeric count** of corrupted implicits (`CorruptedMods >= 1`, `CorruptedMods 0`), not a mod-name list.
- **`HasImplicitMod` is a boolean** (`True`).
- `HasInfluence` takes influence names (`Shaper Elder Crusader Hunter Redeemer Warlord`); `EnchantmentPassiveNode` takes cluster-jewel passive names. Both depend on per-instance item data — the engine reports rules gated on them as `uncertain`, never guessed. This file's undecidable census (enabled blocks): `HasInfluence` ×7, `SocketGroup` ×3, letter-form `Sockets` ×3, `EnchantmentPassiveNode` ×37. (8.20.0 enabled the `SocketGroup "RGB"` rgbsmall blocks that 8.19.3 shipped disabled — that is why SocketGroup grew.)
- `HasExplicitMod` uses the same unspaced-operator house convention as PoE2 (`HasExplicitMod >=4 "…"` — a mod **count**, never normalize the spacing). `Rarity` is always a bare list, zero operator forms.
- Bare `BaseType` is substring, `BaseType ==` exact — same trap as PoE2 (318 `==` vs 49 bare here).

## Sounds — no files needed

- **Zero `CustomAlertSound` lines.** Stock PoE1 alerts entirely via built-in `PlayAlertSound <id> <volume>` — 399 active lines, volume always `300`, ids 1/2/3/5/6 (+one `4`). **No mp3s to deploy**; the filter is a single self-contained file.
- The moment a FilterBlade customization adds a `CustomAlertSound`, its mp3 must be added to `poe1/3.29/` AND deployed next to the filter — a missing sound file is silent, not an error. The PoE1 golden test pins `CustomAlertSound == 0` exactly so this transition is loud.

## Whitespace — do not reformat

- **CRLF throughout** (10704 lines), ASCII, no BOM. Same `.gitattributes` `-text` pin, same hash-compare deploy check as PoE2 — a formatter or LF-normalizing editor destroys both.
- Indentation is **one tab or nothing**; zero space-indented lines, zero 2+ tab lines.
- Unlike the PoE2 file, **zero body lines sit at column 0** — but tooling must keep tolerating column-0 body lines (the PoE2 file has 318 of them, and a future FilterBlade export of THIS file may too).

## For automated analysis

The engine notes that matter for this file specifically:

| Fact | Consequence |
|------|-------------|
| 2604 items derive from this filter's own Class/BaseType evidence | vs 1170 for PoE2 — roughly double the comparison surface. |
| All 30 pattern sources expand to concrete names | Unlike PoE2, where all 6 stay unexpanded pattern-items. |
| 114 distinct `HasExplicitMod` facts (145 condition lines) | Far more mod-fact-dense than PoE2. 760 of 2604 items exceed the comparator's 4096-world bound and are **reported uncertain, never sampled**. Expect a visibly larger Uncertain tile than a PoE2 compare shows. |
| Multi-candidate classes get split by real conditions here | `Class == "Abyss Jewels"` vs candidates `{Abyss Jewels, Jewels}` — the case that forced per-candidate world enumeration (see `src/engine/compare.ts`, `worldsFor`). |
