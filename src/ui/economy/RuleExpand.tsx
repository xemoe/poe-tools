// src/ui/economy/RuleExpand.tsx -- a row's expandable detail: the actual rule
// text behind the verdict. The Rule COLUMN this replaced could only say
// "decided by L1234"; expanding the row shows the block itself (RuleBlockView,
// shared with the compare page's Rule diff) so a surprising verdict can be
// audited without opening the filter file. Wired into the table via
// react-data-table-component's expandableRows.
import type { ReactNode } from "react"
import type { ExpanderComponentProps } from "react-data-table-component"
import { RuleBlockView, RuleLine } from "../components/RuleBlock"
import type { EconomyRow } from "./data"

function Panel({ children }: { children: ReactNode }) {
  return <div className="flex flex-col gap-2 border-b bg-muted/50 px-4 py-3">{children}</div>
}

export function RuleExpand({ data }: ExpanderComponentProps<EconomyRow>) {
  const outcome = data.outcome

  if (outcome.visibility === "uncertain" && outcome.uncertainBecause.length > 0) {
    return (
      <Panel>
        <div className="text-xs text-warning">
          Verdict is uncertain — it depends on these conditions, which cannot be decided from price data alone:
        </div>
        <div className="rounded-md border bg-card px-3 py-2 font-mono text-xs">
          {outcome.uncertainBecause.map((node, i) => (
            <RuleLine key={`${node.line}-${i}`} node={node} action={false} />
          ))}
        </div>
        {outcome.decidedBy ? (
          <>
            <div className="text-xs text-muted-foreground">Most likely deciding rule:</div>
            <RuleBlockView block={outcome.decidedBy} />
          </>
        ) : null}
      </Panel>
    )
  }

  return (
    <Panel>
      {outcome.accumulated.map((block, i) => (
        <RuleBlockView key={`${block.line}-${i}`} block={block} note="Continue — style applied, evaluation kept going" />
      ))}
      {outcome.decidedBy ? (
        <RuleBlockView block={outcome.decidedBy} note={outcome.accumulated.length ? "final verdict" : undefined} />
      ) : (
        // Nothing DECISIVELY matched on the evaluator's canonical walk, so the
        // filter default (hide) is the verdict. Worded carefully: an ambiguous
        // rule may still have been stepped over, so this must not claim that
        // no rule matches at all.
        <div className="text-xs text-muted-foreground">
          No rule decisively matches this item — it falls through to the filter default (hidden).
        </div>
      )}
    </Panel>
  )
}
