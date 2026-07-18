// src/ui/economy/RuleExpand.tsx -- a row's expandable detail: the actual rule
// text behind the verdict. The Rule COLUMN this replaced could only say
// "decided by L1234"; expanding the row shows the block itself -- Show/Hide,
// its $type->/$tier-> tag, and every condition/action line with its line
// number -- so a surprising verdict can be audited without opening the filter
// file. Wired into the table via react-data-table-component's expandableRows.
import type { ReactNode } from "react"
import type { ExpanderComponentProps } from "react-data-table-component"
import { cn } from "@/lib/utils"
import type { Block, Directive } from "../../engine/types"
import type { EconomyRow } from "./data"

// L-number gutter, fixed width so a block's header and body lines column-align
// the way they do in the filter file.
function Gutter({ line }: { line: number }) {
  return (
    <span className="w-[3.25rem] shrink-0 select-none pr-3 text-right tabular-nums text-muted-foreground opacity-70">
      L{line}
    </span>
  )
}

// One condition/action line: the keyword up front (conditions in the page
// accent, actions in the warning accent -- the same split the game makes
// between matching and styling), the rest of the raw line after it.
function RuleLine({ node, action }: { node: Directive; action: boolean }) {
  const raw = node.raw.trim()
  const keyword = node.keyword ?? ""
  const rest = keyword && raw.startsWith(keyword) ? raw.slice(keyword.length) : raw
  return (
    <div className="flex leading-relaxed">
      <Gutter line={node.line} />
      <span className="whitespace-pre-wrap" style={{ overflowWrap: "anywhere" }}>
        <span className={cn("font-medium", action ? "text-warning" : "text-primary")}>{keyword || raw}</span>
        {keyword ? <span className="text-foreground">{rest}</span> : null}
      </span>
    </div>
  )
}

function RuleBlockView({ block, note }: { block: Block; note?: string }) {
  const tag = block.tag?.type ? `${block.tag.type}${block.tag.tier ? `/${block.tag.tier}` : ""}` : null
  // The parser splits a block into conditions and actions; the file interleaves
  // them, so re-merge by line number to show the block as written.
  const body = [
    ...block.conditions.map((node) => ({ node, action: false })),
    ...block.actions.map((node) => ({ node, action: true })),
  ].sort((a, b) => a.node.line - b.node.line)
  return (
    <div className="rounded-md border bg-card px-3 py-2 font-mono text-xs">
      <div className="flex items-center">
        <Gutter line={block.line} />
        <span className={cn("font-semibold", block.kind === "Show" ? "text-success" : "text-destructive")}>
          {block.kind}
        </span>
        {tag ? <span className="ml-3 text-muted-foreground"># {tag}</span> : null}
        {note ? <span className="ml-auto italic text-muted-foreground">{note}</span> : null}
      </div>
      {body.map(({ node, action }, i) => (
        <RuleLine key={`${node.line}-${i}`} node={node} action={action} />
      ))}
    </div>
  )
}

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
