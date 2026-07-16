# PoE1 Filter DSL — reference for `poe1/3.25/POE1_3_25.filter`

Everything below was verified against the current file (stock NeverSink 5-UBER-STRICT v8.19.3 — **not yet a FilterBlade export**; the numbers change wholesale the first time it is customized and re-downloaded). Counts are of **active** (non-commented) lines unless said otherwise. Same DSL family as PoE2 (`docs/filter-dsl-poe2.md`): first-match-wins, `Continue` falls through, `$type->`/`$tier->` tags are the identity keys. This file documents where PoE1 **differs**.

## Block anatomy

- 880 blocks, **566 active: 450 `Show`, 116 `Hide`**; 314 generator-disabled.
- **All 880 blocks carry the `$type->`/`$tier->` tag** (the PoE2 file has one bare exception; this one has none — but tooling still must not assume a tag exists).
- 29 active `Continue` statements. 10 ambiguous commented-out lines inside disabled blocks (the engine surfaces them; they are expected).

## Conditions — where PoE1 differs from PoE2

Keywords used in this file that PoE2 does not have:

```
MapTier  HasInfluence  LinkedSockets  SocketGroup  CorruptedMods
EnchantmentPassiveNum  EnchantmentPassiveNode  MemoryStrands  ZanaMemory
FracturedItem  SynthesisedItem  Replica  Foulborn  Imbued  BlightedMap
UberBlightedMap  TransfiguredGem  HasCruciblePassiveTree  HasImplicitMod
HasSearingExarchImplicit  HasEaterOfWorldsImplicit
```

Plus stable PoE1 keywords absent from this stock export but real: `ShaperItem ElderItem ElderMap ShapedMap Scourged GemQualityType AlternateQuality ArchnemesisMod HasEnchantment BaseDefencePercentile BaseWard`.

- **`MapTier` is PoE1's `WaystoneTier`** (`MapTier >= 14` gates red maps). PoE2 keywords (`WaystoneTier`, `UnidentifiedItemTier`, …) do not exist here and would make the **PoE1 client reject the filter**.
- **`Sockets` takes letter forms**: `Sockets >= 3WWW`, `>= AA`, `>= 6WWWWWW` (W = white, A = abyssal) alongside plain numbers. The engine evaluates numeric forms and honestly answers `unknown` for letter forms — it has no model of rolled socket colors.
- **`CorruptedMods` is a numeric count** of corrupted implicits (`CorruptedMods >= 1`, `CorruptedMods 0`), not a mod-name list.
- **`HasSearingExarchImplicit` / `HasEaterOfWorldsImplicit` are numeric implicit TIERS** (`>= 1`), not booleans. `HasImplicitMod` IS a boolean (`True`).
- `HasInfluence` takes influence names (`Shaper Elder Crusader Hunter Redeemer Warlord`); `EnchantmentPassiveNode` takes cluster-jewel passive names. Both depend on per-instance item data — the engine reports rules gated on them as `uncertain`, never guessed. This file's undecidable census (enabled blocks): `HasInfluence` ×8, `SocketGroup` ×1, letter-form `Sockets` ×6, `EnchantmentPassiveNode` ×19.
- `HasExplicitMod` uses the same unspaced-operator house convention as PoE2 (`HasExplicitMod >=4 "…"` — a mod **count**, never normalize the spacing). `Rarity` is always a bare list, zero operator forms.
- Bare `BaseType` is substring, `BaseType ==` exact — same trap as PoE2 (293 `==` vs 49 bare here).

## Sounds — no files needed

- **Zero `CustomAlertSound` lines.** Stock PoE1 alerts entirely via built-in `PlayAlertSound <id> <volume>` — 369 active lines, volume always `300`, ids 1/2/3/5/6 (+one `4`). **No mp3s to deploy**; the filter is a single self-contained file.
- The moment a FilterBlade customization adds a `CustomAlertSound`, its mp3 must be added to `poe1/3.25/` AND deployed next to the filter — a missing sound file is silent, not an error. The PoE1 golden test pins `CustomAlertSound == 0` exactly so this transition is loud.

## Whitespace — do not reformat

- **CRLF throughout** (10520 lines), ASCII, no BOM. Same `.gitattributes` `-text` pin, same hash-compare deploy check as PoE2 — a formatter or LF-normalizing editor destroys both.
- Indentation is **one tab or nothing**; zero space-indented lines, zero 2+ tab lines.
- Unlike the PoE2 file, **zero body lines sit at column 0** — but tooling must keep tolerating column-0 body lines (the PoE2 file has 318 of them, and a future FilterBlade export of THIS file may too).

## For automated analysis

The engine notes that matter for this file specifically:

| Fact | Consequence |
|------|-------------|
| 2379 items derive from this filter's own Class/BaseType evidence | vs 1170 for PoE2 — roughly double the comparison surface. |
| All 30 pattern sources expand to concrete names | Unlike PoE2, where all 6 stay unexpanded pattern-items. |
| 115 distinct `HasExplicitMod` facts (205 condition lines) | Far more mod-fact-dense than PoE2. 731 of 2379 items exceed the comparator's 4096-world bound and are **reported uncertain, never sampled**. Expect a visibly larger Uncertain tile than a PoE2 compare shows. |
| Multi-candidate classes get split by real conditions here | `Class == "Abyss Jewels"` vs candidates `{Abyss Jewels, Jewels}` — the case that forced per-candidate world enumeration (see `src/engine/compare.ts`, `worldsFor`). |
