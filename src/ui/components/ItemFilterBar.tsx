// src/ui/components/ItemFilterBar.tsx -- the item-table filter controls:
// a name search, then ONE ROW PER FILTER (yours, theirs) carrying that side's
// show/hide status and alert-sound pickers.
//
// Per-side rather than "match either side" on purpose: the questions worth
// asking here are conjunctions between the two filters ("what does MINE hide
// that THEIRS announces with 3uniques.mp3?"), and a merged control cannot ask
// one. The cost is four controls instead of two; the labels carry the model.
//
// The status options mirror Row.mineVisibility exactly -- including
// "Uncertain", which here means the comparator enumerated worlds that
// DISAGREED about that side's visibility, not that anything failed.
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select"
import { cn } from "@/lib/utils"
import { SOUND_ALL, SOUND_ANY, SOUND_NONE } from "../lib/rowfilter"
import type { RowFilters, Side, StatusFilter } from "../lib/rowfilter"

const STATUS_LABELS: Record<StatusFilter, string> = {
  any: "All",
  show: "Shown",
  hide: "Hidden",
  uncertain: "Uncertain",
}
const STATUSES = Object.keys(STATUS_LABELS) as StatusFilter[]

const SIDE_LABELS: Record<Side, string> = { mine: "Yours", theirs: "Theirs" }

interface ItemFilterBarProps {
  filters: RowFilters
  /** Each side's own sound keys, so a dropdown never offers a sound that side
   * cannot play (soundOptions in rowfilter.ts). */
  sounds: Record<Side, string[]>
  matched: number
  total: number
  active: boolean
  onChange: (patch: Partial<RowFilters>) => void
  onReset: () => void
}

export function ItemFilterBar({ filters, sounds, matched, total, active, onChange, onReset }: ItemFilterBarProps) {
  return (
    <section className="mt-4 rounded-lg border bg-card/50 p-3" aria-label="Item filters">
      <div className="flex flex-wrap items-center gap-2">
        <Input
          value={filters.query}
          onChange={(e) => onChange({ query: e.target.value })}
          placeholder="Search item name…"
          className="w-56"
          aria-label="Search items by name"
        />
        {active ? (
          <Button variant="ghost" size="sm" onClick={onReset}>
            Reset
          </Button>
        ) : null}
        <span className="ml-auto text-sm text-muted-foreground">
          {matched.toLocaleString()} of {total.toLocaleString()} items
        </span>
      </div>

      <div className="mt-2 grid gap-2 sm:grid-cols-2">
        <SideControls
          side="mine"
          status={filters.mineStatus}
          sound={filters.mineSound}
          sounds={sounds.mine}
          onStatus={(mineStatus) => onChange({ mineStatus })}
          onSound={(mineSound) => onChange({ mineSound })}
        />
        <SideControls
          side="theirs"
          status={filters.theirsStatus}
          sound={filters.theirsSound}
          sounds={sounds.theirs}
          onStatus={(theirsStatus) => onChange({ theirsStatus })}
          onSound={(theirsSound) => onChange({ theirsSound })}
        />
      </div>
    </section>
  )
}

interface SideControlsProps {
  side: Side
  status: StatusFilter
  sound: string
  sounds: string[]
  onStatus: (status: StatusFilter) => void
  onSound: (sound: string) => void
}

function SideControls({ side, status, sound, sounds, onStatus, onSound }: SideControlsProps) {
  const label = SIDE_LABELS[side]
  return (
    <div className="flex flex-wrap items-center gap-2">
      <span className="w-12 shrink-0 text-sm font-medium">{label}</span>
      {/* Active pick wears the full primary fill: the secondary gray was
          indistinguishable from a hover on the economy page, so "which status
          am I filtering to?" had no answer at a glance. */}
      <div role="group" aria-label={`${label}: status filter`} className="flex items-center gap-0.5 rounded-md border p-0.5">
        {STATUSES.map((s) => (
          <Button
            key={s}
            variant={s === status ? "default" : "ghost"}
            size="xs"
            aria-pressed={s === status}
            onClick={() => onStatus(s)}
          >
            {STATUS_LABELS[s]}
          </Button>
        ))}
      </div>
      <Select value={sound} onValueChange={onSound}>
        {/* Same primary-tint-when-filtering cue as the selected status. */}
        <SelectTrigger
          className={cn("w-44", sound !== SOUND_ALL && "border-primary bg-primary/10")}
          aria-label={`${label}: alert sound filter`}
        >
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={SOUND_ALL}>All sounds</SelectItem>
          <SelectItem value={SOUND_ANY}>Any alert sound</SelectItem>
          <SelectItem value={SOUND_NONE}>No alert sound</SelectItem>
          {sounds.map((k) => (
            <SelectItem key={k} value={k}>
              ♪ {k}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  )
}
