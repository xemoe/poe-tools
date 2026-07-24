// src/ui/lib/rowfilter.ts -- the compare page's item-filter brain. Pure: no
// DOM, no React, no engine calls. Everything here reads an ALREADY-COMPUTED
// Row and answers "does this survive the current filter?", so the filtering is
// unit-testable and costs nothing to re-run on every keystroke (~2.6k rows).
//
// The compare page is two-sided, and the controls are too: a status and a sound
// filter for YOUR filter and another pair for THEIRS. That is the whole reason
// this is not a copy of the economy page's single-verdict filter.
//
// Two epistemic points the helpers below refuse to blur:
//
// - VISIBILITY comes from `row.mineVisibility`/`row.theirsVisibility`, NOT from
//   `row.a.visibility`. `row.a` is one REPRESENTATIVE world; the per-side
//   fields are the aggregate across every enumerated world, with `null`
//   meaning "the worlds disagree, so this side's visibility is not knowable".
//   Filtering on the representative would claim a verdict the comparator
//   explicitly declined to make.
// - SOUND does come from `row.a`/`row.b`, because a sound is a STYLE and the
//   representative world's style is exactly what the page already draws in the
//   chips. `outcome.styleUncertain` flags when even that is not pinned; the
//   chip renders the ± mark for it, and this filter does not pretend otherwise.
import type { Buckets, Outcome, Row, Visibility } from "../../engine/types"
import { BUCKET_NAMES } from "../../engine/types"
import { soundKey } from "./outcome"

/** Which loaded filter a per-side control is talking about. */
export type Side = "mine" | "theirs"

export const SIDES: Side[] = ["mine", "theirs"]

/** Per-side visibility filter. "any" = not filtering. The other three mirror
 * Row.mineVisibility exactly, with `null` surfaced as "uncertain". */
export type StatusFilter = "any" | "show" | "hide" | "uncertain"

// The sound filter's fixed choices, same vocabulary as the economy page's:
// ALL = not filtering, ANY = plays something, NONE = silent. Specific sound
// keys ("3uniques.mp3", "#6") never collide with these three.
export const SOUND_ALL = "all"
export const SOUND_ANY = "any"
export const SOUND_NONE = "none"

// Category names for the two honest non-answers. Parenthesised so they can
// never collide with a real FilterBlade $type-> segment.
export const CATEGORY_UNDECIDED = "(no deciding rule)"
export const CATEGORY_UNTAGGED = "(untagged rule)"

/** The FilterBlade category that decided this outcome: the TOP-LEVEL segment of
 * the deciding block's `$type->` tag (`jewels->clustereco` -> `jewels`). The
 * top level is the whole point -- the full tags run to 105 distinct values on
 * the real PoE1 filter, which is a list, not a strip of cards. */
export function ruleCategory(outcome: Outcome | null): string {
  const block = outcome?.decidedBy
  if (!block) return CATEGORY_UNDECIDED
  const type = block.tag?.type
  if (!type) return CATEGORY_UNTAGGED
  return type.split("->")[0]
}

/** The categories a row belongs to: its deciding rule's category on each side,
 * deduped. Usually ONE -- two when the two filters reached the item through
 * differently-tagged rules, which is itself worth being able to see. A row with
 * two categories therefore counts once under each. */
export function rowCategories(row: Row): string[] {
  const mine = ruleCategory(row.a)
  const theirs = ruleCategory(row.b)
  return mine === theirs ? [mine] : [mine, theirs]
}

/** One side's KNOWN visibility. `null` (the worlds disagree) reads as
 * "uncertain" -- the same word the chips and the tiles use for it. */
export function sideVisibility(row: Row, side: Side): Visibility {
  const decided = side === "mine" ? row.mineVisibility : row.theirsVisibility
  return decided ?? "uncertain"
}

/** One side's alert sound as the sound filter's option key, or null for
 * silence. Reads the representative outcome -- see the header note. */
export function sideSound(row: Row, side: Side): string | null {
  const outcome = side === "mine" ? row.a : row.b
  return outcome ? soundKey(outcome) : null
}

export interface RowFilters {
  /** Substring match on the item name, case-insensitive. */
  query: string
  mineStatus: StatusFilter
  theirsStatus: StatusFilter
  /** SOUND_ALL / SOUND_ANY / SOUND_NONE, or one specific sound key. */
  mineSound: string
  theirsSound: string
  /** The single focused rule category; null = every category. */
  category: string | null
}

export const NO_ROW_FILTERS: RowFilters = {
  query: "",
  mineStatus: "any",
  theirsStatus: "any",
  mineSound: SOUND_ALL,
  theirsSound: SOUND_ALL,
  category: null,
}

export function hasRowFilters(f: RowFilters): boolean {
  return (
    f.query.trim() !== "" ||
    f.mineStatus !== "any" ||
    f.theirsStatus !== "any" ||
    f.mineSound !== SOUND_ALL ||
    f.theirsSound !== SOUND_ALL ||
    f.category !== null
  )
}

function matchesSide(row: Row, side: Side, status: StatusFilter, sound: string): boolean {
  if (status !== "any" && sideVisibility(row, side) !== status) return false
  if (sound === SOUND_ALL) return true
  const key = sideSound(row, side)
  if (sound === SOUND_ANY) return key !== null
  if (sound === SOUND_NONE) return key === null
  return key === sound
}

/** Every filter EXCEPT the category selection. Split out so the category cards
 * can show FACETED counts -- each card answers "how many of the current slice
 * live here?" no matter which single category is focused. */
export function matchesExceptCategory(row: Row, f: RowFilters): boolean {
  const q = f.query.trim().toLowerCase()
  if (q && !row.item.name.toLowerCase().includes(q)) return false
  return (
    matchesSide(row, "mine", f.mineStatus, f.mineSound) &&
    matchesSide(row, "theirs", f.theirsStatus, f.theirsSound)
  )
}

export function matchesCategory(row: Row, category: string | null): boolean {
  return category === null || rowCategories(row).includes(category)
}

export interface CategoryStat {
  category: string
  count: number
}

/** Per-category row counts, biggest first (name breaks ties) so the card strip
 * has a stable, meaningful order. A row spanning two categories counts under
 * both, so the counts can sum to MORE than the row total -- the strip says so. */
export function countByCategory(rows: readonly Row[]): CategoryStat[] {
  const counts = new Map<string, number>()
  for (const row of rows) {
    for (const category of rowCategories(row)) {
      counts.set(category, (counts.get(category) ?? 0) + 1)
    }
  }
  return [...counts]
    .map(([category, count]) => ({ category, count }))
    .sort((a, b) => b.count - a.count || a.category.localeCompare(b.category))
}

/** Every distinct sound ONE side actually plays across the item set -- that
 * side's specific dropdown options. Per-side on purpose: offering a sound the
 * other filter never plays would be a control that can only ever return zero. */
export function soundOptions(rows: readonly Row[], side: Side): string[] {
  const keys = new Set<string>()
  for (const row of rows) {
    const key = sideSound(row, side)
    if (key !== null) keys.add(key)
  }
  return [...keys].sort()
}

/** Re-groups a filtered row list into the same eight buckets FC.compare uses,
 * so the Differences and Side-by-side views can render a filtered slice through
 * their existing shapes. Built from BUCKET_NAMES, so a new bucket is present
 * here the moment the engine declares one. */
export function bucketize(rows: readonly Row[]): Buckets {
  const buckets = Object.fromEntries(BUCKET_NAMES.map((name) => [name, [] as Row[]])) as Buckets
  for (const row of rows) buckets[row.bucket].push(row)
  return buckets
}
