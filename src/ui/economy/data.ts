// src/ui/economy/data.ts -- how the economy page reads its committed snapshot
// data and shapes it for the table. Pure data helpers; no DOM, no React.
//
// The data files (tools/economy.<game>.js, written by `npm run economy`) are
// classic scripts that assign window.FC_ECONOMY.<game>. They are EXTERNAL
// input to this page -- validated through the engine's isEconomySnapshot at
// the boundary, never trusted because they are usually generated correctly.
import type { EconomyEntry, EconomyLine, EconomySnapshot } from "../../engine/economy"
import type { Game } from "../../engine/game"
import type { Outcome } from "../../engine/types"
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

/** "618.6c ≈ 1.0 div" -- the divine approximation only when it is >= 0.1 div
 * and a conversion rate actually exists (convertValue never guesses). */
export function approxSecondary(snapshot: EconomySnapshot, value: number): string | null {
  const to = snapshot.primary === "divine" ? "chaos" : "divine"
  const converted = engine().convertValue(snapshot, value, to)
  if (converted === null || converted < 0.1) return null
  return `≈ ${fmtValue(converted)} ${unitShort(to)}`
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
