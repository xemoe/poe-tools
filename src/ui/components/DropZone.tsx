// src/ui/components/DropZone.tsx -- one of the two file targets. Reads the
// dropped/chosen File and hands it up; never touches disk beyond that read.
import { useRef, useState } from "react"
import type { DragEvent } from "react"
import { ArrowDownToLine } from "lucide-react"
import type { LoadedFilter } from "../lib/filter-file"
import { cn } from "@/lib/utils"

interface DropZoneProps {
  who: "your" | "their"
  loaded: LoadedFilter | null
  onFile: (file: File) => void
}

export function DropZone({ who, loaded, onFile }: DropZoneProps) {
  const [dragOver, setDragOver] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)

  const invalid = loaded !== null && (loaded.error !== null || !loaded.looksLikeFilter)
  const filled = loaded !== null && !invalid

  function handleDrop(e: DragEvent) {
    e.preventDefault()
    setDragOver(false)
    const file = e.dataTransfer?.files?.[0]
    if (file) onFile(file)
  }

  return (
    <label
      className={cn(
        "block cursor-pointer rounded-xl border-2 border-dashed bg-card px-5 py-4 text-center transition-colors hover:border-muted-foreground/60",
        dragOver && "border-solid border-ring bg-accent",
        filled && "border-solid border-success/70 bg-accent/50",
        invalid && "border-solid border-destructive bg-accent/50",
      )}
      aria-label={`Load ${who} filter`}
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
        accept=".filter,.txt"
        className="sr-only"
        onChange={() => {
          const file = inputRef.current?.files?.[0]
          if (file) onFile(file)
        }}
      />
      {loaded === null ? (
        <div className="flex flex-col items-center gap-1">
          <ArrowDownToLine className="size-6 text-muted-foreground" aria-hidden />
          <div>
            Drop <b>{who}</b> filter here
            <br />
            <span className="text-muted-foreground">or click to choose a file</span>
          </div>
        </div>
      ) : loaded.error !== null ? (
        <div className="flex flex-col gap-1">
          <div className="font-bold break-all">{loaded.name}</div>
          <div className="text-sm text-destructive">Could not read this file: {loaded.error}</div>
        </div>
      ) : !loaded.looksLikeFilter ? (
        <div className="flex flex-col gap-1">
          <div className="font-bold break-all">{loaded.name}</div>
          <div className="text-sm text-destructive">
            This does not look like a filter — no Show/Hide blocks were found.
          </div>
        </div>
      ) : (
        <div className="flex flex-col gap-1">
          <div className="font-bold break-all">{loaded.name}</div>
          <div className="text-sm text-muted-foreground">
            <b className="text-foreground">
              {loaded.game === "poe1" ? "PoE1" : loaded.game === "poe2" ? "PoE2" : "game unknown"}
            </b>{" "}
            · {loaded.activeCount} active rule{loaded.activeCount === 1 ? "" : "s"}{" "}
            <span>
              ({loaded.totalCount} total, {loaded.totalCount - loaded.activeCount} disabled)
            </span>
          </div>
          <div className="text-xs text-muted-foreground/70">Click or drop to replace</div>
        </div>
      )}
    </label>
  )
}
