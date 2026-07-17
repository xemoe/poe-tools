// src/ui/economy/columns.tsx -- the table's column definitions. Cells reuse the
// compare tool's OutcomeChip/DecidedInfo so a verdict LOOKS the same on both
// pages; only the row shape (one filter + one priced line) is new here.
import type { TableColumn } from "react-data-table-component"
import type { EconomySnapshot } from "../../engine/economy"
import { Badge } from "@/components/ui/badge"
import { DecidedInfo, OutcomeChip } from "../components/OutcomeChip"
import { conditionLabel } from "../lib/outcome"
import { approxSecondary, factsFor, fmtValue, unitShort } from "./data"
import type { EconomyRow } from "./data"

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

export function buildColumns(snapshot: EconomySnapshot): TableColumn<EconomyRow>[] {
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
      cell: (row) => (
        <Badge variant="outline" className="rounded-md font-normal text-muted-foreground">
          {row.line.ninjaType}
        </Badge>
      ),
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
      width: "130px",
      right: true,
      sortable: true,
      selector: (row) => row.line.value,
      cell: (row) => {
        const secondary = approxSecondary(snapshot, row.line.value)
        return (
          <div className="py-1 text-right">
            <div className="font-medium tabular-nums">{fmtValue(row.line.value)}</div>
            {secondary ? <div className="text-xs text-muted-foreground tabular-nums">{secondary}</div> : null}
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
