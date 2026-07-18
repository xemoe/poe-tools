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
import { engine } from "../fc"
import { loadFilterFile } from "../lib/filter-file"
import type { LoadedFilter } from "../lib/filter-file"
import { buildColumns } from "./columns"
import {
  countVerdicts, displayUnits, fmtValue, readSnapshot, rescaleThreshold, unitRate, unitShort,
} from "./data"
import type { EconomyRow } from "./data"
import { buildHeatScale, heatGradient } from "./heat"
import type { HeatScale } from "./heat"
import { rdtTheme } from "./rdtTheme"
import { RuleExpand } from "./RuleExpand"
import { SourceCards } from "./SourceCards"
import { useThemeMode } from "./useThemeMode"
import type { ThemeMode } from "./useThemeMode"

type Verdict = "all" | "show" | "hide" | "uncertain"

export function EconomyApp() {
  const [filter, setFilter] = useState<LoadedFilter | null>(null)
  const [gameOverride, setGameOverride] = useState<Game | null>(null)
  const [rows, setRows] = useState<EconomyRow[] | null>(null)
  const [evaluating, setEvaluating] = useState(false)
  const [fatalError, setFatalError] = useState<string | null>(null)
  const [query, setQuery] = useState("")
  const [verdict, setVerdict] = useState<Verdict>("all")
  // Source (poe.ninja bucket) filter: SINGLE-select -- clicking a card focuses
  // that source alone, clicking it again clears back to all. One-at-a-time is
  // the deliberate model (a click always answers "what is THIS market?");
  // null = all sources. Driven by the SourceCards strip AND the per-row
  // Source badges -- one shared state.
  const [source, setSource] = useState<string | null>(null)
  const [minValue, setMinValue] = useState("")
  // The page's ONE price unit -- Value column, min-value input, hidden-value
  // tile, source cards all follow it, so no two numbers on screen ever wear
  // different currencies. Stored as an override (null = the snapshot's own
  // primary) so a pick that the next loaded game's snapshot cannot convert
  // ("ex" -> poe1) self-heals to that snapshot's primary instead of lying.
  const [unitChoice, setUnitChoice] = useState<string | null>(null)
  const mode = useThemeMode()

  const game: Game | null = gameOverride ?? filter?.game ?? null
  const snapshot = useMemo(() => (game ? readSnapshot(game) : null), [game])
  // The header/snapshot-card always show SOME snapshot (poe1 until a filter
  // picks a game). Memoized on [game] so readSnapshot's full validation of the
  // ~12k-line data does NOT re-run on every search keystroke's re-render.
  const displaySnapshot = useMemo(() => snapshot ?? readSnapshot("poe1"), [snapshot])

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

  async function handleFile(file: File) {
    const loaded = await loadFilterFile(file)
    setFilter(loaded)
    setGameOverride(null)
    setRows(null)
    setFatalError(null)
    // A new filter starts a fresh review: every filter control resets. Stale
    // state from the previous filter -- source names are per-game buckets, the
    // search and min-value are per-game names/units -- could silently blank
    // the new table with only a forgotten input as the clue.
    setQuery("")
    setVerdict("all")
    setSource(null)
    setMinValue("")
    setUnitChoice(null)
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
    () => (snapshot ? buildColumns({ heat, mode, unit, rate, onSourceClick: toggleSource, activeSource: source }) : []),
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
      if (hasMin && r.line.value < minPrimary) return false
      if (q && !r.line.name.toLowerCase().includes(q) && !r.line.baseType.toLowerCase().includes(q)) return false
      return true
    })
  }, [rows, query, verdict, minValue, rate])

  const filtered = useMemo(
    () => (source === null ? preSource : preSource.filter((r) => r.line.ninjaType === source)),
    [preSource, source],
  )

  const filtersActive = query !== "" || verdict !== "all" || source !== null || minValue !== ""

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
            <Button variant="outline" size="sm" onClick={() => setGameOverride("poe1")}>Path of Exile 1</Button>
            <Button variant="outline" size="sm" onClick={() => setGameOverride("poe2")}>Path of Exile 2</Button>
          </div>
        </div>
      )
    }
    if (!snapshot) {
      return (
        <div className="mt-6 rounded-lg border border-destructive bg-accent/50 p-4 text-sm">
          <b>No {game === "poe1" ? "PoE1" : "PoE2"} economy snapshot is loaded.</b> This page needs the committed
          data file <code className="font-mono">tools/economy.{game}.js</code> next to it. To (re)generate it, run{" "}
          <code className="font-mono">npm run economy -- --game {game}</code> and reload this page. (Only that
          command talks to poe.ninja — this page itself makes no network requests.)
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
          <Select value={verdict} onValueChange={(v) => setVerdict(v as Verdict)}>
            <SelectTrigger className="w-36" aria-label="Verdict filter">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All verdicts</SelectItem>
              <SelectItem value="show">Shown</SelectItem>
              <SelectItem value="hide">Hidden</SelectItem>
              <SelectItem value="uncertain">Uncertain</SelectItem>
            </SelectContent>
          </Select>
          <Input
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
                  variant={u === unit ? "secondary" : "ghost"}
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
                setSource(null)
                setMinValue("")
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
          locally in this page; the prices are a committed snapshot ({snapshotSummary(displaySnapshot)}), not a
          live feed.
        </p>
      </header>

      <div className="mx-auto max-w-7xl px-5 pb-12">
        <section className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2">
          <DropZone who="your" loaded={filter} onFile={(file) => void handleFile(file)} />
          <SnapshotCard game={game} snapshot={displaySnapshot} unit={unit} />
        </section>

        {renderBody()}

        <footer className="mt-10 border-t pt-4 text-xs text-muted-foreground">
          PoE Filter Economy Review — a local, read-only tool for Path of Exile 1 and 2 filters. Prices:
          poe.ninja snapshots committed as <code className="font-mono">tools/economy.&lt;game&gt;.js</code>{" "}
          (refresh with <code className="font-mono">npm run economy</code>). This page makes no network
          requests and writes no files.
        </footer>
      </div>
    </>
  )
}

function snapshotSummary(snap: EconomySnapshot | null): string {
  if (!snap) return "no snapshot loaded"
  return `${snap.league}, ${new Date(snap.fetchedAt).toLocaleDateString()}`
}

// `unit` is the page's DISPLAY unit, not the data file's: every number on the
// page follows the toggle, so a card naming the snapshot's fixed primary here
// would invite reading toggled values in the wrong currency.
function SnapshotCard({ game, snapshot: snap, unit }: { game: Game | null; snapshot: EconomySnapshot | null; unit: string }) {
  const shown: Game = snap?.game ?? game ?? "poe1"
  return (
    <div className="rounded-xl border bg-card px-5 py-4 text-sm">
      <div className="font-semibold">Price snapshot</div>
      {snap ? (
        <div className="mt-1 text-muted-foreground">
          <b className="text-foreground">{shown === "poe1" ? "PoE1" : "PoE2"}</b> · league{" "}
          <b className="text-foreground">{snap.league}</b> · {snap.lines.length.toLocaleString()} priced items ·
          fetched {new Date(snap.fetchedAt).toLocaleString()} · values in {unit}
          {game === null ? <div className="mt-1 text-xs">Showing {shown} until a filter is loaded.</div> : null}
        </div>
      ) : (
        <div className="mt-1 text-muted-foreground">
          No committed snapshot for <b>{shown}</b>. Run <code className="font-mono">npm run economy</code>.
        </div>
      )}
    </div>
  )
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
