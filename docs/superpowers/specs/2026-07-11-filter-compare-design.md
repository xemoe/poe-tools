# Filter Compare — design

**Date:** 2026-07-11
**Status:** approved

## Problem

Compare my PoE2 loot filter against someone else's and answer four questions:

1. What does their filter show that mine hides (and vice versa)?
2. How does each filter style and sound the same item?
3. Which filter is stricter overall?
4. Where do our rules actually differ?

Other filters are *mostly* NeverSink-family but not always, so the tool must not fall apart on a third-party or hand-written filter.

## Why a semantic engine

Two versions of a NeverSink filter align cleanly on their `$type->`/`$tier->` tags. A filter from a different author has no shared key — different ordering, grouping, and naming — so a rule-level diff produces mostly noise, and it cannot answer question 1 in terms of real items at all.

So the backbone is **behavioural**: run both filters against a set of items and compare the outcomes. Tag-based rule diffing is layered on top and activates only when both files carry NeverSink tags. The tool degrades gracefully rather than breaking.

## Deliverable

`tools/filter-compare.html` — a single self-contained file. Double-click to open; drag a `.filter` into each of two drop zones. No install, no server, no build step, no network. Sharing it means sending one file.

This preserves the repo's zero-toolchain property (see `CLAUDE.md`).

## Architecture

Six units, each independently testable, in a straight pipeline.

### 1. Parser — text → `Block[]`

```
Block {
  kind: 'Show' | 'Hide'
  enabled: boolean            // false for #-prefixed (generator-disabled) blocks
  tag: { type, tier, style } | null
  conditions: Condition[]
  actions: Action[]
  line: number                // 1-indexed, for citing back to the file
  raw: string
}
```

Must handle this filter's real quirks (all verified against `0.5/POE2_0_0_5.filter`):

- **Column-0 body lines belong to the block above.** All 135 active `CustomAlertSound` lines are unindented. A column-0 line is *not* a block boundary — only `^Show` / `^Hide` / `^#Show` / `^#Hide` are.
- **Disabled blocks** are `#`-prefixed on *every* line. Parse them, mark `enabled: false`, exclude from evaluation. They are 1541 lines — over a third of the file.
- **The tag is optional.** L3315 is a bare `Hide` with no tag.
- **Actions may precede conditions** (also L3315). Do not assume order.
- **Unknown keywords do not crash the parse.** They are recorded and surfaced (see Error handling).

### 2. Item-set derivation

Scan the `BaseType` / `Class` conditions of **both** filters:

- `BaseType == "X"` → concrete item named `X`.
- Bare `BaseType "X"` → **substring pattern**. Expand against the pool of concrete names gathered from both files. `"Liquid "` and `"Omen "` carry load-bearing trailing spaces; match on the raw string, never a trimmed one.
- `Class == "X"` → a class-level entry, used when no concrete base is known.

**Patterns that expand to nothing become pattern-items.** If no filter ever names a matching base exactly, the pattern still enters the item set as a synthetic item displayed as e.g. `Liquid …` (pattern). Without this, any item family that both filters only ever reference by substring would silently disappear from the comparison — the tool would omit real differences and look clean. A pattern-item matches a `BaseType` condition iff the condition's substring relation holds against the pattern.

> **Amended (implementation).** This paragraph used to end: "*where that is undecidable it evaluates to `unknown` and the item lands in the `uncertain` bucket*." **That is no longer true, and stating it was itself the failure this branch exists to prevent.** Most instances are *proved* outright from the one premise a pattern-item gives us (its string `P` is a substring of the item's real, unseen name `N`): an exact `BaseType == v` where no listed `v` contains `P` is decidably **false**; a bare `BaseType v` where some listed `v` is a substring of `P` is decidably **true**. Whatever survives both proofs is a genuine, irreducible **fact about the item** — the *same* fact for both filters — so it belongs in the **shared world** (§5), pinned there exactly like `HasExplicitMod`, not stranded inside one filter's evaluation. Left intra-filter, two *identical* filters could not prove they agreed on a pattern-item, and the real filter's 6 pattern-items sat permanently in `uncertain`: a noise floor under **every** comparison, which a comment-only edit dragged 6 phantom rows behind. Measured after the fix: the 6 pattern-items land in `uncertain` **zero** times.

**Class resolution — candidate sets, not a single class.**

Evaluating a `Class` condition requires knowing an item's class, but most blocks name a `BaseType` alongside a *set* of classes, not one. NeverSink's currency rules, for instance, pin `Class == "Incubators" "Stackable Currency"` across every currency tier.

Resolving only when a block names exactly one class was measured on the real filter and **fails badly: 269 of 1170 items (23%) resolve, and `Divine Orb`, `Chaos Orb`, `Exalted Orb` and `Mirror of Kalandra` all come back unresolved** — so the tool's headline question ("what currency do they show that I hide?") would answer `uncertain` for the most important items in the game.

Cross-block **intersection** was measured too, and is worse (264 resolved, zero new). It is also unsound in principle: a block's `BaseType` list may name items whose class is *not* in that block's `Class` list — the block simply does not fire for them. Co-occurrence is a weak signal, not a constraint.

The resolution is to stop resolving one true class and keep the ambiguity explicitly:

Each item carries `classCandidates: string[] | null`. `null` means no block gives any class information.

**Deriving the candidate set — "smallest wins" alone is unsound.** Measured on the real filter: NeverSink emits the *same* 60-name `BaseType` list in two sibling blocks split by **disjoint** class sets — a 7-class set (Body Armours, Bows, Crossbows, Quarterstaves, Staves, Talismans, Two Hand Maces) and a 10-class set (Boots, Bucklers, Foci, Gloves, Helmets, One Hand Maces, Sceptres, Shields, Spears, Wands). Neither is a dedicated block; they partition the list by equipment slot, and only one ever fires per item. Picking the smaller set assigns all 106 items the 7-class set — so `Tawhoan Tower Shield` would get candidates that **exclude `Shields`**, and the evaluator would confidently answer `false` to `Class == "Shields"` for an item that is a shield. **A confident wrong answer is worse than an honest `unknown`** — it silently moves an item into the wrong show/hide bucket, which is the exact failure this whole design exists to prevent.

The rule must therefore distinguish *specific* evidence from *conflicting* evidence. Given all distinct `Class` sets among enabled blocks naming the item via an exact `BaseType ==`:

**The governing fact: co-occurrence is not membership.** A block matches `Class ∈ S` **AND** `BaseType ∈ B`. An item in `B` need not be in `S` — the block simply never fires for it. So an item appearing in a block's `BaseType` list tells us *nothing certain* about its class. Every rule below is therefore a heuristic, and must assert only where the filter's authoring convention makes it safe.

1. **A singleton set wins.** A block naming exactly one class is a dedicated claim about this item. `Emerald` → `['Jewels']`, immune to the 10-class catch-all that also lists it. (Several *differing* singletons is conflicting evidence — fall to case 4.)
2. **Exactly one distinct set → use it.** `Divine Orb`'s only class-bearing block is the currency rule, so `['Incubators','Stackable Currency']` stands, and the currency block decides `true` with no guess.
3. **One set is a subset of all the others → use it** (nested, consistent evidence; the narrowest is the most specific).
4. **Otherwise the evidence conflicts → `null` (unknown).**
5. **No `Class`-bearing block → `null`.**

**Case 4 must be `null`, not a union.** A union assumes "the item is one of these," which is exactly the co-occurrence fallacy. Measured: `Unset Ring`, `Diamond`, `Timeless Jewel`, `Silver Charm` and the Tablets appear only in the disjoint 7-vs-10 "exceptional tier" equipment lists, whose union contains **no** `Rings`, `Jewels`, `Charms` or `Tablet` entry at all. A union would hand the evaluator a candidate set excluding the item's true class, and `Class == "Rings"` on an actual ring would resolve to a confident **`false`** — silently filing it in the wrong bucket. `null` yields `unknown` instead.

Only cases 1–3 assert anything. Case 4 declines to. The cost is a larger `uncertain` bucket (~9% of items); the benefit is that no item is ever confidently misclassified. That trade is the whole point of this tool.

A `Class` condition is then evaluated against the candidate set, tri-state:

| Relation | Result |
|---|---|
| every candidate satisfies the condition | `true` |
| no candidate satisfies it | `false` |
| some do, some don't | `unknown` |

`Divine Orb`'s candidates are `{Incubators, Stackable Currency}`; the currency block's `Class == "Incubators" "Stackable Currency"` accepts **both**, so it decides `true` — no uncertainty, and no guess about which of the two it actually is. A `Class == "Rings"` check has no overlap, so it decides `false`. Only genuine partial overlap yields `unknown`.

This never asserts a class the filters do not support. It merely stops discarding what they do.

**Coverage is still reported and still load-bearing:** how many items got a single candidate, how many got a multi-candidate set, how many got none, and how many patterns expanded to zero. If resolution degrades, it degrades visibly.

**Known limit:** a rule scoped only by class (e.g. all Body Armours) yields a class-level result, not per-item results. Accepted — it needs no external item database, works offline, and cannot go stale on a patch.

### 3. Context

User-settable, because visibility is meaningless without it:

`areaLevel`, `itemLevel`, `rarity`, `quality`, `sockets`, `stackSize`, `corrupted`, `twiceCorrupted`, `mirrored`, `identified`, `enchanted`, `waystoneTier`.

Default preset: endgame — area 80, ilvl 80, Rare, quality 0, sockets 0, stack 1, not corrupted, not twice-corrupted, not mirrored, identified, not enchanted, waystoneTier 0 (not a waystone).

**The boolean item-states are context, not unknowns — this is load-bearing.** Marking them undecidable was measured to destroy the tool: 1117 of 1170 items (95.5%) came back `uncertain`. The cause is a single early rule —

```
Show # $tier->twicecorruptedrare
	TwiceCorrupted True
	Rarity Rare            <- no BaseType, no Class: applies to EVERY Rare item
```

— which, with `TwiceCorrupted` undecidable, "might match" every Rare item and poisons the entire evaluation before any real rule is reached. But it is not genuinely unknown: the context already pins `corrupted: false`, and an uncorrupted item cannot be twice-corrupted.

So these are pinned by context, and the engine enforces the implication `corrupted === false ⇒ twiceCorrupted === false`.

**Genuinely undecidable** (no data can settle them from a base name): `HasExplicitMod`.

> **Amended (implementation, and again at the final review).** This list originally also held `UnidentifiedItemTier`, `GemLevel`, `DropLevel`, `IsVaalUnique`, `HasVaalUniqueMod`, `Height`, `Width`, `AlwaysShow`, `BaseArmour`, `BaseEvasion` and `BaseEnergyShield`. Every one of them is a **pinnable item state**, not an unknowable fact, and leaving them undecidable was measured to be actively harmful — `AlwaysShow True` alone (L1890) poisoned every equipment item, exactly as `TwiceCorrupted` had. They are all context knobs now.
>
> `BaseArmour` / `BaseEvasion` / `BaseEnergyShield` were the last three, and they were worse than harmful: the comparator never enumerated them as world facts, so a filter using one made `FC.evaluate` return `uncertain` inside a world the comparator believed was fully pinned — which trips the engine-bug backstop, so the UI showed **“Internal error” and no results at all.** They are valid PoE2 keywords (`docs/filter-dsl.md`) sitting in 72 disabled lines of the real filter, one FilterBlade toggle from being live. Defaults: 0.

This matters concretely: `0.5/POE2_0_0_5.filter` hides *all* Rare gear at `AreaLevel >= 65` (L2251) and all Normal/Magic gear likewise (L1912). The same item is shown while levelling and hidden in maps. A tool without a context knob would be wrong half the time.

### 4. Evaluator — `(item, context, Block[]) → Outcome`

PoE2 semantics, which are **not** plain first-match-wins:

```
for block in blocks where block.enabled:
    if all conditions match:
        accumulate block.actions into style
        if block has Continue:  keep going          # 39 blocks do this
        else:                   stop                # this is the deciding block
```

`Continue` blocks (39 of them, all in decorator sections) apply styling and fall through. The *deciding* block is the first match without `Continue`.

```
Outcome {
  visibility: 'show' | 'hide' | 'uncertain'
  style: { textColor, borderColor, bgColor, fontSize, minimapIcon, beam, sound }
  decidedBy: Block | null
  accumulated: Block[]        // the Continue chain that styled it
  uncertainBecause: Condition[] | null
}
```

**The honesty mechanism.** Condition evaluation is **tri-state**: `true` / `false` / `unknown`. A tool that guesses will confidently report "they show this, you hide it" when it does not know. Fewer confident answers beat plausible-sounding wrong ones. This is the single most important property of the design.

**But `unknown` must not be contagious — explore both worlds.** A naive engine that gives up the moment a block *might* match is uselessly pessimistic. Measured: with `Class` unknown, the single early rule

```
Show # $type->questlikeexception
	Class == "Instance Local Items" "Quest Items"    <- no BaseType
```

returned `uncertain` for 560 of 1170 items — **including all 272 uniques**, making "what uniques do they show that I hide?" unanswerable.

When a block's match hinges on an `unknown`, there are exactly two possible worlds: it matches, or it does not. Evaluate **both**:

- **World A** — the block matches: apply its actions; if it has `Continue`, keep walking, else it decides.
- **World B** — the block does not match: continue from the next block.

Then:

| Outcome | Result |
|---|---|
| both worlds agree on show/hide | that visibility, **decided** — no guess was made |
| the worlds disagree | `uncertain`, with the deciding condition recorded |

For a unique item, world A is "the quest rule shows it" and world B is "fall through to the uniques rule, which also shows it." Both say *show*, so it is decidably shown — without ever assuming whether it is a quest item.

This is exhaustive over the possibilities, not a heuristic. `uncertain` now means precisely what it should: **the possible worlds genuinely disagree**, so the answer is not knowable. Where the worlds agree on visibility but differ on *styling*, visibility is reported as decided and the style is flagged as not fully determined.

> **Amended (implementation).** "Branching is bounded: cap the `unknown` branch points explored per item (16)" — there is no cap, because there is no search. Visibility from block *i* onward depends only on *i*, so the reachable-visibility set is an exact linear dynamic program over the blocks. The cap it replaced was reporting a *resource limit* as if it were an answer: a chain of 20 ambiguous `Continue` blocks that provably all lead to the same visibility came back `uncertain`. The per-item **world** enumeration (classes × 2^facts) is still bounded, and an item exceeding it is still reported `uncertain` and said so — never silently sampled.

**Genuinely undecidable conditions** (no context can settle them): `HasExplicitMod`, and `BaseType` against a pattern-item. These produce `unknown` — which the two-world search then resolves wherever the worlds agree.

**A third source of `unknown`: an unevaluatable block.** Per Error handling below, a body line the parser cannot read marks its block *unevaluatable*. Such a block can neither be confidently matched nor confidently skipped, so it is an `unknown` branch point like any other — **never** an unconditional match. (Dropping the unreadable line and firing the block anyway is how a `Show` gated on an unknown keyword silently became a `Show` for everything.)

Operator semantics that must be implemented exactly, not normalised:

- `BaseType ==` is exact; bare `BaseType` is **substring**. 27 rules depend on the substring form.
- `HasExplicitMod >=N` is a **count of how many of the listed mods must match**, not a numeric comparison. (It is also `unknown` in practice — no mod data.)
- `Rarity` is a bare space-separated set membership test, never an operator.

### 5. Comparator — compare *in the same world*, not verdict-vs-verdict

Naively comparing each filter's final verdict throws the answer away. Measured: 562 of 1170 items have a genuinely unknowable visibility (mostly because their class is unresolvable). Comparing `uncertain` against `uncertain` yields `uncertain` — so nearly half the comparison would be non-answers, **including all the uniques.**

But the question is not "what does each filter do?" — it is "**where do they differ?**" And the unknown facts (what class is this item? does it have 7 mods?) are properties of the **item**, identical for both filters. So both filters must be evaluated under the **same** assumed world, and the *comparison* judged world by world:

> For every possible world `w`, compute `bucket(A(w), B(w))`.
> If every world yields the **same bucket**, that bucket is **decided** — even when the visibility itself is not.
> Only if the bucket differs across worlds is the row `uncertain`.

A unique with an unresolvable class: in the world where it is a quest item, both filters show it; in the world where it is not, both hide it. The visibility is unknowable in isolation, but in **both** worlds the two filters **agree** — so the row is decidedly "no difference." The answer survives even though the verdict does not.

**Every unknown is a fact about the ITEM — so every unknown is shared, and belongs in the world, not inside one filter.**

This is the load-bearing correction. Leaving unknowns *inside* each filter's evaluation lets two filters that behave in exactly opposite ways both return `uncertain` and be mistaken for agreement. Measured: a filter that shows-if-X and a filter that hides-if-X — total disagreement — compared as "no difference." A false "no difference" is the worst failure this tool can produce.

So unknowns are pushed out into the world, and **inside a world both filters are fully decided**, making the comparison exact.

1. **Pin what the user can pin — context.** `AlwaysShow`, `UnidentifiedItemTier`, `GemLevel`, `DropLevel`, `Width`, `Height`, `IsVaalUnique`, `HasVaalUniqueMod` join the context bar with sensible defaults (all false / 0 / 1×1). `AlwaysShow` alone was poisoning every equipment item, exactly as `TwiceCorrupted` did before it.

2. **Enumerate what remains — the world set.** Per item:
   - **Class**: `classCandidates` if non-null; otherwise every class-name string appearing in **any** `Class` condition across both filters — **including the values of bare/substring `Class` conditions** — plus one sentinel class named nowhere.
     Harvesting only from `Class ==` was measured to make `Class "Map Fragments" "Tablet"` (L4113) *dead code for every item, always*: flipping that rule `Show`→`Hide` in the real filter produced **zero** detected difference.
   - **`HasExplicitMod`**: each distinct condition instance reachable for the item is an independent boolean fact.

3. Evaluate **both** filters under each world. Within a world there are no unknowns, so both sides decide. Compare the buckets. Same bucket in every world → decided. Different bucket in any world → `uncertain`.

Bound the enumeration (classes × 2^facts). If an item exceeds the bound, report it `uncertain` and **say so** — never silently sample.

There is no "both uncertain therefore they agree" rule. It does not exist, because within a world nothing is uncertain.

**This is forced by the tool's own acceptance test.** Loading one filter into *both* drop zones must report zero differences and zero uncertainty. Verdict-vs-verdict comparison fails that trivially — it would report 562 uncertain rows for a filter compared against itself. Same-world comparison passes it by construction, because identical filters in identical worlds produce identical outcomes.

Bucket each item:

| Bucket | Meaning |
|--------|---------|
| `onlyTheirsShows` | they show it, I hide it — **drops I am missing** |
| `onlyMineShows` | I show it, they hide it |
| `bothShowDiffer` | **both show it**, but style or sound differs |
| `bothHideSoundDiffer` | **both hide it**, but one silences the drop sound and the other does not — invisible, and *audible* |
| `bothShowSame` | both show it, identical treatment |
| `bothHide` | both hide it, and both treat its drop sound the same way |
| `agreeVisibilityUnknown` | **no difference** — identical behaviour in every world — but the visibility itself varies between worlds, so *what* they agree on is not knowable |
| `uncertain` | the comparison itself depends on something the engine cannot decide |

> **Amended (final review).** `agreeVisibilityUnknown` is new, and it exists because the bucket and the *visibility* are two different questions. The original six treated a `bothShowSame` world and a `bothHide` world as compatible evidence and silently preferred `show` — so **556 of the real filter's 944 “both show, same styling” rows were items neither filter is known to show,** while the Uncertain tile read 0. The comparison was sound (they *do* agree in every world); the label and the totals were not.
>
> Consequently the strictness totals credit a filter with **showing** an item only when its visibility is decided — the same answer in every world — *and* that answer is `show`. Self-compared against the real filter this reads 388 shown / 220 hidden / 562 visibility-unknowable, which are exactly the numbers the evaluator alone reports for the same items. The comparator may not claim to know more than the evaluator does.
>
> `bothShowDiffer` means **both filters SHOW it**. A hide/hide pair with differing style is `bothHide`: real `Hide` blocks carry `SetFontSize`/`SetTextColor` extensively and none of it is visible in game.
>
> **Amended again (final review) — a hidden item is not a *silent* item.** Not comparing a hidden item's style went one field too far: it discarded the whole style object, and `DisableDropSound` is **audible**. The player hears (or does not hear) an item land whether or not its label is drawn, and silencing hidden trash is the directive's entire purpose — all 9 of the real filter's active `DisableDropSound True` lines sit on **enabled `Hide` blocks** and nowhere else, so the *only* place the directive can matter was exactly the place the comparator had gone deaf. Measured: deleting all 9 from an in-memory copy and comparing it against the original produced buckets **bit-identical to the unmodified control — zero differences reported** — while 8 hidden items genuinely changed their drop sound. So on a hide/hide pair exactly one field is compared, `disableDropSound` (still subject to the same style-pinnedness guard as any other style claim), and a real difference gets the honest `bothHideSoundDiffer` bucket. Visual-only style differences on a hidden item still collapse to `bothHide`.

Plus per-category totals (currency, uniques, waystones, gear, …) for the strictness summary.

### 6. Rule diff (conditional)

Active only when **both** files carry `$type->` tags. Aligns blocks on `(type, tier)` and classifies each as added / removed / changed (conditions, actions, or enabled-state). Skipped with an explanatory note otherwise.

## UI

- Two drop zones: **Mine** and **Theirs**.
- A context bar (preset dropdown + individual knobs).
- Four views, one per question:
  1. **Differences** — the `onlyTheirsShows` / `onlyMineShows` buckets. The primary view.
  2. **Side by side** — pick an item, see both filters' rendered label, colors, icon, beam, sound.
  3. **Strictness** — shown/hidden totals per category.
  4. **Rule diff** — tag-aligned, when available.
- An **Uncertain** count is always visible, never hidden in a corner.

Item labels are rendered approximately (colored chip, relative font size, border, icon glyph) — close enough to compare, not a pixel-accurate game mock.

## Error handling

Never fail silently, never guess.

- Lines the parser does not understand are collected and surfaced as a banner: *"N lines not understood"*, expandable to the actual lines. They are not dropped quietly.
- An unknown condition keyword marks its block unevaluatable; the block is listed rather than skipped.
- A file that yields zero blocks is reported as "this does not look like a filter", not rendered as an empty comparison.
- A missing/empty drop zone disables comparison rather than half-rendering.

## Testing

`tools/tests.html` — runs in the browser, no toolchain. Assertions run against the **real** `0.5/POE2_0_0_5.filter`, using the verified facts from the project analysis as a ready-made oracle:

| Assertion | Expected |
|-----------|----------|
| Active blocks | 293 (218 `Show`, 75 `Hide`) |
| Disabled blocks | 219 (200 `#Show`, 19 `#Hide`) |
| `Continue` statements | 39, each the last line of its block |
| Active `CustomAlertSound` lines | 135, all at column 0, attached to the block above |
| Distinct condition keywords | the 23 known ones, no more |
| `Minimal` blocks | 0 |
| Rare gear, area 82 | hidden, decided by L2251 |
| Rare gear, area 30 | not hidden by L2251 |
| Substring matching | `BaseType "Liquid "` matches `Liquid Emotion`; `BaseType == "Omen"` does not match `Omen of Amelioration` |
| Untagged block | L3315 parses, with `tag: null` |
| Class map coverage | ≥ 60 blocks pin an exact `BaseType` alongside a `Class` (verified) — the map must be built from all of them |

**The substring test that matters most.** `BaseType "Omen "` (L3711, trailing space) matches `"Omen of Chance"` — and *also* matches `"Omen Sceptre"`, a weapon, because the trailing space only requires a following word, not an item category. Likewise `BaseType "Liquid "` (L3469) matches `"Liquid Despair"` *and* `"Liquid Verisium"`, a rune. Both cross-category matches are real behaviour of the shipped filter and the engine must reproduce them exactly. An implementation that "helpfully" scopes substring matches to the expected item family would diverge from the game.

If the parser miscounts blocks, these fail immediately. That is the point.

## Out of scope

- Editing or writing filters. **Read-only.** The `.filter` is FilterBlade-generated and hand edits are destroyed on re-download (`CLAUDE.md`); this tool must never write to it.
- Comparing more than two filters at once.
- A bundled PoE2 item database.
- Pixel-accurate in-game rendering.

## Consequence for repo docs

`CLAUDE.md` currently states there are no tests and no build. Adding `tools/tests.html` makes the first half false. It must be updated in the same change, and must state that the tool is read-only with respect to the `.filter`.
