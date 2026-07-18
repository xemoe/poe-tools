// src/ui/economy/columns.tsx -- the table's column definitions. Cells reuse the
// compare tool's OutcomeChip so a verdict LOOKS the same on both pages; only
// the row shape (one filter + one priced line) is new here. There is no Rule
// column: the deciding rule lives in the row's expandable detail (RuleExpand).
import type { TableColumn } from "react-data-table-component"
import { Badge } from "@/components/ui/badge"
import { cn } from "@/lib/utils"
import { OutcomeChip, OutcomeExtras } from "../components/OutcomeChip"
import { factsFor, fmtChange, fmtValue, unitShort } from "./data"
import type { EconomyRow } from "./data"
import { heatText } from "./heat"
import type { HeatScale } from "./heat"
import type { ThemeMode } from "./useThemeMode"

function ItemCell({ row }: { row: EconomyRow }) {
  const { line } = row
  return (
    <div className="min-w-0 py-1">
      <div className="font-medium">{line.name}</div>
      {line.baseType !== line.name ? <div className="text-xs text-muted-foreground">{line.baseType}</div> : null}
      {/* The verdict's annotations (alert sound, minimap icon, beam, ...) live
          HERE, not next to the in-game chip: the In game column stays purely
          "what the drop looks like". Each extra span carries its own ml-1.5
          (the compare page's inline spacing); -ml-1.5 zeroes the first one on
          every wrapped line. */}
      <div className="-ml-1.5 flex flex-wrap items-center">
        <OutcomeExtras outcome={row.outcome} />
      </div>
    </div>
  )
}

function ChangeCell({ change }: { change: number | undefined }) {
  if (change === undefined || change === 0) return <span className="text-muted-foreground">—</span>
  const cls = change > 0 ? "text-success" : "text-destructive"
  return (
    <span className={cn("whitespace-nowrap tabular-nums", cls)}>
      {change > 0 ? "+" : ""}
      {fmtChange(change)}
    </span>
  )
}

export interface ColumnOptions {
  /** Log price scale over ALL rows (stable while filtering), or null when the
   * data has no positive range to color. */
  heat: HeatScale | null
  /** Needed to pick the pre-oriented per-mode text ramp (heat.ts heatText);
   * the rest of the table stays mode-agnostic via var() tokens. */
  mode: ThemeMode
  /** The page's single display unit (the unit toggle's pick, from
   * displayUnits) -- names the Value header. */
  unit: string
  /** Primary -> display-unit multiplier for `unit` (unitRate, already
   * sanitized by the caller). The tint keeps binning the PRIMARY value: the
   * scale's domain and the value rescale together, so the bin -- and the
   * color's meaning -- cannot change with the toggle. */
  rate: number
  /** Row-level shortcut into the same single-select source filter the cards
   * drive: click focuses that source, click again clears. */
  onSourceClick: (source: string) => void
  /** The focused source (null = all), so a row's badge can SHOW that clicking
   * it will clear the focus -- a silent toggle would vanish the row. */
  activeSource: string | null
}

export function buildColumns(opts: ColumnOptions): TableColumn<EconomyRow>[] {
  return [
    {
      id: "ingame",
      name: "In game",
      minWidth: "230px",
      grow: 2,
      cell: (row) => (
        // The chip draws the FILTER'S name for the item -- its base type -- but
        // the market knows the line by its display name (the unique's name), so
        // that is what the preview shows. min-w-0 lets the flex cell actually
        // shrink so long names WRAP (chip + this wrapper both opt in) instead
        // of overflowing the column. showExtras=false: the annotations (sound,
        // icon, beam) render in the Item column instead, keeping this column
        // purely the in-game look.
        <div className="min-w-0 max-w-full whitespace-normal py-1" style={{ overflowWrap: "anywhere" }}>
          <OutcomeChip item={{ ...row.item, name: row.line.name }} outcome={row.outcome} showExtras={false} />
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
        const active = opts.activeSource === row.line.ninjaType
        return (
          <button
            type="button"
            onClick={() => opts.onSourceClick(row.line.ninjaType)}
            aria-pressed={active}
            title={active ? "Show every source again" : `Focus on ${row.line.ninjaType} only`}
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
      name: `Value (${unitShort(opts.unit)})`,
      width: "170px",
      right: true,
      sortable: true,
      // Sorting stays on the primary value: a positive rate preserves order,
      // and the primary never loses precision to a conversion.
      selector: (row) => row.line.value,
      cell: (row) => {
        // Heat as TEXT color, not a chip fill: the number itself carries the
        // magnitude (heat.ts heatText, AA-checked against the row surface),
        // so the column reads as figures, not as a wall of tinted boxes.
        // 2rem = double the body size: the price is the column this page is
        // FOR, so it reads at a glance (and at 32px the AA-pinned 4.5:1 ramp
        // is comfortably past even the large-text bar).
        const color = opts.heat ? heatText(opts.heat.bin(row.line.value), opts.mode) : null
        return (
          <div className="w-full py-1">
            <div className="text-right text-[2rem] font-semibold leading-tight tabular-nums" style={color ? { color } : undefined}>
              {fmtValue(row.line.value * opts.rate)}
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
  ]
}
