// src/ui/economy/columns.tsx -- the table's column definitions. Cells reuse the
// compare tool's OutcomeChip/DecidedInfo so a verdict LOOKS the same on both
// pages; only the row shape (one filter + one priced line) is new here.
import type { TableColumn } from "react-data-table-component"
import type { EconomySnapshot } from "../../engine/economy"
import { Badge } from "@/components/ui/badge"
import { cn } from "@/lib/utils"
import { DecidedInfo, OutcomeChip } from "../components/OutcomeChip"
import { conditionLabel } from "../lib/outcome"
import { approxSecondary, factsFor, fmtValue, unitShort } from "./data"
import type { EconomyRow } from "./data"
import { heatSwatch } from "./heat"
import type { HeatScale } from "./heat"
import type { ThemeMode } from "./useThemeMode"

function RuleCell({ row }: { row: EconomyRow }) {
  if (row.outcome.visibility === "uncertain") {
    const reasons = [...new Set((row.outcome.uncertainBecause ?? []).map(conditionLabel))]
    return (
      <span className="text-xs text-warning" title={`Depends on: ${reasons.join(", ") || "an undecidable condition"}`}>
        depends on {reasons[0] ?? "an undecidable condition"}
        {reasons.length > 1 ? ` +${reasons.length - 1}` : ""}
      </span>
    )
  }
  return <DecidedInfo outcome={row.outcome} />
}

function ItemCell({ row }: { row: EconomyRow }) {
  const { line } = row
  return (
    <div className="py-1">
      <div className="font-medium">{line.name}</div>
      {line.baseType !== line.name ? <div className="text-xs text-muted-foreground">{line.baseType}</div> : null}
    </div>
  )
}

function ChangeCell({ change }: { change: number | undefined }) {
  if (change === undefined || change === 0) return <span className="text-muted-foreground">—</span>
  const cls = change > 0 ? "text-success" : "text-destructive"
  return (
    <span className={cls}>
      {change > 0 ? "+" : ""}
      {change.toFixed(1)}%
    </span>
  )
}

export interface ColumnOptions {
  /** Log price scale over ALL rows (stable while filtering), or null when the
   * data has no positive range to color. */
  heat: HeatScale | null
  /** Needed because the heat ramp anchors flip in dark mode; the rest of the
   * table stays mode-agnostic via var() tokens. */
  mode: ThemeMode
  /** Row-level shortcut into the same source filter the pills drive. */
  onSourceClick: (source: string) => void
  /** The current source selection, so a row's badge can SHOW that clicking it
   * will remove (not add) its source -- a silent toggle would vanish the row. */
  activeSources: readonly string[]
}

export function buildColumns(snapshot: EconomySnapshot, opts: ColumnOptions): TableColumn<EconomyRow>[] {
  return [
    {
      id: "ingame",
      name: "In game",
      minWidth: "230px",
      grow: 2,
      cell: (row) => (
        // The chip draws the FILTER'S name for the item -- its base type -- but
        // the market knows the line by its display name (the unique's name), so
        // that is what the preview shows.
        <div className="py-1">
          <OutcomeChip item={{ ...row.item, name: row.line.name }} outcome={row.outcome} />
        </div>
      ),
    },
    {
      id: "item",
      name: "Item",
      minWidth: "180px",
      grow: 2,
      sortable: true,
      selector: (row) => row.line.name,
      cell: (row) => <ItemCell row={row} />,
    },
    {
      id: "source",
      name: "Source",
      width: "150px",
      sortable: true,
      selector: (row) => row.line.ninjaType,
      cell: (row) => {
        const active = opts.activeSources.includes(row.line.ninjaType)
        return (
          <button
            type="button"
            onClick={() => opts.onSourceClick(row.line.ninjaType)}
            aria-pressed={active}
            title={
              active
                ? `Remove ${row.line.ninjaType} from the source filter`
                : `Filter to ${row.line.ninjaType}`
            }
            // Out of the tab order on purpose: 50 badges per page would bury a
            // keyboard user; the SourceCards pills are the keyboard path to
            // the exact same state.
            tabIndex={-1}
            className="cursor-pointer rounded-md"
          >
            <Badge
              variant="outline"
              className={cn(
                "rounded-md font-normal transition-colors",
                active
                  ? "border-primary bg-primary/10 text-foreground"
                  : "text-muted-foreground hover:border-ring hover:text-foreground",
              )}
            >
              {row.line.ninjaType}
            </Badge>
          </button>
        )
      },
    },
    {
      id: "facts",
      name: "Facts",
      minWidth: "130px",
      cell: (row) => (
        <span className="text-xs text-muted-foreground">{factsFor(row.line).join(" · ") || "—"}</span>
      ),
    },
    {
      id: "value",
      name: `Value (${unitShort(snapshot.primary)})`,
      width: "140px",
      right: true,
      sortable: true,
      selector: (row) => row.line.value,
      cell: (row) => {
        const secondary = approxSecondary(snapshot, row.line.value)
        // Heatmap tint: the fill carries magnitude; the text inside picks the
        // ink that contrasts with THAT fill (heat.ts), not the theme's tokens.
        const swatch = opts.heat ? heatSwatch(opts.heat.bin(row.line.value), opts.mode) : null
        return (
          <div className="w-full py-1">
            <div
              className={cn("rounded-md text-right", swatch && "px-2 py-0.5")}
              style={swatch ? { background: swatch.bg, color: swatch.ink } : undefined}
            >
              <div className="font-medium tabular-nums">{fmtValue(row.line.value)}</div>
              {secondary ? (
                // No opacity on the ink inside a tinted cell: alpha-blending it
                // into mid-ramp fills drops below WCAG AA. Size alone carries
                // the primary/secondary hierarchy here.
                <div className={cn("text-xs tabular-nums", !swatch && "text-muted-foreground")}>{secondary}</div>
              ) : null}
            </div>
          </div>
        )
      },
    },
    {
      id: "change",
      name: "7d",
      width: "90px",
      right: true,
      sortable: true,
      selector: (row) => row.line.change ?? 0,
      cell: (row) => <ChangeCell change={row.line.change} />,
    },
    {
      id: "listings",
      name: "Listings",
      width: "100px",
      right: true,
      sortable: true,
      selector: (row) => row.line.listingCount ?? 0,
      cell: (row) => (
        <span className="tabular-nums text-muted-foreground">{row.line.listingCount ?? "—"}</span>
      ),
    },
    {
      id: "rule",
      name: "Rule",
      minWidth: "140px",
      cell: (row) => <RuleCell row={row} />,
    },
  ]
}
