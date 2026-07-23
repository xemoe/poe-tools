// src/ui/economy/data.ts -- how the economy page reads its committed snapshot
// data and shapes it for the table. Pure data helpers; no DOM, no React.
//
// The data files (tools/economy.<game>.js, written by `npm run economy`) are
// classic scripts that assign window.FC_ECONOMY.<game>. They are EXTERNAL
// input to this page -- validated through the engine's isEconomySnapshot at
// the boundary, never trusted because they are usually generated correctly.
import type { EconomyEntry, EconomyLine, EconomySnapshot } from "../../engine/economy"
import type { Game } from "../../engine/game"
import type { Outcome, Style } from "../../engine/types"
import { engine } from "../fc"

/** One table row: the evaluable entry plus its computed outcome. */
export interface EconomyRow extends EconomyEntry {
  id: number
  outcome: Outcome
}

export function readSnapshot(game: Game): EconomySnapshot | null {
  const scope = globalThis as { FC_ECONOMY?: Record<string, unknown> }
  const raw = scope.FC_ECONOMY?.[game]
  return engine().isEconomySnapshot(raw) ? raw : null
}

// Pricing-unit shorthand, matching how the community writes prices.
const UNIT_SHORT: Record<string, string> = { chaos: "c", divine: "div", exalted: "ex" }

export function unitShort(primary: string): string {
  return UNIT_SHORT[primary] ?? primary
}

export function fmtValue(v: number): string {
  if (v >= 1_000_000) return `${(v / 1_000_000).toFixed(1)}M`
  if (v >= 10_000) return `${Math.round(v / 1_000)}k`
  if (v >= 1_000) return `${(v / 1_000).toFixed(1)}k`
  if (v >= 10) return v.toFixed(0)
  if (v >= 1) return v.toFixed(1)
  // A positive price must never round to "0.00" -- it labels the floor of the
  // heatmap's LOG legend, where zero is impossible by construction. toFixed
  // with computed decimals, NOT toPrecision: toPrecision(1) flips to
  // scientific notation ("1e-7") below 1e-6, which would garble the column.
  if (v > 0 && v < 0.005) return v.toFixed(Math.min(100, -Math.floor(Math.log10(v))))
  return v.toFixed(2)
}

/** Percent text for the 7d column. Four-digit-plus swings (poe.ninja reports
 * +5000% on fresh-league items) compact to a "k" suffix so the cell stays ONE
 * short token that never wraps; everything else keeps one decimal. toFixed
 * carries the minus sign; the caller adds the "+". */
export function fmtChange(change: number): string {
  return Math.abs(change) >= 1000 ? `${(change / 1000).toFixed(1)}k%` : `${change.toFixed(1)}%`
}

const isUsableRate = (rate: number | undefined): rate is number =>
  rate !== undefined && Number.isFinite(rate) && rate > 0

/** The units the page can display prices in: the snapshot's primary first,
 * then every other currency with a usable conversion rate, in snapshot order
 * (poe1: chaos, divine; poe2: divine, exalted, chaos). Drives the Value unit
 * toggle -- a single-select choice, exactly one unit at a time. */
export function displayUnits(snapshot: EconomySnapshot): string[] {
  const rated = Object.keys(snapshot.rates).filter(
    (unit) => unit !== snapshot.primary && isUsableRate(snapshot.rates[unit]),
  )
  return [snapshot.primary, ...rated]
}

/** Multiplier turning a price in `snapshot.primary` units into `unit`: 1 for
 * the primary itself, the snapshot rate for a rated unit, null when no usable
 * rate exists (callers fall back to the primary, never guess). */
export function unitRate(snapshot: EconomySnapshot, unit: string): number | null {
  if (unit === snapshot.primary) return 1
  const rate = snapshot.rates[unit]
  return isUsableRate(rate) ? rate : null
}

/** Rewrites the min-value input's TEXT when the display unit changes, so a
 * typed threshold keeps meaning the SAME price -- the unit toggle must never
 * change which rows survive. Non-numeric/empty/zero text passes through
 * untouched. Both rates are primary->unit multipliers (unitRate). */
export function rescaleThreshold(text: string, fromRate: number, toRate: number): string {
  const n = Number(text)
  if (text.trim() === "" || !Number.isFinite(n) || n === 0) return text
  const scaled = n * (toRate / fromRate)
  // Six significant digits in plain decimal notation: toFixed with computed
  // decimals, NOT toPrecision (which flips to scientific below 1e-6 and would
  // garble the input box). Trailing zeros trimmed only after a decimal point.
  const decimals = Math.max(0, 5 - Math.floor(Math.log10(Math.abs(scaled))))
  const fixed = scaled.toFixed(Math.min(100, decimals))
  return fixed.includes(".") ? fixed.replace(/0+$/, "").replace(/\.$/, "") : fixed
}

/** The min-value input's default: "1 divine" written in `unit` -- "" when the
 * snapshot cannot price a divine in that unit (no default beats a wrong one). */
export function oneDivineIn(snapshot: EconomySnapshot, unit: string): string {
  const div = unitRate(snapshot, "divine")
  const to = unitRate(snapshot, unit)
  return div !== null && to !== null ? rescaleThreshold("1", div, to) : ""
}

/** The alert sound an outcome plays, as the sound filter's option key -- the
 * custom file name ("3uniques.mp3") or "#id" for a built-in PlayAlertSound,
 * null when it plays none. Custom wins when a block carries both, matching
 * the chip annotations (OutcomeExtras). Structurally typed so tests feed it
 * minimal fixtures. */
export function soundKey(outcome: { style: Pick<Style, "sound" | "builtinSound"> }): string | null {
  if (outcome.style.sound) return outcome.style.sound.file
  if (outcome.style.builtinSound) return `#${outcome.style.builtinSound.id}`
  return null
}

/** Compact, filter-relevant facts for the Facts column ("6L", "T16", "ilvl 86"). */
export function factsFor(line: EconomyLine): string[] {
  const out: string[] = []
  if (line.links) out.push(`${line.links}L`)
  if (line.gemLevel !== undefined) out.push(`lvl ${line.gemLevel}${line.gemQuality ? `/${line.gemQuality}` : ""}`)
  if (line.mapTier) out.push(`T${line.mapTier}`)
  if ((line.ninjaType === "BaseType" || line.ninjaType === "ClusterJewel") && line.levelRequired) {
    out.push(`ilvl ${line.levelRequired}`)
  }
  if (line.corrupted) out.push("corrupted")
  // Gem variants ("5c", "20/20c") are already covered by the lvl/quality fact;
  // everything else ("Crusader", "Atlas") is worth naming as-is.
  if (line.variant && !/^\d/.test(line.variant)) out.push(line.variant)
  if (line.variants && line.variants > 1) out.push(`×${line.variants} variants`)
  return out
}

export interface SourceStat {
  source: string
  count: number
  value: number
}

/** Per-source (poe.ninja bucket) row counts + summed value, sorted biggest
 * count first (name breaks ties) so the source pills render in a stable,
 * meaningful order. Structurally typed to just the fields it reads, so tests
 * feed it minimal fixtures without faking whole EconomyRows. */
export function countBySource(
  rows: readonly { line: Pick<EconomyLine, "ninjaType" | "value"> }[],
): SourceStat[] {
  const bySource = new Map<string, SourceStat>()
  for (const r of rows) {
    const existing = bySource.get(r.line.ninjaType)
    if (existing) {
      bySource.set(r.line.ninjaType, {
        ...existing,
        count: existing.count + 1,
        value: existing.value + r.line.value,
      })
    } else {
      bySource.set(r.line.ninjaType, { source: r.line.ninjaType, count: 1, value: r.line.value })
    }
  }
  return [...bySource.values()].sort(
    (a, b) => b.count - a.count || a.source.localeCompare(b.source),
  )
}

/** Median item value per source over ALL rows -- it sets each source card's
 * heat tint on the SAME scale as the table cells. Median, not mean or total:
 * one mirror-tier outlier must not repaint a bucket of 1c items, and a sum
 * would sit outside the per-item scale's domain (a different measure needs a
 * different hue per the two-sequential-contexts rule). */
export function medianBySource(
  rows: readonly { line: Pick<EconomyLine, "ninjaType" | "value"> }[],
): Map<string, number> {
  const bySource = new Map<string, number[]>()
  for (const r of rows) {
    const values = bySource.get(r.line.ninjaType)
    if (values) values.push(r.line.value)
    else bySource.set(r.line.ninjaType, [r.line.value])
  }
  const medians = new Map<string, number>()
  for (const [source, values] of bySource) {
    const sorted = [...values].sort((a, b) => a - b)
    const mid = Math.floor(sorted.length / 2)
    medians.set(source, sorted.length % 2 === 1 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2)
  }
  return medians
}

export interface VerdictCounts {
  show: number
  hide: number
  uncertain: number
  hiddenValue: number
}

export function countVerdicts(rows: EconomyRow[]): VerdictCounts {
  const counts: VerdictCounts = { show: 0, hide: 0, uncertain: 0, hiddenValue: 0 }
  for (const r of rows) {
    counts[r.outcome.visibility]++
    if (r.outcome.visibility === "hide") counts.hiddenValue += r.line.value
  }
  return counts
}
