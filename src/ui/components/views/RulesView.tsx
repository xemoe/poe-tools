// src/ui/components/views/RulesView.tsx -- the tag-key rule diff: which
// FilterBlade-tagged blocks changed, exist only on one side, or reuse a key.
// Click a row to expand the actual rule text (RuleBlockView, shared with the
// economy page) -- a "changed" verdict can be audited without opening either
// filter file.
import { Fragment, useState } from "react"
import { ChevronRight } from "lucide-react"
import { Alert, AlertTitle } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { cn } from "@/lib/utils"
import type { Block, RuleDiffResult } from "../../../engine/types"
import { blockKindClass, blockKindLabel, RuleBlockView } from "../RuleBlock"
import { StatTile, StatTiles } from "../StatsBar"

type RuleRowStatus = "changed" | "only theirs" | "only yours"

interface RuleRow {
  key: string
  status: RuleRowStatus
  mine: Block | undefined
  theirs: Block | undefined
}

// The same red/green the rule text itself uses (blockKindClass). A strictness
// flip (Show -> #Show) or a kind flip (Show -> Hide) is visible from the table
// row without expanding it.
function BlockCell({ block }: { block: Block | undefined }) {
  if (!block) return <span className="text-muted-foreground">—</span>
  return (
    <>
      L{block.line}{" "}
      <span className={cn("font-medium", blockKindClass(block))}>{blockKindLabel(block)}</span>
    </>
  )
}

const STATUS_CHIP: Record<RuleRowStatus, string> = {
  changed: "border-warning/60 bg-warning-background text-warning",
  "only theirs": "border-primary/50 text-primary",
  "only yours": "border-success/50 text-success",
}

function StatusChip({ status }: { status: RuleRowStatus }) {
  return (
    <Badge variant="outline" className={cn("rounded-md", STATUS_CHIP[status])}>
      {status}
    </Badge>
  )
}

// The expanded detail: the block(s) behind the row, yours and theirs side by
// side for "changed", the one existing side (plus an explicit absence note)
// otherwise.
function RuleRowDetail({ row }: { row: RuleRow }) {
  return (
    <div className="grid gap-2 py-1 sm:grid-cols-2">
      <div>
        <div className="mb-1 text-xs font-medium text-muted-foreground">Yours</div>
        {row.mine ? (
          <RuleBlockView block={row.mine} />
        ) : (
          <p className="text-xs italic text-muted-foreground">Not present in your filter.</p>
        )}
      </div>
      <div>
        <div className="mb-1 text-xs font-medium text-muted-foreground">Theirs</div>
        {row.theirs ? (
          <RuleBlockView block={row.theirs} />
        ) : (
          <p className="text-xs italic text-muted-foreground">Not present in their filter.</p>
        )}
      </div>
    </div>
  )
}

export function RulesView({ ruleDiff }: { ruleDiff: RuleDiffResult | null }) {
  const [dupOpen, setDupOpen] = useState(false)
  const [expandedRow, setExpandedRow] = useState<string | null>(null)
  if (!ruleDiff) return <p className="text-muted-foreground">Compare first.</p>
  if (!ruleDiff.available) {
    return (
      <Alert variant="quiet" className="mt-2.5">
        <AlertTitle className="line-clamp-none font-normal">{ruleDiff.reason}</AlertTitle>
      </Alert>
    )
  }
  const rows: RuleRow[] = [
    ...ruleDiff.changed.map((x) => ({ key: x.key, status: "changed" as const, mine: x.mine, theirs: x.theirs })),
    ...ruleDiff.added.map((x) => ({ key: x.key, status: "only theirs" as const, mine: undefined, theirs: x.block })),
    ...ruleDiff.removed.map((x) => ({ key: x.key, status: "only yours" as const, mine: x.block, theirs: undefined })),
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
        <>
          <p className="mt-3 text-xs text-muted-foreground">Click a row to see the rule text on both sides.</p>
          <Table className="mt-1.5">
            <TableHeader>
              <TableRow>
                <TableHead className="w-6" aria-label="Expand" />
                <TableHead>Tag</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Yours</TableHead>
                <TableHead>Theirs</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((row) => {
                // Block line numbers are part of the id: rulediff reports
                // duplicate tag keys POSITIONALLY, so `status-key` alone can
                // legitimately repeat -- colliding React keys and making two
                // different rules share one expand state.
                const rowId = `${row.status}-${row.key}-${row.mine?.line ?? ""}-${row.theirs?.line ?? ""}`
                const expanded = expandedRow === rowId
                const toggle = () => setExpandedRow(expanded ? null : rowId)
                return (
                  <Fragment key={rowId}>
                    <TableRow className="cursor-pointer" onClick={toggle}>
                      <TableCell className="pr-0">
                        {/* The row's keyboard-reachable path into the detail --
                            same convention as the economy table's row button. */}
                        <button
                          type="button"
                          aria-expanded={expanded}
                          aria-label={`Show rule text for ${row.key}`}
                          className="flex cursor-pointer items-center"
                          onClick={(e) => {
                            e.stopPropagation()
                            toggle()
                          }}
                        >
                          <ChevronRight
                            className={cn(
                              "size-3.5 text-muted-foreground transition-transform",
                              expanded && "rotate-90",
                            )}
                            aria-hidden
                          />
                        </button>
                      </TableCell>
                      <TableCell className="whitespace-normal">
                        <code className="font-mono">{row.key}</code>
                      </TableCell>
                      <TableCell>
                        <StatusChip status={row.status} />
                      </TableCell>
                      <TableCell>
                        <BlockCell block={row.mine} />
                      </TableCell>
                      <TableCell>
                        <BlockCell block={row.theirs} />
                      </TableCell>
                    </TableRow>
                    {expanded ? (
                      <TableRow className="hover:bg-transparent">
                        <TableCell colSpan={5} className="whitespace-normal bg-muted/50">
                          <RuleRowDetail row={row} />
                        </TableCell>
                      </TableRow>
                    ) : null}
                  </Fragment>
                )
              })}
            </TableBody>
          </Table>
        </>
      )}
    </>
  )
}
