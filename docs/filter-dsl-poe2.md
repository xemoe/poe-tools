# PoE2 Filter DSL — reference for `poe2/0.5/POE2_0_0_5.filter`

Everything below was verified against the current file. Counts are of **active** (non-commented) lines.

## Block anatomy

```
<Show|Hide> # [%<PREFIX><n>] $type-><category> $tier-><tier> [!<stylename>]
	<Condition> …
	<Action> …
```

- 293 active blocks: **218 `Show`, 75 `Hide`**. Plus 219 generator-disabled (`#Show` ×200, `#Hide` ×19).
- **No `Minimal` blocks exist** — the keyword appears zero times.
- `$type` + `$tier` is FilterBlade's unique identity key. Preserve it.
- The `%` prefix (`%H0-8`, `%D5-9`, `%RH<n>`, `%HS<n>`) and `!style` suffix are optional.
- **292 of 293 blocks carry the tag. The exception is L3315** — a bare `Hide` (`# FilterBlade: Conditional Entry`, hides `Arcanist's Etcher`) whose actions come *before* its conditions, all at column 0. It is a real UI-generated customization. Do not "repair" its ordering or indentation. Tooling must not assume a tag exists or that conditions precede actions.

## Ordering

First-match-wins, **with 39 exceptions**: 39 active `Continue` statements, each the last line of its `Show` block, all in decorator subsections (`[[0500]]`, `[1101]`, `[1107]`, `[2401]` ×21, `[3601]`, `[3701]`). These apply styling and fall through. Never append a directive after a `Continue`.

Structure: 37 top-level sections `[[0100]]`–`[[3700]]` in steps of 100, plus 33 subsections. 64 `# !! Waypoint` anchors carry an ordering prefix (`c0`…`c22`) encoding filter priority.

**`OVERRIDE AREA 1` is not a body section.** The TOC (L50) lists it sharing number `[[0100]]` with `Gold` (L51); the body has only the Gold banner. The override area is a *position* — L126. There is no OVERRIDE AREA 2.

Line numbers shift on edit. Anchor on `[[NNNN]]` banners or `$type->` tags, not raw lines. `^Show` / `^Hide` are safe anchors (`grep -i show` falsely hits `AlwaysShow True` at L1890). Grepping `[[NNNN]]` matches twice — TOC and body.

## Conditions — exactly 23 valid keywords

```
AlwaysShow  AnyEnchantment  AreaLevel  BaseType  Class  Corrupted  DropLevel
GemLevel  HasExplicitMod  HasVaalUniqueMod  Height  Identified  IsVaalUnique
ItemLevel  Mirrored  Quality  Rarity  Sockets  StackSize  TwiceCorrupted
UnidentifiedItemTier  WaystoneTier  Width
```

**PoE1 keywords do not exist in PoE2** — `LinkedSockets`, `SocketGroup`, `ShaperItem`, `ElderItem`, `Replica` will make the **PoE2 client reject the filter**. (The repo's own tooling parses them since the PoE1 side was added — the engine whitelist is merged across games — so "the compare tool accepted it" is *not* evidence the PoE2 client will.) `BaseArmour` / `BaseEvasion` / `BaseEnergyShield` are valid but appear only inside commented-out blocks; leave them.

## Actions

`SetFontSize` 252 · `SetBorderColor` 232 · `SetBackgroundColor` 205 · `SetTextColor` 191 · `PlayEffect` 150 · `MinimapIcon` 145 · `CustomAlertSound` 135 · `Continue` 39 · `DisableDropSound` 9 · `PlayAlertSound` 4 · `AlwaysShow True` ×1 (L1890).

Do not assume a closed 10-keyword set.

## PoE2 1.0 (NeverSink 1.0.0a → 1.0.1a → 1.0.3 → 1.0.3b)

The stock tiers in `poe2/1.0/neversink/` (1.0.3b since 2026-12-26, 1.0.3 from 2026-12-24, 1.0.1a from 2026-12-17, 1.0.0a before) use **no condition or action keyword that 0.10.3 did not already use** (all 7 tiers of every release parse with 0 unparsed lines). What changed is item data:

- **`Class "Shields"` is gone.** 1.0 splits it into `"Crest Shields"`, `"Tower Shields"` and `"Targes"`. Any rule (or hand edit) gated on `Class == "Shields"` matches nothing in 1.0 — re-target it, on FilterBlade where possible.
- New classes: `"One Hand Swords"`, `"Two Hand Swords"`, `"Daggers"`, `"Traps"`, `"Coin"`, `"Wombgifts"`, plus a `Xeno` tier list for new-league items.
- **1.0.1a renames currencies:** `Crimson Copper` / `Crimson Leather` / `Crimson Silver` are gone and `Sanguar Oil` / `Sanguar Resin` / `Sanguar Thread` appear (`Crimson Iron` stays). A `BaseType ==` on an old name matches nothing — and note `"Crimson Amulet"` is an unrelated amulet base, so do not bulk-replace `Crimson`.
- **1.0.3 adds names and re-tiers; it renames and removes nothing.** 31 new names: the PoE2 1.0.1 bases (e.g. `Shortsword`, `Bastard Sword`, `Greatbow`, `Tribal Bow`, `Winged Dagger`, `Chieftain Cuirass`), `Ancient Rune of Blades` / `of Extraction` / `of Mechanism`, `Essence of the Sanguar`, `Bloodbound Essence`, `Bat Idol`, and `Enriched Bloodstone Amulet` / `Enriched Crimson Amulet`. The 547 blocks and their tags are unchanged, but every tier has 3 fewer active blocks. For example, the `endgame->normalcraft->economy` groups are switched off, and `xenotiering` s/d and some essence/fragment tiers are switched on.
- **1.0.3b adds 10 names and drops one.** New: `Ancient` / `Faded` / `Weathered Crisis Fragment`, `Sevira's First` / `Second` / `Third Signet` (all six in `fragments->generic` tier s), and the uniques bases `Construct Hammer`, `Marching Mace`, `Studded Boots`, `Sturdy Crossbow`. `Sacred Bloom` is no longer named. **`Expedition Logbook` lost its own block:** `maplike->special` `logbookshigh` (`Class == "Expedition Logbook"`) is gone, and the logbook is now a `BaseType` in `fragments->generic` tier a, with the same style and sound. A hand edit keyed on `logbookshigh` has nothing to attach to. The sections are renumbered: Uniques `[[2800]]`, Splinters/Tablets/Fragments `[[2900]]`, Misc Map Like `[[3000]]`.
- 546 blocks per tier in 1.0.3b (547 in 1.0.0a–1.0.3; 0.10.3: 511). Line numbers quoted elsewhere in this file are 0.10.3's (`POE2_0_0_5.filter`) — re-derive them for a 1.0 file.

## Operators and quoting — load-bearing

- **`BaseType ==` is EXACT; bare `BaseType` is SUBSTRING**, and the substring form is used deliberately (131 `==` vs 49 bare; `Class ==` 178 vs 1 bare at L4113).
  **Never normalize bare → `==`.** 27 of the 49 depend on substring matching:
  - L3469 `BaseType "Liquid "` and L3711 `BaseType "Omen "` — **the trailing space inside the quotes is load-bearing.**
  - L2327 `"Legacy of"`, L2473 `"Idol" "Rune" "Soul Core"`, L3553 `"Catalyst"`, L3631 `"Essence"`, L4342-4523 flask tier prefixes.
- **`Rarity` is always a bare space-separated list** (`Rarity Normal Magic Rare`) — 117/117, zero operators. House convention.
- **`HasExplicitMod` is the only unspaced operator**: `>=1`, `>=5`, `>=7`. The number is a **count of how many of the listed mods must match**, not a comparison. `HasExplicitMod >=7 "a" "o" "e" "u" "i" "y"` is the vowel trick for "7+ affixes". Never normalize it to `>= 7`.
- Every other operator (1105 lines) is spaced both sides: `Sockets >= 3`, `AreaLevel >= 65`, `Class == "…"`.

## Colors

- `SetTextColor` / `SetBorderColor` / `SetBackgroundColor` take **inline literal integers only** — no hex, no variables.
- Both RGBA (505) and RGB-with-implicit-alpha (123) forms are valid. **Leave lines in the form they are already in**; a missing 4th component is not a bug.
- `SetBackgroundColor 20 20 0 0` (30×, all on `Hide` blocks) is **alpha 0 = invisible**, not black. Never "fix" it to 255.
- **`MinimapIcon` and `PlayEffect` colors are named enums, not RGB:** `Blue Brown Cyan Green Grey Orange Pink Purple Red White Yellow`. Case-sensitive — `Gray` is a load-time parse error.
- `MinimapIcon <size> <color> <shape>` — size ∈ `{0,1,2}` only. Shapes in use: `Circle Diamond Hexagon Square Star Triangle Cross Kite Pentagon UpsideDownHouse`.

Semantic palette: `0 240 190 255` mint = exotics/notable (34×, all `!exotics_*`) · `20 240 240` cyan = gems · `255 0 255 255` magenta background = the 10 `!utility_unknownitem` catch-alls.

## Whitespace — do not reformat

- **CRLF throughout** (5172/5172), trailing CRLF, no BOM.
- Indentation is **one tab or nothing**. Zero space-indented lines; zero lines with 2+ tabs.
- **All 135 active `CustomAlertSound` lines sit at column 0**, always the last body line of their block, belonging to the block *above*. This is correct. Do not indent them, and do not treat a column-0 line as a block boundary.
- 183 other body lines are also at column 0. Blocks at L942 and L1192 have their entire body at column 0.
- Any editor that expands tabs or normalizes to LF rewrites all 5172 lines and destroys hash-comparison against the deployed copy.

## Sounds

The filter references exactly 7 mp3s. All are present in `poe2/0.5/`.

| File | Active refs | Role |
|------|-------------|------|
| `3uniques.mp3` | 64 | general "valuable" (**not** uniques-only) |
| `2currency.mp3` | 29 | currency |
| `sound1.mp3` | 15 | |
| `1maybevaluable.mp3` | 15 | |
| `sound2.mp3` | 8 | |
| `6veryvaluable.mp3` | 2 | |
| `4maps.mp3` | 2 | |

- `CustomAlertSound "<file>.mp3" <volume>` — volume always present: `300` ×133 (max), `100` ×2 (L4040, L4050, both splinters).
- Filenames resolve **relative to the folder holding the loaded `.filter`**, not this repo.
- **27 commented-out `#CustomAlertSound` lines** all sit inside fully-disabled `#Show` blocks. They are *not* user-muted sounds — stripping the `#` orphans a directive onto the previous block. Anchor counts on `^CustomAlertSound`.
- **Built-in `PlayAlertSound` used only 4×**, all `PlayAlertSound 5 300`, on high-tier Waystone `Show`s (L3067, L3078, L3125, L3134). These are the only alerts that fire without an asset file — which is why maps still make noise when currency has gone silent.
- 9 active `DisableDropSound True` (L1919, 2258, 3318, 4347, 4357, 4367, 4377, 4387, 5154).
- Orphan mp3s in `poe2/0.5/`: `sound2_rag`, `sound3`, `sound4`, `sound5`, `sound7`, `sound8`, `Voiceline_Little_Princess_JP_072`. **`sound3/4/7/8` are referenced by `oMySelf.filter` in the game folder** — deleting them breaks that filter.
- `poe2/0.5/ReadMe.txt` is the correct manifest. The copy in the game folder is **stale** (lists `5highmaps.mp3` and `Stefan Gold_2currency.mp3`, which have zero hits in this filter). Ignore it.

## Semantics for automated analysis

Rules `src/engine/*.ts` had to encode to reason about this filter correctly. Discovered the hard way; verified against the real file; exactly where a future analysis (human or automated) gets it wrong.

| Rule | Detail |
|------|--------|
| `Continue` breaks first-match-wins | See Ordering above. The block that decides an item's outcome is the first **match without a `Continue`** — not the first match. |
| Bare `BaseType`/`Class` is substring, `==` is exact | See Operators above. A bare condition can match text no editor would expect — `BaseType "Omen "` (L3711) also substring-matches the weapon name "Omen Sceptre", not just omens. |
| `HasExplicitMod >=N` is a mod **count**, not a numeric threshold | See Operators above. `HasExplicitMod >=7 "a" "o" "e" "u" "i" "y"` (L3063, L3109) means "7+ of these strings appear among the item's mods", not "some mod value >= 7". |
| `Class == S` AND `BaseType == B` does **not** imply `B ⊆ S` | Co-occurrence of a name in a `BaseType ==` list is not evidence of its `Class` — the block simply never fires for a listed item that isn't also in `S`. Treating co-occurrence as class evidence produced 3 separate wrong design decisions during engine development (see `src/engine/itemset.ts`, "Class resolution" comment) before landing on: assert only when the class evidence is a singleton or consistently-nested set, else answer `unknown`. |
| Two rules fire for (almost) every item of a rarity | L424 `TwiceCorrupted True` + `Rarity Rare`, no `BaseType`/`Class` — matches any twice-corrupted rare, regardless of item type. L1890 `AlwaysShow True` + `Rarity Normal Magic Rare` + `Class == [21 equipment classes]` — matches any Normal/Magic/Rare item of those 21 classes. Any per-item analysis that skips these two will be wrong for a large share of items. |
