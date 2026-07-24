// src/ui/components/views/DiffView.tsx -- the Differences view: the two
// one-sided buckets plus the hide/hide-but-audible bucket.
import type { ReactNode } from "react"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import type { Buckets, Outcome, Row } from "../../../engine/types"
import { DecidedInfo, HiddenChip, OutcomeChip } from "../OutcomeChip"

export function ItemName({ row }: { row: Row }) {
  return (
    <>
      {row.item.name}
      {row.item.isPattern ? <span className="ml-1 text-xs text-muted-foreground">(pattern)</span> : null}
    </>
  )
}

export function DiffTable({ rows }: { rows: Row[] }) {
  return (
    <Table className="mt-2">
      <TableHeader>
        <TableRow>
          <TableHead>Item</TableHead>
          <TableHead>Yours</TableHead>
          <TableHead>Theirs</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {rows.map((row) => (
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
          </TableRow>
        ))}
      </TableBody>
    </Table>
  )
}

// A hide/hide pair whose DROP SOUND differs. Nothing is drawn for either filter,
// so there is no chip to compare -- the whole difference is audible, and the
// table says so in words rather than pretending to render it. "silenced" =
// DisableDropSound is in force; "plays" = the item goes *thud* when it lands.
function DropSoundCell({ outcome }: { outcome: Outcome | null }) {
  const silenced = outcome?.style.disableDropSound === true
  return (
    <>
      <HiddenChip /> <b>— drop sound {silenced ? "silenced" : "plays"}</b>
      <DecidedInfo outcome={outcome} />
    </>
  )
}

function DropSoundTable({ rows }: { rows: Row[] }) {
  return (
    <Table className="mt-2">
      <TableHeader>
        <TableRow>
          <TableHead>Item</TableHead>
          <TableHead>Yours</TableHead>
          <TableHead>Theirs</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {rows.map((row) => (
          <TableRow key={row.item.name}>
            <TableCell className="whitespace-normal">
              <ItemName row={row} />
            </TableCell>
            <TableCell className="whitespace-normal">
              <DropSoundCell outcome={row.a} />
            </TableCell>
            <TableCell className="whitespace-normal">
              <DropSoundCell outcome={row.b} />
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  )
}

export function Subhead({ children }: { children: ReactNode }) {
  return <div className="mt-4 mb-1.5 text-sm text-muted-foreground">{children}</div>
}

// `buckets` is the FILTERED re-grouping (App.tsx's bucketize), not
// result.buckets: the item filters narrow this view's three tables.
export function DiffView({ buckets }: { buckets: Buckets }) {
  const theirs = buckets.onlyTheirsShows
  const mine = buckets.onlyMineShows
  const quiet = buckets.bothHideSoundDiffer
  return (
    <>
      <Subhead>They show, you hide ({theirs.length})</Subhead>
      {theirs.length ? (
        <DiffTable rows={theirs} />
      ) : (
        <p className="text-muted-foreground">No items — nothing they show that you hide.</p>
      )}
      <Subhead>You show, they hide ({mine.length})</Subhead>
      {mine.length ? (
        <DiffTable rows={mine} />
      ) : (
        <p className="text-muted-foreground">No items — nothing you show that they hide.</p>
      )}
      {/* A real difference the player HEARS, so it belongs in the Differences view
          and not tucked away in a totals table. Both filters hide the item -- so this
          is emphatically not "both show it, styled differently" -- but one of them
          silences the drop thud and the other lets it play. */}
      <Subhead>Both hide it, but the drop sound differs ({quiet.length})</Subhead>
      {quiet.length ? (
        <>
          <p className="text-xs text-muted-foreground">
            Neither filter draws a label for these — but a hidden item still makes a sound when it lands, unless
            the filter silences it with <code className="font-mono">DisableDropSound</code>. You would hear the
            difference.
          </p>
          <DropSoundTable rows={quiet} />
        </>
      ) : (
        <p className="text-muted-foreground">
          No items — every item both filters hide makes the same sound (or the same silence) in both.
        </p>
      )}
    </>
  )
}
