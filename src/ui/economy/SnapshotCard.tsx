// src/ui/economy/SnapshotCard.tsx -- the price-snapshot card, which is ALSO
// the page's SECOND file target. The hosted (github.io) copy ships whatever
// snapshot was committed last; a visitor cannot run `npm run economy`, but
// they CAN drop a snapshot file (tools/economy.<game>.js or its raw JSON)
// straight onto this card. Reads the dropped/chosen File and hands it up;
// never touches disk or network beyond that read -- same contract as DropZone.
import { useRef, useState } from "react"
import type { DragEvent, MouseEvent } from "react"
import type { EconomySnapshot } from "../../engine/economy"
import type { Game } from "../../engine/game"
import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"

/** One-line status under the card: a rejected file (error) or where an
 * uploaded off-game snapshot went (info). */
export interface SnapshotNote {
  kind: "error" | "info"
  text: string
}

interface SnapshotCardProps {
  /** Game of the ACTIVE filter -- null until one is loaded. */
  game: Game | null
  /** The snapshot the card describes (the page's display snapshot). */
  snapshot: EconomySnapshot | null
  /** The page's display unit (NOT necessarily the snapshot's primary). */
  unit: string
  /** File name when the DISPLAYED snapshot came from an upload; null = bundled. */
  uploadName: string | null
  /** True when an upload is overriding a bundled snapshot the user can go back to. */
  canRevert: boolean
  note: SnapshotNote | null
  onFile: (file: File) => void
  onRevert: () => void
}

const gameLabel = (g: Game): string => (g === "poe1" ? "PoE1" : "PoE2")

export function SnapshotCard({
  game, snapshot: snap, unit, uploadName, canRevert, note, onFile, onRevert,
}: SnapshotCardProps) {
  const [dragOver, setDragOver] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)
  const shown: Game = snap?.game ?? game ?? "poe1"

  function handleDrop(e: DragEvent) {
    e.preventDefault()
    setDragOver(false)
    const file = e.dataTransfer?.files?.[0]
    if (file) onFile(file)
  }

  // The button lives inside the <label>; without preventDefault a click would
  // ALSO activate the label and open the file dialog.
  function handleRevert(e: MouseEvent) {
    e.preventDefault()
    e.stopPropagation()
    onRevert()
  }

  return (
    <label
      className={cn(
        "block cursor-pointer rounded-xl border-2 border-dashed bg-card px-5 py-4 text-sm transition-colors hover:border-muted-foreground/60",
        dragOver && "border-solid border-ring bg-accent",
        !dragOver && note?.kind === "error" && "border-solid border-destructive bg-accent/50",
        !dragOver && note?.kind !== "error" && uploadName !== null && "border-solid border-success/70",
      )}
      aria-label="Load price snapshot"
      onDragOver={(e) => {
        e.preventDefault()
        setDragOver(true)
      }}
      onDragLeave={() => setDragOver(false)}
      onDrop={handleDrop}
    >
      <input
        ref={inputRef}
        type="file"
        accept=".js,.json,.txt"
        className="sr-only"
        onChange={() => {
          const file = inputRef.current?.files?.[0]
          if (file) onFile(file)
        }}
      />
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-semibold">Price snapshot</span>
        {snap ? (
          <span className="text-xs text-muted-foreground">
            {uploadName !== null ? (
              <>from <b className="break-all text-foreground">{uploadName}</b></>
            ) : (
              "bundled with this page"
            )}
          </span>
        ) : null}
        {canRevert ? (
          <Button variant="outline" size="xs" className="ml-auto" onClick={handleRevert}>
            Use bundled snapshot
          </Button>
        ) : null}
      </div>
      {snap ? (
        <div className="mt-1 text-muted-foreground">
          <b className="text-foreground">{gameLabel(shown)}</b> · league{" "}
          <b className="text-foreground">{snap.league}</b> · {snap.lines.length.toLocaleString()} priced items ·
          fetched {new Date(snap.fetchedAt).toLocaleString()} · values in {unit}
          {game === null ? <div className="mt-1 text-xs">Showing {gameLabel(shown)} until a filter is loaded.</div> : null}
        </div>
      ) : (
        <div className="mt-1 text-muted-foreground">
          No <b>{gameLabel(shown)}</b> price snapshot is bundled with this copy of the page.
        </div>
      )}
      <div className="mt-1.5 text-xs text-muted-foreground/70">
        Drop a snapshot file here — <code className="font-mono">economy.&lt;game&gt;.js</code> from{" "}
        <code className="font-mono">npm run economy</code>, or its raw JSON — or click to choose one. The file
        stays in this tab; nothing is uploaded anywhere.
      </div>
      {note ? (
        <div className={cn("mt-1.5 text-xs", note.kind === "error" ? "text-destructive" : "text-muted-foreground")}>
          {note.text}
        </div>
      ) : null}
    </label>
  )
}
