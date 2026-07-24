// src/ui/components/views/AllItemsView.tsx -- every derived item in one table,
// whatever the two filters do with it. The other item views only ever show
// items that landed in one specific bucket, so until this view existed there
// was no way to ask "what does my filter do with X?" at all -- and a show/hide
// filter over the Differences view alone is close to meaningless, since those
// buckets already partition by status.
//
// Paginated, not virtualised: the real filters derive ~2.6k rows and each row
// draws two styled chips.
import { useEffect, useState } from "react"
import { Button } from "@/components/ui/button"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import type { Row } from "../../../engine/types"
import { ALL_ITEMS_PAGE_SIZE, BUCKET_LABELS } from "../../constants"
import { rowCategories } from "../../lib/rowfilter"
import { DecidedInfo, OutcomeChip } from "../OutcomeChip"
import { ItemName } from "./DiffView"

export function AllItemsView({ rows }: { rows: Row[] }) {
  const [page, setPage] = useState(0)
  // A filter change replaces the row list; staying on page 12 of a list that
  // now has 3 pages would show an empty table with no hint why.
  useEffect(() => setPage(0), [rows])

  if (!rows.length) {
    return <p className="text-muted-foreground">No items match the current filters.</p>
  }

  const pageCount = Math.ceil(rows.length / ALL_ITEMS_PAGE_SIZE)
  // Clamped rather than trusted: the reset effect above runs AFTER this render,
  // so the first render with a shorter list still sees the old page number.
  const current = Math.min(page, pageCount - 1)
  const start = current * ALL_ITEMS_PAGE_SIZE
  const slice = rows.slice(start, start + ALL_ITEMS_PAGE_SIZE)

  return (
    <>
      <Table className="mt-2">
        <TableHeader>
          <TableRow>
            <TableHead>Item</TableHead>
            <TableHead>Category</TableHead>
            <TableHead>Yours</TableHead>
            <TableHead>Theirs</TableHead>
            <TableHead>Result</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {slice.map((row) => (
            <TableRow key={row.item.name}>
              <TableCell className="whitespace-normal">
                <ItemName row={row} />
              </TableCell>
              {/* Two categories means the two filters reached this item through
                  differently-tagged rules -- worth seeing, so both are named. */}
              <TableCell className="whitespace-normal text-xs text-muted-foreground">
                {rowCategories(row).join(" / ")}
              </TableCell>
              <TableCell className="whitespace-normal">
                <OutcomeChip item={row.item} outcome={row.a} />
                <DecidedInfo outcome={row.a} />
              </TableCell>
              <TableCell className="whitespace-normal">
                <OutcomeChip item={row.item} outcome={row.b} />
                <DecidedInfo outcome={row.b} />
              </TableCell>
              <TableCell className="whitespace-normal text-xs text-muted-foreground">
                {BUCKET_LABELS[row.bucket] ?? row.bucket}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
      <Pager
        page={current}
        pageCount={pageCount}
        from={start + 1}
        to={start + slice.length}
        total={rows.length}
        onPage={setPage}
      />
    </>
  )
}

interface PagerProps {
  page: number
  pageCount: number
  from: number
  to: number
  total: number
  onPage: (page: number) => void
}

function Pager({ page, pageCount, from, to, total, onPage }: PagerProps) {
  if (pageCount <= 1) {
    return (
      <p className="mt-2 text-xs text-muted-foreground">
        Showing all {total.toLocaleString()} items.
      </p>
    )
  }
  return (
    <nav className="mt-3 flex flex-wrap items-center gap-2 text-sm" aria-label="Item table pages">
      <Button variant="outline" size="sm" disabled={page === 0} onClick={() => onPage(page - 1)}>
        Previous
      </Button>
      <Button variant="outline" size="sm" disabled={page >= pageCount - 1} onClick={() => onPage(page + 1)}>
        Next
      </Button>
      {/* aria-live: paging is a keyboard action whose only visible result is
          this counter and a table swap far above it. */}
      <span className="text-muted-foreground" aria-live="polite">
        {from.toLocaleString()}–{to.toLocaleString()} of {total.toLocaleString()} items (page {page + 1} of{" "}
        {pageCount})
      </span>
    </nav>
  )
}
