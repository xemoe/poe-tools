// src/ui/components/CategoryCards.tsx -- the rule-category strip: one card per
// top-level FilterBlade `$type->` category, click to focus the item tables on
// that category alone, click again (or "All") to clear.
//
// Same interaction model as the economy page's SourceCards, minus everything
// money-shaped (no heat tint, no totals -- the compare page prices nothing):
//
// - Card ORDER is frozen from the FULL row set, so surviving cards never
//   reshuffle while the user types in the search box.
// - Card COUNTS are faceted: they reflect every active filter EXCEPT the
//   category selection itself, so the strip always reads "where does the
//   current slice live?" and switching category keeps every count honest.
// - Zero-count cards DROP OUT -- except the selected one, which stays visible
//   at 0 so a filtering selection never becomes invisible.
// - SELECTION is single-select and wears the primary surface plus a check badge
//   and a FILTERED label, so colour is never the only channel saying which card
//   is doing the filtering.
//
// Keyboard: the strip is ONE tab stop (a toolbar). Arrows / Home / End move
// between cards -- PoE1 yields ~23 categories, and 24 individual tab stops
// would bury every control after the strip.
import { useMemo } from "react"
import type { KeyboardEvent } from "react"
import { cn } from "@/lib/utils"
import type { Row } from "../../engine/types"
import { countByCategory } from "../lib/rowfilter"

interface CategoryCardsProps {
  /** Every row of the comparison -- fixes the card order. */
  rows: Row[]
  /** Rows surviving every filter except the category selection -- the counts. */
  facetRows: Row[]
  /** The single focused category; null = all. */
  active: string | null
  onToggle: (category: string) => void
  onClear: () => void
}

function moveCardFocus(event: KeyboardEvent<HTMLDivElement>) {
  if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return
  const cards = [...event.currentTarget.querySelectorAll<HTMLButtonElement>("button")]
  const current = cards.indexOf(document.activeElement as HTMLButtonElement)
  if (current === -1) return
  event.preventDefault()
  const next =
    event.key === "Home" ? 0
    : event.key === "End" ? cards.length - 1
    : event.key === "ArrowRight" ? Math.min(current + 1, cards.length - 1)
    : Math.max(current - 1, 0)
  cards[next].focus()
}

export function CategoryCards({ rows, facetRows, active, onToggle, onClear }: CategoryCardsProps) {
  const overall = useMemo(() => countByCategory(rows), [rows])
  const facet = useMemo(
    () => new Map(countByCategory(facetRows).map((s) => [s.category, s.count])),
    [facetRows],
  )

  if (overall.length === 0) return null

  return (
    <section className="mt-4" aria-label="Filter by rule category">
      <div className="mb-1.5 flex flex-wrap items-baseline gap-x-2 text-xs text-muted-foreground">
        <span className="font-medium text-foreground">Rule categories</span>
        <span>
          the top-level <code className="font-mono">$type-&gt;</code> tag of the rule that decided each item
          &mdash; in either filter, so an item the two filters reach through differently-tagged rules counts
          under both
        </span>
      </div>
      <div
        role="toolbar"
        aria-label="Rule category filter cards"
        aria-orientation="horizontal"
        onKeyDown={moveCardFocus}
        className="grid grid-cols-[repeat(auto-fill,minmax(9.5rem,1fr))] gap-2"
      >
        <CategoryCard
          label="All"
          count={facetRows.length}
          selected={active === null}
          title="Show every rule category"
          tabbable
          onClick={onClear}
        />
        {overall.map((stat) => {
          const count = facet.get(stat.category) ?? 0
          // Hidden, not dimmed: a 0-count card is noise once the user has
          // filtered. Only the SELECTED card may render at 0 -- it must stay
          // visible while it is still filtering the tables.
          if (count === 0 && active !== stat.category) return null
          const isActive = active === stat.category
          const action = isActive ? "show every category again" : "focus the tables on this category"
          return (
            <CategoryCard
              key={stat.category}
              label={stat.category}
              count={count}
              totalLine={`of ${stat.count.toLocaleString()} items`}
              selected={isActive}
              dim={count === 0}
              title={`${stat.category}: ${count.toLocaleString()} matching now of ${stat.count.toLocaleString()} — click to ${action}`}
              onClick={() => onToggle(stat.category)}
            />
          )
        })}
      </div>
    </section>
  )
}

interface CategoryCardProps {
  label: string
  count: number
  totalLine?: string
  selected: boolean
  dim?: boolean
  title: string
  /** Only the first card sits in the page's tab order; arrows do the rest. */
  tabbable?: boolean
  onClick: () => void
}

function CategoryCard({ label, count, totalLine, selected, dim, title, tabbable, onClick }: CategoryCardProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={title}
      aria-pressed={selected}
      tabIndex={tabbable ? 0 : -1}
      data-category={label}
      className={cn(
        "flex cursor-pointer flex-col items-start gap-0.5 rounded-lg border bg-card px-3 py-2 text-left",
        "transition-[transform,box-shadow] hover:-translate-y-0.5",
        // The hover shadow and the selection halo share --tw-shadow; on the
        // selected card the halo stays and hover skips its own shadow rather
        // than blinking the halo away.
        !selected && "hover:shadow-md",
        "focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50",
        // A shadow UTILITY, not an inline box-shadow: it composes with the
        // focus-visible ring (both feed box-shadow via --tw-* vars).
        selected && "border-primary bg-primary text-primary-foreground shadow-[0_0_0_2.5px_var(--primary)]",
        dim && "border-dashed",
      )}
    >
      <span className="flex max-w-full items-center gap-[0.35rem] text-xs font-medium">
        {selected ? (
          // Inverted against the primary fill, or the badge would vanish
          // primary-on-primary.
          <span
            aria-hidden
            className="flex size-3.5 shrink-0 items-center justify-center rounded-full bg-primary-foreground text-[9px] font-bold leading-none text-primary"
          >
            ✓
          </span>
        ) : null}
        {/* min-w-0: a flex item's min-width:auto would otherwise refuse to
            shrink below the nowrap text, overflowing instead of eliding. */}
        <span className="min-w-0 truncate">{label}</span>
        {selected ? (
          // aria-pressed already tells assistive tech; this tells everyone.
          <span className="shrink-0 text-[10px] font-semibold">FILTERED</span>
        ) : null}
      </span>
      {/* Proportional figures on purpose: a standalone stat value, not a column. */}
      <b className="text-xl leading-tight">{count.toLocaleString()}</b>
      {totalLine ? <span className="text-[11px]">{totalLine}</span> : null}
    </button>
  )
}
