// src/ui/components/views/StrictView.tsx -- the totals view.
//
// "Yours shows N" is a CLAIM, and it must only be made about items whose
// visibility this tool actually knows. It used to be derived from the agreement
// buckets -- which counted every item the two filters merely AGREED about,
// including items whose visibility varies between possible worlds and which
// NEITHER filter is known to show. On the real filter that reported "Yours
// shows 944" when only 388 were decidably shown, while the Uncertain tile read
// zero. The unknowable count is now stated plainly, next to the totals it
// qualifies, not left to be inferred.
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import type { CompareResult } from "../../../engine/types"
import { StatTile, StatTiles } from "../StatsBar"

function BucketRow({ name, n, meaning }: { name: string; n: number; meaning: string }) {
  return (
    <TableRow>
      <TableCell className="whitespace-normal">{name}</TableCell>
      <TableCell>{n}</TableCell>
      <TableCell className="whitespace-normal text-muted-foreground">{meaning}</TableCell>
    </TableRow>
  )
}

export function StrictView({ result }: { result: CompareResult }) {
  const t = result.totals
  const b = result.buckets
  return (
    <>
      <StatTiles>
        <StatTile n={t.mineShown} label="Yours shows (known)" />
        <StatTile n={t.theirsShown} label="Theirs shows (known)" />
        <StatTile n={t.visibilityUnknowable} label="Visibility unknowable" uncertain />
        <StatTile n={t.uncertain} label="Uncertain" uncertain />
        <StatTile n={t.total} label="Total derived items" />
      </StatTiles>
      <p className="mt-2 max-w-4xl text-sm text-muted-foreground">
        <b className="text-foreground">
          {t.visibilityUnknowable} of {t.total} items have a visibility this tool cannot pin down
        </b>{" "}
        under this context — usually because the item&rsquo;s class cannot be resolved from the filters alone, so
        it is shown in one possible world and hidden in another. They are <em>not</em> counted in either
        &ldquo;shows&rdquo; total above: a filter is only credited with showing an item when every possible world
        agrees that it does. Where the two filters behave the same way in every world, that is still reported as
        &ldquo;no difference&rdquo; — we know they agree, we just do not know what they agree on.
      </p>
      <Table className="mt-2">
        <TableHeader>
          <TableRow>
            <TableHead>Bucket</TableHead>
            <TableHead>Count</TableHead>
            <TableHead>Meaning</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          <BucketRow name="Only theirs shows" n={b.onlyTheirsShows.length} meaning="They show it, you hide it." />
          <BucketRow name="Only yours shows" n={b.onlyMineShows.length} meaning="You show it, they hide it." />
          <BucketRow
            name="Both show, styled differently"
            n={b.bothShowDiffer.length}
            meaning="Both filters show it, but color, size, icon or sound differ."
          />
          <BucketRow
            name="Both hide, drop sound differs"
            n={b.bothHideSoundDiffer.length}
            meaning="Neither filter shows it, but one silences the drop sound and the other does not. You hear this."
          />
          <BucketRow
            name="Both show, same styling"
            n={b.bothShowSame.length}
            meaning="Both filters show it and treat it identically."
          />
          <BucketRow
            name="Both hide"
            n={b.bothHide.length}
            meaning="Neither filter shows it, and both treat its drop sound the same way. (Visual styling on a hidden item is invisible in game, so it is not compared — but the drop sound is audible, and it is.)"
          />
          <BucketRow
            name="Same, but visibility unknowable"
            n={b.agreeVisibilityUnknown.length}
            meaning="No difference — the two filters behave identically in every possible world — but whether the item is shown at all cannot be determined."
          />
          <BucketRow
            name="Uncertain"
            n={b.uncertain.length}
            meaning="The two filters may or may not differ: the answer depends on something this tool cannot decide."
          />
        </TableBody>
      </Table>
      <p className="mt-2 text-xs text-muted-foreground">
        Diagnostics: {result.worldClassCount} distinct class string(s) pooled from both filters,{" "}
        {result.worldsEvaluated} after de-duplication, {result.hasExplicitModFactCount} distinct HasExplicitMod
        fact(s), {result.baseTypeFactCandidates} distinct BaseType condition(s) (shared world facts for
        pattern-items), {result.boundExceededItems} item(s) exceeded the per-item enumeration bound
        {result.boundExceededItems ? (
          <>
            {" "}
            and are reported <strong>uncertain</strong> for that reason — nothing was sampled or guessed
          </>
        ) : null}
        .
      </p>
    </>
  )
}
