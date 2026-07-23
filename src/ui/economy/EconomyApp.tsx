// src/ui/economy/EconomyApp.tsx -- state + orchestration for the economy review
// page: ONE loaded filter (either game), the committed poe.ninja snapshot for
// that game, and a data table of every priced line with the filter's verdict.
//
// The evaluation itself is the same engine the compare page uses (window.FC);
// what is new here is only the join: snapshot line -> (Item, Context) via
// FC.buildEconomyEntries, then FC.evaluate per line (~1.8s for the full PoE1
// snapshot, run one macrotask after the spinner paints, same pattern as
// App.tsx's compare effect).
//
// Filtering is two-stage on purpose: preSource (verdict/search/min-value) then
// the single-select source focus, so the SourceCards strip can show faceted
// counts. The Value column's heatmap (heat.ts) is scaled over ALL rows, per
// the no-recolor-on-filter rule.
import { useCallback, useEffect, useMemo, useState } from "react"
import DataTable from "react-data-table-component"
import type { EconomySnapshot } from "../../engine/economy"
import type { Game } from "../../engine/game"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select"
import { Spinner } from "@/components/ui/spinner"
import { DropZone } from "../components/DropZone"
import { StatTile, StatTiles } from "../components/StatsBar"
import { ThemeToggle } from "../components/ThemeToggle"
import { cn } from "@/lib/utils"
import { engine } from "../fc"
import { loadFilterFile } from "../lib/filter-file"
import type { LoadedFilter } from "../lib/filter-file"
import { loadSnapshotFile } from "../lib/snapshot-file"
import { buildColumns } from "./columns"
import { DetailPanel } from "./DetailPanel"
import {
  countVerdicts, displayUnits, fmtValue, oneDivineIn, readSnapshot, rescaleThreshold, soundKey,
  unitRate, unitShort,
} from "./data"
import type { EconomyRow } from "./data"
import { buildHeatScale, heatGradient } from "./heat"
import type { HeatScale } from "./heat"
import { rdtTheme } from "./rdtTheme"
import { RuleExpand } from "./RuleExpand"
import { SnapshotCard } from "./SnapshotCard"
import type { SnapshotNote } from "./SnapshotCard"
import { SourceCards } from "./SourceCards"
import { useThemeMode } from "./useThemeMode"
import type { ThemeMode } from "./useThemeMode"

type Verdict = "all" | "show" | "hide" | "uncertain"

// The verdict filter's segmented control: one button per verdict, always
// visible -- a dropdown hid the page's most-used filter behind a click.
const VERDICT_LABELS: Record<Verdict, string> = {
  all: "All", show: "Shown", hide: "Hidden", uncertain: "Uncertain",
}
const VERDICTS = Object.keys(VERDICT_LABELS) as Verdict[]

// The sound filter's fixed choices; specific sounds found in the loaded
// filter list after these. Sound keys never collide with them ("all" is not a
// referenced .mp3 name or a "#id").
const SOUND_ALL = "all"
const SOUND_ANY = "any"
const SOUND_NONE = "none"

/** One user-provided snapshot, remembered per game so a PoE1 upload survives
 * switching to a PoE2 filter and back. */
interface UploadedSnapshot {
  name: string
  snapshot: EconomySnapshot
}

export function EconomyApp() {
  const [filter, setFilter] = useState<LoadedFilter | null>(null)
  const [gameOverride, setGameOverride] = useState<Game | null>(null)
  // Snapshots the user dropped on the SnapshotCard, keyed by the game the FILE
  // declares -- never guessed from the loaded filter. An upload overrides the
  // bundled snapshot for its game; the bundled one stays reachable via revert.
  const [uploads, setUploads] = useState<Partial<Record<Game, UploadedSnapshot>>>({})
  // Which game's upload arrived last -- only used to pick what the card shows
  // before any filter names a game.
  const [lastUpload, setLastUpload] = useState<Game | null>(null)
  const [snapshotNote, setSnapshotNote] = useState<SnapshotNote | null>(null)
  const [rows, setRows] = useState<EconomyRow[] | null>(null)
  const [evaluating, setEvaluating] = useState(false)
  const [fatalError, setFatalError] = useState<string | null>(null)
  const [query, setQuery] = useState("")
  const [verdict, setVerdict] = useState<Verdict>("all")
  // Alert-sound filter: SOUND_ALL/ANY/NONE or one specific soundKey.
  const [sound, setSound] = useState(SOUND_ALL)
  // Source (poe.ninja bucket) filter: SINGLE-select -- clicking a card focuses
  // that source alone, clicking it again clears back to all. One-at-a-time is
  // the deliberate model (a click always answers "what is THIS market?");
  // null = all sources. Driven by the SourceCards strip AND the per-row
  // Source badges -- one shared state.
  const [source, setSource] = useState<string | null>(null)
  const [minValue, setMinValue] = useState("")
  // The row whose detail side panel is open; null = closed. Cleared whenever
  // rows regenerate -- a panel must never outlive the row list it came from.
  const [selected, setSelected] = useState<EconomyRow | null>(null)
  // The page's ONE price unit -- Value column, min-value input, hidden-value
  // tile, source cards all follow it, so no two numbers on screen ever wear
  // different currencies. Stored as an override (null = the snapshot's own
  // primary) so a pick that the next loaded game's snapshot cannot convert
  // ("ex" -> poe1) self-heals to that snapshot's primary instead of lying.
  const [unitChoice, setUnitChoice] = useState<string | null>(null)
  const mode = useThemeMode()

  const game: Game | null = gameOverride ?? filter?.game ?? null
  // The bundled snapshots never change while the page is open; validate each
  // ONCE, not on every search keystroke's re-render (readSnapshot fully
  // validates the ~12k-line data).
  const bundled = useMemo(() => ({ poe1: readSnapshot("poe1"), poe2: readSnapshot("poe2") }), [])
  // The active game's snapshot: the user's upload wins over the bundled data.
  const snapshot = game ? (uploads[game]?.snapshot ?? bundled[game]) : null
  // The header/snapshot-card always show SOME snapshot before a filter picks a
  // game: the freshest upload first, then whichever bundled file exists.
  const displaySnapshot =
    snapshot ?? (lastUpload ? (uploads[lastUpload]?.snapshot ?? null) : null) ?? bundled.poe1 ?? bundled.poe2

  const units = useMemo(() => (snapshot ? displayUnits(snapshot) : []), [snapshot])
  const unit =
    snapshot && unitChoice !== null && units.includes(unitChoice)
      ? unitChoice
      : ((snapshot ?? displaySnapshot)?.primary ?? "chaos")
  const rate = snapshot ? (unitRate(snapshot, unit) ?? 1) : 1

  function pickUnit(next: string) {
    if (!snapshot || next === unit) return
    // The typed threshold rewrites into the new unit so it keeps meaning the
    // SAME price -- without this, "50" would silently jump from 50c to 50div
    // and the "display preference" claim below would be a lie.
    setMinValue((prev) => rescaleThreshold(prev, rate, unitRate(snapshot, next) ?? 1))
    setUnitChoice(next)
  }

  // Provenance of the snapshot the card DISPLAYS: which game it belongs to,
  // whether it came from an upload (and its file name), and whether a bundled
  // snapshot still exists to revert to.
  const shownGame: Game | null = displaySnapshot?.game ?? game
  const shownUpload = shownGame !== null ? uploads[shownGame] : undefined
  const isUploadShown = displaySnapshot !== null && shownUpload?.snapshot === displaySnapshot
  const uploadName = isUploadShown && shownUpload !== undefined ? shownUpload.name : null
  const canRevert = isUploadShown && shownGame !== null && bundled[shownGame] !== null

  async function handleSnapshotFile(file: File) {
    const loaded = await loadSnapshotFile(file)
    if (loaded.snapshot === null) {
      setSnapshotNote({ kind: "error", text: `${loaded.name}: ${loaded.error ?? "could not be read."}` })
      return
    }
    const snap = loaded.snapshot
    if (game !== null && snap.game === game) {
      // Replacing the ACTIVE snapshot may change the effective display unit
      // (different primary, or the chosen unit loses its rate). A typed
      // min-value threshold would then silently mean a different price, so
      // unit state resets rather than lies. Same-unit uploads keep everything.
      const nextUnit =
        unitChoice !== null && displayUnits(snap).includes(unitChoice) ? unitChoice : snap.primary
      if (nextUnit !== unit) {
        setUnitChoice(null)
        setMinValue(oneDivineIn(snap, snap.primary))
      }
      setSnapshotNote(null)
    } else if (game !== null) {
      // Kept, not rejected: the upload is remembered for ITS game, and the
      // note says so instead of silently ignoring the file.
      const label = snap.game === "poe1" ? "PoE1" : "PoE2"
      setSnapshotNote({
        kind: "info",
        text: `${loaded.name} is a ${label} snapshot — it will be used when a ${label} filter is loaded.`,
      })
    } else {
      setSnapshotNote(null)
    }
    setUploads((prev) => ({ ...prev, [snap.game]: { name: loaded.name, snapshot: snap } }))
    setLastUpload(snap.game)
  }

  function revertSnapshot() {
    if (shownGame === null) return
    setUploads((prev) => {
      const next = { ...prev }
      delete next[shownGame]
      return next
    })
    setSnapshotNote(null)
    if (lastUpload === shownGame) setLastUpload(null)
  }

  /** Fresh-review filter defaults for a game's snapshot: min-value starts at
   * 1 divine in that snapshot's primary unit (the page's default threshold),
   * or empty when no snapshot/divine rate exists. */
  function resetMinValue(g: Game | null) {
    const snap = g ? (uploads[g]?.snapshot ?? bundled[g]) : null
    setMinValue(snap ? oneDivineIn(snap, snap.primary) : "")
  }

  function overrideGame(g: Game) {
    setGameOverride(g)
    resetMinValue(g)
  }

  async function handleFile(file: File) {
    const loaded = await loadFilterFile(file)
    setFilter(loaded)
    setGameOverride(null)
    setRows(null)
    setFatalError(null)
    // A new filter starts a fresh review: every filter control resets (the
    // min-value to its 1-divine default). Stale state from the previous
    // filter -- source names are per-game buckets, the search and min-value
    // are per-game names/units -- could silently blank the new table with
    // only a forgotten input as the clue.
    setQuery("")
    setVerdict("all")
    setSound(SOUND_ALL)
    setSource(null)
    resetMinValue(loaded.game)
    setUnitChoice(null)
    // Uploaded snapshots deliberately SURVIVE a filter change (upload once,
    // review many filters) -- but the note about the previous pairing doesn't.
    setSnapshotNote(null)
  }

  // Same paint-then-block pattern as App.tsx's compare effect: passive effects
  // run after the commit is painted, and the setTimeout(0) keeps the spinner
  // frame ahead of the ~2s synchronous evaluation pass.
  useEffect(() => {
    if (!filter || !filter.looksLikeFilter || !snapshot) {
      setRows(null)
      return
    }
    setEvaluating(true)
    setFatalError(null)
    setSelected(null)
    const timer = setTimeout(() => {
      try {
        const fc = engine()
        const entries = fc.buildEconomyEntries(snapshot, [filter.blocks], fc.DEFAULT_CONTEXT)
        setRows(entries.map((entry, id) => ({ ...entry, id, outcome: fc.evaluate(filter.blocks, entry.item, entry.ctx) })))
      } catch (err: unknown) {
        setRows(null)
        setFatalError(err instanceof Error ? (err.stack ?? err.message) : String(err))
      } finally {
        setEvaluating(false)
      }
    }, 0)
    return () => clearTimeout(timer)
  }, [filter, snapshot])

  const counts = useMemo(() => (rows ? countVerdicts(rows) : null), [rows])
  const theme = useMemo(() => rdtTheme(mode), [mode])

  // The price heat scale spans ALL rows of the loaded filter, never the
  // filtered view -- a color must keep meaning the same price while the user
  // filters (recolor-on-filter would repaint survivors).
  const heat = useMemo(() => (rows ? buildHeatScale(rows.map((r) => r.line.value)) : null), [rows])

  const toggleSource = useCallback((s: string) => {
    setSource((prev) => (prev === s ? null : s))
  }, [])

  const columns = useMemo(
    () =>
      snapshot
        ? buildColumns({ heat, mode, unit, rate, onSourceClick: toggleSource, activeSource: source, onDetail: setSelected })
        : [],
    [snapshot, heat, mode, unit, rate, toggleSource, source],
  )

  // Two-stage filtering: everything EXCEPT the source selection first, so the
  // source cards can show faceted counts ("where does the current slice
  // live?") no matter which single source is focused.
  const preSource = useMemo(() => {
    if (!rows) return []
    const q = query.trim().toLowerCase()
    const min = Number(minValue)
    const hasMin = minValue.trim() !== "" && !Number.isNaN(min)
    // The typed threshold means the DISPLAYED unit (its placeholder says so),
    // so it converts to primary once here; row values stay primary throughout.
    // The 1e-6 relative slack absorbs the unit toggle's 6-significant-digit
    // rescale of the text plus float division: without it, "100" (c) toggled
    // to "0.1617" (div) parses a hair ABOVE 100c and silently drops the 180
    // rows priced exactly 100 -- measured, not hypothetical. No real price
    // lives inside a one-part-per-million sliver below a typed threshold.
    const minPrimary = (min / rate) * (1 - 1e-6)
    return rows.filter((r) => {
      if (verdict !== "all" && r.outcome.visibility !== verdict) return false
      if (sound !== SOUND_ALL) {
        const k = soundKey(r.outcome)
        const pass = sound === SOUND_ANY ? k !== null : sound === SOUND_NONE ? k === null : k === sound
        if (!pass) return false
      }
      if (hasMin && r.line.value < minPrimary) return false
      if (q && !r.line.name.toLowerCase().includes(q) && !r.line.baseType.toLowerCase().includes(q)) return false
      return true
    })
  }, [rows, query, verdict, sound, minValue, rate])

  const filtered = useMemo(
    () => (source === null ? preSource : preSource.filter((r) => r.line.ninjaType === source)),
    [preSource, source],
  )

  // Every distinct alert sound the loaded filter actually plays across the
  // priced economy -- the sound filter's specific options.
  const sounds = useMemo(() => {
    if (!rows) return []
    const keys = new Set<string>()
    for (const r of rows) {
      const k = soundKey(r.outcome)
      if (k !== null) keys.add(k)
    }
    return [...keys].sort()
  }, [rows])

  // The min-value box starts at (and Reset returns to) 1 divine, so "active"
  // means "differs from that default", not "non-empty".
  const defaultMin = snapshot ? oneDivineIn(snapshot, unit) : ""
  const filtersActive =
    query !== "" || verdict !== "all" || sound !== SOUND_ALL || source !== null || minValue !== defaultMin

  function renderBody() {
    if (!filter) {
      return (
        <p className="mt-6 text-muted-foreground">
          Drop (or choose) a filter above — either game — to see what it shows and hides across the whole
          priced economy. This tool only reads the filter; nothing is ever written back.
        </p>
      )
    }
    if (filter.error !== null || !filter.looksLikeFilter) {
      return <p className="mt-6 text-muted-foreground">Fix the file flagged above, then load it again.</p>
    }
    if (!game) {
      return (
        <div className="mt-6 rounded-lg border border-warning/60 bg-warning-background p-4 text-sm">
          <p>
            This filter has no game banner, so the matching price snapshot cannot be chosen automatically.
            Treat it as:
          </p>
          <div className="mt-2 flex gap-2">
            <Button variant="outline" size="sm" onClick={() => overrideGame("poe1")}>Path of Exile 1</Button>
            <Button variant="outline" size="sm" onClick={() => overrideGame("poe2")}>Path of Exile 2</Button>
          </div>
        </div>
      )
    }
    if (!snapshot) {
      return (
        <div className="mt-6 rounded-lg border border-destructive bg-accent/50 p-4 text-sm">
          <b>No {game === "poe1" ? "PoE1" : "PoE2"} price snapshot is loaded.</b> Drop one on the{" "}
          <b>Price snapshot</b> card above — either the data file written by{" "}
          <code className="font-mono">npm run economy -- --game {game}</code> (
          <code className="font-mono">tools/economy.{game}.js</code>) or its raw JSON. This page never fetches
          prices itself (poe.ninja sends no CORS headers), so the snapshot has to come to it.
        </div>
      )
    }
    if (fatalError) {
      return (
        <pre className="mt-6 overflow-x-auto rounded-lg border border-destructive bg-accent/50 p-4 text-xs">
          {fatalError}
        </pre>
      )
    }
    return (
      <>
        {counts ? (
          <section className="mt-5">
            <StatTiles>
              <StatTile n={counts.show} label="Shown" />
              <StatTile n={counts.hide} label="Hidden" />
              <StatTile n={counts.uncertain} label="Uncertain" uncertain />
              <HiddenValueTile value={counts.hiddenValue * rate} unit={unitShort(unit)} />
            </StatTiles>
            <p className="mt-2 max-w-4xl text-sm text-muted-foreground">
              Uncertain means a rule depends on something this tool cannot know about the item — its mods,
              influence, or class — so the verdict is not claimed. Sort by value and filter to{" "}
              <b>Hidden</b> to review what your filter is throwing away; click a source card (or a row&rsquo;s
              Source badge) to focus on one market at a time.
            </p>
          </section>
        ) : null}

        <section className="mt-4 flex flex-wrap items-center gap-2">
          <Input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search name or base type…"
            className="w-56"
            aria-label="Search items"
          />
          <div role="group" aria-label="Verdict filter" className="flex items-center gap-0.5 rounded-md border p-0.5">
            {/* Active pick wears the full primary fill -- the secondary gray
                was indistinguishable from a hover, so "which verdict am I
                filtering to?" had no answer at a glance. The unit toggle and
                source badges use the same primary = "selected" cue. */}
            {VERDICTS.map((v) => (
              <Button
                key={v}
                variant={v === verdict ? "default" : "ghost"}
                size="xs"
                aria-pressed={v === verdict}
                onClick={() => setVerdict(v)}
              >
                {VERDICT_LABELS[v]}
              </Button>
            ))}
          </div>
          <Select value={sound} onValueChange={setSound}>
            {/* Same primary-tint-when-filtering cue as the source badges. */}
            <SelectTrigger
              className={cn("w-44", sound !== SOUND_ALL && "border-primary bg-primary/10")}
              aria-label="Alert sound filter"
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
          <Input
            type="number"
            min={0}
            step="any"
            value={minValue}
            onChange={(e) => setMinValue(e.target.value)}
            placeholder={`Min value (${unitShort(unit)})`}
            className="w-36"
            inputMode="decimal"
            aria-label="Minimum value"
          />
          {units.length > 1 ? (
            // The page-wide price unit. Single-select segmented control, one
            // unit always active -- a display preference, NOT a row filter, so
            // it stays out of filtersActive/Reset.
            <div role="group" aria-label="Price unit" className="flex items-center gap-0.5 rounded-md border p-0.5">
              {units.map((u) => (
                <Button
                  key={u}
                  variant={u === unit ? "default" : "ghost"}
                  size="xs"
                  aria-pressed={u === unit}
                  title={`Show every value in ${u}`}
                  onClick={() => pickUnit(u)}
                >
                  {unitShort(u)}
                </Button>
              ))}
            </div>
          ) : null}
          {filtersActive ? (
            <Button
              variant="ghost"
              size="sm"
              onClick={() => {
                setQuery("")
                setVerdict("all")
                setSound(SOUND_ALL)
                setSource(null)
                setMinValue(defaultMin)
              }}
            >
              Reset
            </Button>
          ) : null}
          <span className="ml-auto text-sm text-muted-foreground">
            {rows ? `${filtered.length.toLocaleString()} of ${rows.length.toLocaleString()} items` : null}
          </span>
        </section>

        {rows ? (
          <SourceCards
            rows={rows}
            facetRows={preSource}
            active={source}
            unit={unitShort(unit)}
            rate={rate}
            heat={heat}
            mode={mode}
            onToggle={toggleSource}
            onClear={() => setSource(null)}
          />
        ) : null}

        <section className="mt-3">
          {heat ? <HeatLegend heat={heat} mode={mode} unit={unitShort(unit)} rate={rate} /> : null}
          <div className="fc-economy-table overflow-hidden rounded-lg border">
            <DataTable
              columns={columns}
              data={filtered}
              keyField="id"
              theme={theme}
              colorMode={mode}
              expandableRows
              expandableRowsComponent={RuleExpand}
              defaultSortFieldId="value"
              defaultSortAsc={false}
              onRowClicked={setSelected}
              pointerOnHover
              pagination
              paginationPerPage={50}
              paginationRowsPerPageOptions={[25, 50, 100, 250]}
              highlightOnHover
              responsive
              progressPending={evaluating}
              progressComponent={
                <div className="flex items-center gap-2.5 py-8 text-muted-foreground">
                  <Spinner aria-hidden /> Evaluating {snapshot.lines.length.toLocaleString()} priced items
                  against the filter…
                </div>
              }
              noDataComponent={
                <div className="py-8 text-muted-foreground">
                  {rows && rows.length > 0 ? "No items match the current search/filters." : "No items to show."}
                </div>
              }
            />
          </div>
        </section>

        <DetailPanel
          row={selected}
          game={game}
          league={snapshot.league}
          unit={unit}
          rate={rate}
          onClose={() => setSelected(null)}
        />
      </>
    )
  }

  return (
    <>
      <header className="border-b bg-gradient-to-b from-card to-background px-5 py-4">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-3">
          <h1 className="text-lg font-semibold tracking-tight">PoE Filter Economy Review</h1>
          <Badge variant="outline" className="rounded-full text-muted-foreground">
            <b className="text-success">Read-only</b> — this tool never writes, saves, or modifies any filter
            file
          </Badge>
          <div className="ml-auto">
            <ThemeToggle />
          </div>
        </div>
        <p className="mx-auto mt-1.5 max-w-7xl text-sm text-muted-foreground">
          Drop a loot filter below to evaluate every priced item from poe.ninja against it. Everything runs
          locally in this page; the prices are a bundled snapshot ({snapshotSummary(displaySnapshot)}), not a
          live feed — drop a newer snapshot file on the <b>Price snapshot</b> card to bring your own.
        </p>
      </header>

      <div className="mx-auto max-w-7xl px-5 pb-12">
        <section className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2">
          <DropZone who="your" loaded={filter} onFile={(file) => void handleFile(file)} />
          <SnapshotCard
            game={game}
            snapshot={displaySnapshot}
            unit={unit}
            uploadName={uploadName}
            canRevert={canRevert}
            note={snapshotNote}
            onFile={(file) => void handleSnapshotFile(file)}
            onRevert={revertSnapshot}
          />
        </section>

        {renderBody()}

        <footer className="mt-10 border-t pt-4 text-xs text-muted-foreground">
          PoE Filter Economy Review — a local, read-only tool for Path of Exile 1 and 2 filters. Prices:
          poe.ninja snapshots bundled as <code className="font-mono">tools/economy.&lt;game&gt;.js</code>{" "}
          (refresh with <code className="font-mono">npm run economy</code>) or dropped on the Price snapshot
          card. This page fetches no data and writes no files (the one external load is item art in the
          detail panel, an image the browser pulls from the PoE CDN and caches); dropped files never leave
          your browser.
        </footer>
      </div>
    </>
  )
}

function snapshotSummary(snap: EconomySnapshot | null): string {
  if (!snap) return "no snapshot loaded"
  return `${snap.league}, ${new Date(snap.fetchedAt).toLocaleDateString()}`
}

// The heat scale's legend: without it the color is just decoration. Log
// scale, so the strip is labeled with the real domain ends, not lied about as
// linear. Color is never the only channel -- the number sits in every cell.
// Labels wear the page's display unit (domain ends times `rate`); the bins
// themselves stay on primary values, so the colors never move with the toggle.
function HeatLegend({ heat, mode, unit, rate }: { heat: HeatScale; mode: ThemeMode; unit: string; rate: number }) {
  return (
    <div
      className="mb-1.5 flex items-center justify-end gap-2 text-xs text-muted-foreground"
      title="Text color in the Value column: log price scale across every priced item of the loaded filter (stable while filtering)"
    >
      <span>Value heat (log)</span>
      <span className="tabular-nums">{fmtValue(heat.min * rate)}</span>
      <span aria-hidden className="h-2.5 w-28 rounded-full border" style={{ background: heatGradient(mode) }} />
      <span className="tabular-nums">
        {fmtValue(heat.max * rate)} {unit}
      </span>
    </div>
  )
}

function HiddenValueTile({ value, unit }: { value: number; unit: string }) {
  return (
    <div className="flex flex-col gap-0.5 rounded-lg border bg-card px-3 py-2.5 text-center shadow-none">
      <b className="text-2xl leading-tight">
        {fmtValue(value)} <span className="text-sm font-normal text-muted-foreground">{unit}</span>
      </b>
      <span className="text-xs text-muted-foreground">Total value of hidden items</span>
    </div>
  )
}
