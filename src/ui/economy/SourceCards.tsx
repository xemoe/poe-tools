// src/ui/economy/SourceCards.tsx -- the per-source counter strip: one pill per
// poe.ninja bucket, click to focus the table on it (multi-select; empty
// selection means "all"). This REPLACES the old Source dropdown -- same state,
// but the counts are visible before you click.
//
// Two deliberate behaviors:
// - Pill ORDER is frozen from the full row set (overall count desc), so pills
//   never jump around while the user types in the search box.
// - Pill COUNTS are faceted: they reflect every active filter EXCEPT the
//   source selection itself, so "filter to Hidden" turns the strip into
//   "where do my hidden items live?", and adding a second source stays possible.
//
// Keyboard: the strip is ONE tab stop (a toolbar). Arrow keys / Home / End
// move between pills -- PoE1 has 36 buckets, and 37 individual tab stops
// would bury every control after the strip.
import { useMemo } from "react"
import type { KeyboardEvent } from "react"
import { cn } from "@/lib/utils"
import { countBySource, fmtValue } from "./data"
import type { EconomyRow } from "./data"

interface SourceCardsProps {
  /** Every row of the loaded filter -- fixes the pill order. */
  rows: EconomyRow[]
  /** Rows surviving every filter except the source selection -- the counts. */
  facetRows: EconomyRow[]
  active: string[]
  unit: string
  onToggle: (source: string) => void
  onClear: () => void
}

function movePillFocus(event: KeyboardEvent<HTMLDivElement>) {
  if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return
  const pills = [...event.currentTarget.querySelectorAll<HTMLButtonElement>("button")]
  const current = pills.indexOf(document.activeElement as HTMLButtonElement)
  if (current === -1) return
  event.preventDefault()
  const next =
    event.key === "Home" ? 0
    : event.key === "End" ? pills.length - 1
    : event.key === "ArrowRight" ? Math.min(current + 1, pills.length - 1)
    : Math.max(current - 1, 0)
  pills[next].focus()
}

export function SourceCards({ rows, facetRows, active, unit, onToggle, onClear }: SourceCardsProps) {
  const overall = useMemo(() => countBySource(rows), [rows])
  const facet = useMemo(() => new Map(countBySource(facetRows).map((s) => [s.source, s])), [facetRows])

  if (overall.length === 0) return null

  return (
    <section className="mt-3" aria-label="Filter by source">
      <div
        role="toolbar"
        aria-label="Source filter pills"
        aria-orientation="horizontal"
        onKeyDown={movePillFocus}
        className="flex flex-wrap items-center gap-1.5"
      >
        <span className="mr-1 text-xs font-medium text-muted-foreground">Sources</span>
        <SourcePill
          label="All"
          count={facetRows.length}
          selected={active.length === 0}
          title="Show every source"
          tabbable
          onClick={onClear}
        />
        {overall.map((stat) => {
          const inFacet = facet.get(stat.source)
          const count = inFacet?.count ?? 0
          return (
            <SourcePill
              key={stat.source}
              label={stat.source}
              count={count}
              selected={active.includes(stat.source)}
              dim={count === 0}
              title={`${stat.source}: ${count.toLocaleString()} matching now · ${stat.count.toLocaleString()} total, ${fmtValue(stat.value)} ${unit} — click to ${active.includes(stat.source) ? "remove from" : "add to"} the source filter`}
              onClick={() => onToggle(stat.source)}
            />
          )
        })}
      </div>
    </section>
  )
}

interface SourcePillProps {
  label: string
  count: number
  selected: boolean
  dim?: boolean
  title: string
  /** Only the first pill sits in the page's tab order; arrows do the rest. */
  tabbable?: boolean
  onClick: () => void
}

function SourcePill({ label, count, selected, dim, title, tabbable, onClick }: SourcePillProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={title}
      aria-pressed={selected}
      tabIndex={tabbable ? 0 : -1}
      className={cn(
        "inline-flex cursor-pointer items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs transition-colors",
        "focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50",
        selected
          ? "border-primary bg-primary text-primary-foreground hover:bg-primary/85"
          : "bg-card hover:bg-accent hover:text-accent-foreground",
        // A pill with nothing behind it under the current filters stays
        // visible (stable strip) but recedes -- muted INK, not opacity, so it
        // keeps WCAG AA while remaining clickable (selecting it + relaxing
        // another filter is a legitimate path).
        dim && !selected && "text-muted-foreground",
        // A SELECTED pill whose facet count dropped to 0 (e.g. a search that
        // matches nothing in it) must not look like one with matches: the
        // dashed edge + its visible "0" say "selected, but empty right now".
        dim && selected && "border-dashed border-primary-foreground/50",
      )}
    >
      {label}
      <span className={cn("tabular-nums", selected ? "text-primary-foreground/75" : "text-muted-foreground")}>
        {count.toLocaleString()}
      </span>
    </button>
  )
}
