// src/ui/components/views/RulesView.tsx -- the tag-key rule diff: which
// FilterBlade-tagged blocks changed, exist only on one side, or reuse a key.
import { useState } from "react"
import { ChevronRight } from "lucide-react"
import { Alert, AlertTitle } from "@/components/ui/alert"
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import type { Block, RuleDiffResult } from "../../../engine/types"
import { StatTile, StatTiles } from "../StatsBar"

function BlockCell({ block }: { block: Block | undefined }) {
  if (!block) return <span className="text-muted-foreground">—</span>
  return (
    <>
      L{block.line}{" "}
      <span className="text-muted-foreground">({block.enabled ? block.kind : `#${block.kind}`})</span>
    </>
  )
}

export function RulesView({ ruleDiff }: { ruleDiff: RuleDiffResult | null }) {
  const [dupOpen, setDupOpen] = useState(false)
  if (!ruleDiff) return <p className="text-muted-foreground">Compare first.</p>
  if (!ruleDiff.available) {
    return (
      <Alert variant="quiet" className="mt-2.5">
        <AlertTitle className="line-clamp-none font-normal">{ruleDiff.reason}</AlertTitle>
      </Alert>
    )
  }
  const rows = [
    ...ruleDiff.changed.map((x) => ({ key: x.key, status: "changed", mine: x.mine as Block | undefined, theirs: x.theirs as Block | undefined })),
    ...ruleDiff.added.map((x) => ({ key: x.key, status: "only theirs", mine: undefined, theirs: x.block as Block | undefined })),
    ...ruleDiff.removed.map((x) => ({ key: x.key, status: "only yours", mine: x.block as Block | undefined, theirs: undefined })),
  ]
  const dups = ruleDiff.duplicateKeys ?? []
  return (
    <>
      <StatTiles>
        <StatTile n={ruleDiff.changed.length} label="Changed" />
        <StatTile n={ruleDiff.added.length} label="Only theirs" />
        <StatTile n={ruleDiff.removed.length} label="Only yours" />
      </StatTiles>
      {dups.length ? (
        <Alert variant="quiet" className="mt-2.5">
          <Collapsible open={dupOpen} onOpenChange={setDupOpen} className="col-start-2">
            <CollapsibleTrigger className="flex items-start gap-1 text-left font-medium">
              <ChevronRight
                className={`mt-0.5 size-3.5 shrink-0 transition-transform ${dupOpen ? "rotate-90" : ""}`}
                aria-hidden
              />
              {dups.length} tag key(s) used more than once on one side (reported, not collapsed)
            </CollapsibleTrigger>
            <CollapsibleContent>
              <ul className="mt-2 list-disc pl-5 text-xs">
                {dups.map((k) => (
                  <li key={k.key}>
                    <code className="font-mono">{k.key}</code> — yours: {k.mineCount}, theirs: {k.theirsCount}
                  </li>
                ))}
              </ul>
            </CollapsibleContent>
          </Collapsible>
        </Alert>
      ) : null}
      {!rows.length ? (
        <p className="mt-3 text-muted-foreground">No tagged-rule changes between the two filters.</p>
      ) : (
        <Table className="mt-3">
          <TableHeader>
            <TableRow>
              <TableHead>Tag</TableHead>
              <TableHead>Status</TableHead>
              <TableHead>Yours</TableHead>
              <TableHead>Theirs</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((row) => (
              <TableRow key={`${row.status}-${row.key}`}>
                <TableCell className="whitespace-normal">
                  <code className="font-mono">{row.key}</code>
                </TableCell>
                <TableCell>{row.status}</TableCell>
                <TableCell>
                  <BlockCell block={row.mine} />
                </TableCell>
                <TableCell>
                  <BlockCell block={row.theirs} />
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
    </>
  )
}
