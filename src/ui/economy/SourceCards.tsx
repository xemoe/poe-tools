// src/ui/economy/SourceCards.tsx -- the per-source counter cards: one card per
// poe.ninja bucket. Click to focus the table on THAT source alone; clicking it
// again (or "All") clears. Single-select on purpose -- a click switches
// markets, it never accumulates a multi-source union. This REPLACES the old
// Source dropdown -- same state, but each source's count, total worth, and
// price level are visible before you click.
//
// Deliberate behaviors:
// - Card ORDER is frozen from the full row set (overall count desc), so the
//   surviving cards never reshuffle while the user types in the search box.
// - Card COUNTS are faceted: they reflect every active filter EXCEPT the
//   source selection itself, so "filter to Hidden" turns the strip into
//   "where do my hidden items live?", and switching to another source keeps
//   an honest count on every card.
// - Zero-count cards DROP OUT of the strip ("min 5 div" leaves only the
//   markets that actually have 5-div items) -- except the selected card,
//   which stays even at 0 so the FILTERED state never becomes invisible
//   while it is still filtering the table.
// - Card TINT is the heat swatch of the source's MEDIAN item price on the SAME
//   log scale (same bins) as the table's Value column (data.ts
//   medianBySource) -- one sequential context on the page, rendered as a
//   background fill here and as text color in the Value cells (heat.ts keeps
//   both ramps on the shared bins). Fixed per loaded filter, never per facet
//   (no recolor-on-filter), with the ink AA-picked by heat.ts.
// - SELECTION takes the card over: the selected card swaps its heat tint for
//   the theme's primary surface -- a neutral no heat bin can produce (the ramp
//   is red), so the one filtered card is unmistakable at a glance -- plus the
//   flush primary halo (a shadow utility, so the focus ring still composes
//   with it), a check badge and a FILTERED label. Color is still never the
//   ONLY channel saying "this card is the filter", and the tint it hides
//   stays stated in text (medianLine) and the tooltip.
//
// Keyboard: the strip is ONE tab stop (a toolbar). Arrow keys / Home / End
// move between cards -- PoE1 has 36 buckets, and 37 individual tab stops
// would bury every control after the strip.
import { useMemo } from "react"
import type { KeyboardEvent } from "react"
import { cn } from "@/lib/utils"
import { countBySource, fmtValue, medianBySource } from "./data"
import type { EconomyRow } from "./data"
import { heatSwatch } from "./heat"
import type { HeatScale, HeatSwatch } from "./heat"
import type { ThemeMode } from "./useThemeMode"

interface SourceCardsProps {
  /** Every row of the loaded filter -- fixes the card order and tints. */
  rows: EconomyRow[]
  /** Rows surviving every filter except the source selection -- the counts. */
  facetRows: EconomyRow[]
  /** The single focused source; null = all. */
  active: string | null
  /** The page's display unit, shorthand ("c", "div", "ex"). */
  unit: string
  /** Primary -> display-unit multiplier: money TEXT converts with the page's
   * unit toggle, while the tint keeps binning primary medians (heat's domain
   * is primary, and log bins are scale-invariant anyway -- same color either
   * way). */
  rate: number
  /** The table's price scale; null degrades the cards to untinted. */
  heat: HeatScale | null
  mode: ThemeMode
  onToggle: (source: string) => void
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

export function SourceCards({ rows, facetRows, active, unit, rate, heat, mode, onToggle, onClear }: SourceCardsProps) {
  const overall = useMemo(() => countBySource(rows), [rows])
  const medians = useMemo(() => medianBySource(rows), [rows])
  const facet = useMemo(() => new Map(countBySource(facetRows).map((s) => [s.source, s])), [facetRows])
  const totalValue = useMemo(() => overall.reduce((sum, s) => sum + s.value, 0), [overall])

  if (overall.length === 0) return null

  return (
    <section className="mt-4" aria-label="Filter by source">
      <div className="mb-1.5 flex flex-wrap items-baseline gap-x-2 text-xs text-muted-foreground">
        <span className="font-medium text-foreground">Sources</span>
        {heat ? <span>cards tinted by each source&rsquo;s median item price — same scale as the Value heat</span> : null}
      </div>
      <div
        role="toolbar"
        aria-label="Source filter cards"
        aria-orientation="horizontal"
        onKeyDown={moveCardFocus}
        className="grid grid-cols-[repeat(auto-fill,minmax(9.5rem,1fr))] gap-2"
      >
        <SourceCard
          label="All"
          count={facetRows.length}
          totalLine={`${fmtValue(totalValue * rate)} ${unit} total`}
          selected={active === null}
          title="Show every source"
          tabbable
          onClick={onClear}
        />
        {overall.map((stat) => {
          const count = facet.get(stat.source)?.count ?? 0
          // Hidden, not dimmed: a 0-count card is noise once the user has
          // filtered (the strip should read "where do the survivors live?").
          // Only the selected card may render at 0 -- see the header note.
          if (count === 0 && active !== stat.source) return null
          const median = medians.get(stat.source)
          const swatch = heat && median !== undefined ? heatSwatch(heat.bin(median), mode) : undefined
          const isActive = active === stat.source
          const action = isActive ? "show every source again" : "focus the table on this source"
          return (
            <SourceCard
              key={stat.source}
              label={stat.source}
              count={count}
              totalLine={`${fmtValue(stat.value * rate)} ${unit} total`}
              medianLine={median !== undefined ? `med item ${fmtValue(median * rate)} ${unit}` : undefined}
              swatch={swatch}
              selected={isActive}
              dim={count === 0}
              title={`${stat.source}: ${count.toLocaleString()} matching now of ${stat.count.toLocaleString()} · worth ${fmtValue(stat.value * rate)} ${unit}${median !== undefined ? ` · median item ${fmtValue(median * rate)} ${unit} (sets the tint)` : ""} — click to ${action}`}
              onClick={() => onToggle(stat.source)}
            />
          )
        })}
      </div>
    </section>
  )
}

interface SourceCardProps {
  label: string
  count: number
  totalLine: string
  /** The median item price AS VISIBLE TEXT: it is what sets the tint, and
   * color must never be the only channel carrying it (tooltips don't count --
   * touch and screen-reader users never see a title attribute). */
  medianLine?: string
  /** Heat tint + its AA-picked ink; absent = plain card tokens. */
  swatch?: HeatSwatch
  selected: boolean
  dim?: boolean
  title: string
  /** Only the first card sits in the page's tab order; arrows do the rest. */
  tabbable?: boolean
  onClick: () => void
}

function SourceCard({ label, count, totalLine, medianLine, swatch, selected, dim, title, tabbable, onClick }: SourceCardProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={title}
      aria-pressed={selected}
      tabIndex={tabbable ? 0 : -1}
      data-source={label}
      // The SELECTED card drops its tint entirely (see the header note):
      // primary fill below, so no inline colors here.
      style={swatch && !selected ? { background: swatch.bg, color: swatch.ink } : undefined}
      className={cn(
        "flex cursor-pointer flex-col items-start gap-0.5 rounded-lg border px-3 py-2 text-left",
        "transition-[transform,box-shadow] hover:-translate-y-0.5",
        // The hover shadow and the selection halo share --tw-shadow; on the
        // selected card the halo stays and hover skips its own shadow rather
        // than blinking the halo away.
        !selected && "hover:shadow-md",
        "focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50",
        !swatch && !selected && "bg-card",
        // Selection = the primary surface + a flush primary halo. The halo is
        // a shadow UTILITY on purpose: it composes with the focus-visible ring
        // (both feed box-shadow via --tw-* vars), where an inline box-shadow
        // would override the ring.
        selected && "border-primary bg-primary text-primary-foreground shadow-[0_0_0_2.5px_var(--primary)]",
        // Zero-count cards are hidden from the strip; the one exception is
        // the SELECTED card (it must stay visible while it filters the
        // table), and its dashed edge + visible 0 say why it is empty.
        dim && "border-dashed",
      )}
    >
      <span className="flex max-w-full items-center gap-[0.35rem] text-xs font-medium">
        {selected ? (
          // Inverted against the card's primary fill, or the badge would
          // vanish primary-on-primary.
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
          // Inherits the card's primary-foreground ink; aria-pressed already
          // tells assistive tech, this tells everyone.
          <span className="shrink-0 text-[10px] font-semibold">FILTERED</span>
        ) : null}
      </span>
      {/* Proportional figures on purpose: a standalone stat value, not a column. */}
      <b className="text-xl leading-tight">{count.toLocaleString()}</b>
      <span className="text-[11px]">{totalLine}</span>
      {medianLine ? <span className="text-[11px]">{medianLine}</span> : null}
    </button>
  )
}
