// src/ui/components/RuleBlock.tsx -- one filter block rendered as source: the
// Show/Hide header (colored the way the verdict chips are), its $type->/$tier->
// tag, and every condition/action line with its line number. Shared by the
// economy page's row expander and the compare page's Rule diff expander, so a
// surprising verdict or a changed rule can be audited without opening the
// filter file.
import { cn } from "@/lib/utils"
import type { Block, Directive } from "../../engine/types"

/** The one Show/Hide color rule, shared by the block header here and the Rule
 * diff table's Yours/Theirs cells: enabled Show = success, enabled Hide =
 * destructive, disabled = muted strikethrough (`#Kind`). */
export const blockKindClass = (block: Block): string =>
  !block.enabled
    ? "text-muted-foreground line-through decoration-1"
    : block.kind === "Show"
      ? "text-success"
      : "text-destructive"

/** `Show` / `Hide` / `#Show` / `#Hide` -- the header token as the file writes it. */
export const blockKindLabel = (block: Block): string => (block.enabled ? block.kind : `#${block.kind}`)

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
export function RuleLine({ node, action }: { node: Directive; action: boolean }) {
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

export function RuleBlockView({ block, note }: { block: Block; note?: string }) {
  const tag = block.tag?.type ? `${block.tag.type}${block.tag.tier ? `/${block.tag.tier}` : ""}` : null
  // The parser splits a block into conditions and actions; the file interleaves
  // them, so re-merge by line number to show the block as written. Unrecognized
  // lines are part of the block too -- render them raw rather than dropping them.
  const body = [
    ...block.conditions.map((node) => ({ node, action: false })),
    ...block.actions.map((node) => ({ node, action: true })),
    ...(block.unrecognized || []).map((node) => ({ node, action: false })),
  ].sort((a, b) => a.node.line - b.node.line)
  return (
    <div className="rounded-md border bg-card px-3 py-2 font-mono text-xs">
      <div className="flex items-center">
        <Gutter line={block.line} />
        {/* A disabled block is a real, diffable rule that the game ignores --
            FilterBlade strictness presets work by disabling blocks, so the
            `#`-muted header IS the difference being shown. */}
        <span className={cn("font-semibold", blockKindClass(block))}>{blockKindLabel(block)}</span>
        {!block.enabled ? <span className="ml-2 italic text-muted-foreground">disabled</span> : null}
        {tag ? <span className="ml-3 text-muted-foreground"># {tag}</span> : null}
        {note ? <span className="ml-auto italic text-muted-foreground">{note}</span> : null}
      </div>
      {body.map(({ node, action }, i) => (
        <RuleLine key={`${node.line}-${i}`} node={node} action={action} />
      ))}
    </div>
  )
}
