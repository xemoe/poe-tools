// src/ui/components/StatsBar.tsx -- the headline tiles. The uncertain count is a
// core design commitment: it renders here, above the view tabs, so it is visible
// no matter which of the four views is selected -- never tucked inside one tab.
import type { ReactNode } from "react"
import { Card } from "@/components/ui/card"
import { cn } from "@/lib/utils"
import type { CompareResult, Coverage } from "../../engine/types"

export function StatTile({ n, label, uncertain }: { n: number; label: string; uncertain?: boolean }) {
  return (
    <Card
      className={cn(
        "gap-0.5 rounded-lg px-3 py-2.5 text-center shadow-none",
        uncertain && "border-warning/60",
      )}
    >
      <b className={cn("text-2xl leading-tight", uncertain && "text-warning")}>{n}</b>
      <span className="text-xs text-muted-foreground">{label}</span>
    </Card>
  )
}

export function StatTiles({ children }: { children: ReactNode }) {
  return <div className="grid grid-cols-[repeat(auto-fit,minmax(9.5rem,1fr))] gap-2.5">{children}</div>
}

export function StatsBar({ result, comparing }: { result: CompareResult | null; comparing: boolean }) {
  if (!result) return null
  const b = result.buckets
  const t = result.totals
  return (
    <section className="mt-4">
      <div className={cn(comparing && "opacity-55")}>
        <StatTiles>
          <StatTile n={b.onlyTheirsShows.length} label="They show, you hide" />
          <StatTile n={b.onlyMineShows.length} label="You show, they hide" />
          <StatTile n={b.bothShowDiffer.length} label="Styled differently" />
          {/* Both hide it, but only one silences the drop sound. Invisible, audible,
              and a real difference -- headlined next to the others rather than
              discarded, which is what used to happen to it. */}
          <StatTile n={b.bothHideSoundDiffer.length} label="Hidden, drop sound differs" />
          <StatTile n={t.uncertain} label="Uncertain" uncertain />
        </StatTiles>
      </div>
      <p className="mt-2 max-w-4xl text-sm text-muted-foreground">
        Uncertain means a rule depends on something this tool cannot know about the item — its mods, or its class
        — so the comparison is not claimed. Uncertain rows are never counted as a difference in either direction.
        {comparing ? <em> Recomparing with the new context now…</em> : null}
      </p>
    </section>
  )
}

export function CoverageLine({ coverage }: { coverage: Coverage | null }) {
  if (!coverage) return null
  const c = coverage
  return (
    <p className="mt-2 text-sm text-muted-foreground">
      Item set: <b className="text-foreground">{c.total}</b> items derived from both filters&rsquo; BaseType
      conditions — {c.singleCandidate} with a single class candidate, {c.multiCandidate} with multiple candidates,{" "}
      {c.noCandidate} with none, {c.patterns} substring patterns ({c.patternsUnexpanded} unexpanded).
    </p>
  )
}
