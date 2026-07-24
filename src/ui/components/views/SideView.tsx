// src/ui/components/views/SideView.tsx -- items both filters show, styled
// differently, with a plain-words "differs in" column.
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import type { Row } from "../../../engine/types"
import { styleDiffSummary } from "../../lib/outcome"
import { DecidedInfo, OutcomeChip } from "../OutcomeChip"
import { ItemName } from "./DiffView"

/** `rows` is the FILTERED bothShowDiffer bucket -- the item filters narrow it. */
export function SideView({ rows }: { rows: Row[] }) {
  if (!rows.length) {
    return <p className="text-muted-foreground">No items are shown by both filters with different styling.</p>
  }
  return (
    <Table className="mt-2">
      <TableHeader>
        <TableRow>
          <TableHead>Item</TableHead>
          <TableHead>Yours</TableHead>
          <TableHead>Theirs</TableHead>
          <TableHead>Differs in</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {rows.map((row) => {
          const diffs = styleDiffSummary(row.a?.style, row.b?.style)
          // A bothShowDiffer row must always be able to SAY what differs. If it
          // cannot, the row itself is not trustworthy -- say that, rather than
          // print an empty cell and let the reader assume the tool knows something.
          const diffText = diffs.length ? diffs.join(", ") : "styling differs (see both chips)"
          return (
            <TableRow key={row.item.name}>
              <TableCell className="whitespace-normal">
                <ItemName row={row} />
              </TableCell>
              <TableCell className="whitespace-normal">
                <OutcomeChip item={row.item} outcome={row.a} />
                <DecidedInfo outcome={row.a} />
              </TableCell>
              <TableCell className="whitespace-normal">
                <OutcomeChip item={row.item} outcome={row.b} />
                <DecidedInfo outcome={row.b} />
              </TableCell>
              <TableCell className="whitespace-normal text-xs text-muted-foreground">{diffText}</TableCell>
            </TableRow>
          )
        })}
      </TableBody>
    </Table>
  )
}
