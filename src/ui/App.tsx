// src/ui/App.tsx -- state + orchestration for the filter-compare tool. The
// engine does all the thinking (window.FC, loaded from engine.bundle.js); this
// component owns the two loaded files, the context knobs, the debounced
// compare, and which of the four views is showing.
import { useEffect, useMemo, useRef, useState } from "react"
import type { CompareResult, Context, Coverage, RuleDiffResult } from "../engine/types"
import { Badge } from "@/components/ui/badge"
import { Spinner } from "@/components/ui/spinner"
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { Banners } from "./components/Banners"
import { CategoryCards } from "./components/CategoryCards"
import { ContextBar } from "./components/ContextBar"
import type { CtxValues } from "./components/ContextBar"
import { DropZone } from "./components/DropZone"
import { ItemFilterBar } from "./components/ItemFilterBar"
import { CoverageLine, StatsBar } from "./components/StatsBar"
import { ThemeToggle } from "./components/ThemeToggle"
import { AllItemsView } from "./components/views/AllItemsView"
import { DiffView } from "./components/views/DiffView"
import { RulesView } from "./components/views/RulesView"
import { SideView } from "./components/views/SideView"
import { StrictView } from "./components/views/StrictView"
import {
  COMPARE_CHUNK_ITEMS, CTX_FIELDS, DEBOUNCE_MS, FILTERABLE_VIEWS, VIEW_TABS,
} from "./constants"
import type { ViewId } from "./constants"
import { engine } from "./fc"
import { loadFilterFile } from "./lib/filter-file"
import type { LoadedFilter } from "./lib/filter-file"
import {
  bucketize, hasRowFilters, matchesCategory, matchesExceptCategory, NO_ROW_FILTERS, soundOptions,
} from "./lib/rowfilter"
import type { RowFilters } from "./lib/rowfilter"

function initialCtxValues(): CtxValues {
  const defaults = engine().DEFAULT_CONTEXT as unknown as Record<string, unknown>
  const values: CtxValues = {}
  for (const f of CTX_FIELDS) {
    const def = defaults[f.key]
    values[f.key] = f.type === "bool" ? def === true : String(def)
  }
  return values
}

/** The old readCtx(): raw edited values -> the engine Context, NaN -> 0. */
function buildContext(values: CtxValues): Context {
  const ctx: Record<string, string | number | boolean> = {}
  for (const f of CTX_FIELDS) {
    const v = values[f.key]
    if (f.type === "bool") ctx[f.key] = v === true
    else if (f.type === "rarity" || f.type === "enum") ctx[f.key] = String(v)
    else {
      const n = Number(v)
      ctx[f.key] = Number.isNaN(n) ? 0 : n
    }
  }
  // CTX_FIELDS covers every key of DEFAULT_CONTEXT (tools/tests.html pins the
  // engine-side count), so the record IS a complete Context.
  return ctx as unknown as Context
}

export function App() {
  const [a, setA] = useState<LoadedFilter | null>(null)
  const [b, setB] = useState<LoadedFilter | null>(null)
  const [ctxValues, setCtxValues] = useState<CtxValues>(initialCtxValues)
  const [view, setView] = useState<ViewId>("diff")
  const [result, setResult] = useState<CompareResult | null>(null)
  const [coverage, setCoverage] = useState<Coverage | null>(null)
  const [ruleDiff, setRuleDiff] = useState<RuleDiffResult | null>(null)
  const [comparing, setComparing] = useState(false)
  // Which items the tables show. Purely a VIEW over the finished comparison --
  // it never re-runs the compare, so typing in the search box costs one pass
  // over ~2.6k already-computed rows.
  const [filters, setFilters] = useState<RowFilters>(NO_ROW_FILTERS)
  const [fatalError, setFatalError] = useState<string | null>(null)
  const [status, setStatus] = useState("Waiting for both filters…")
  // Bumping this is the ONE way a comparison starts; the effect below reacts.
  const [compareTick, setCompareTick] = useState(0)
  const debounceRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)

  function scheduleCompare(delay: number) {
    setStatus(delay ? "Context changed — recomparing shortly…" : "Comparing…")
    clearTimeout(debounceRef.current)
    debounceRef.current = setTimeout(() => setCompareTick((t) => t + 1), delay)
  }

  async function handleFile(slot: "A" | "B", file: File) {
    const loaded = await loadFilterFile(file)
    const setSlot = slot === "A" ? setA : setB
    setSlot(loaded)
    setResult(null)
    setCoverage(null)
    setRuleDiff(null)
    setFatalError(null)
    // A new file starts a fresh comparison: category names and sound keys are
    // per-filter, so stale ones could silently blank every table with only a
    // forgotten control as the clue.
    setFilters(NO_ROW_FILTERS)
  }

  // A file load triggers the compare from STATE, not from the drop handler:
  // deciding "is the other slot loaded?" inside handleFile read the other slot
  // from a stale closure, so two files dropped in quick succession (before a
  // re-render) never auto-compared. This effect always sees both fresh slots.
  useEffect(() => {
    if (a && b && a.looksLikeFilter && b.looksLikeFilter) scheduleCompare(0)
    else setStatus("Waiting for both filters…")
  }, [a, b])

  function handleCtxChange(key: string, value: string | boolean) {
    setCtxValues((prev) => ({ ...prev, [key]: value }))
    if (a && b) scheduleCompare(DEBOUNCE_MS)
  }

  function handleReset() {
    setCtxValues(initialCtxValues())
    if (a && b) scheduleCompare(0)
  }

  // A full pass over the real filter measures ~2.2s -- never block the UI
  // thread without feedback. The item set is sliced and FC.compare runs once
  // per slice (mergeCompareResults reassembles the exact monolithic result --
  // golden-test-pinned), yielding to the event loop between slices so the
  // status line actually paints. The initial setTimeout(0) keeps the first
  // paint ahead of the first slice (passive effects run after the commit is
  // painted). Between slices the yield is a MessageChannel task, NOT
  // setTimeout: background tabs clamp timers to >=1s, which would stretch a
  // ~20-slice compare to ~20s in a background tab. (And NOT
  // requestAnimationFrame -- rAF is throttled to nothing in background tabs,
  // which would stall the compare until the tab is foregrounded.)
  //
  // A context change or new file mid-compare bumps compareTick; the cleanup
  // flips `cancelled` so the superseded run stops slicing and writes nothing.
  useEffect(() => {
    if (compareTick === 0) return
    if (!a || !b || !a.looksLikeFilter || !b.looksLikeFilter) return
    setComparing(true)
    setFatalError(null)
    setStatus("Comparing…")
    let cancelled = false
    const yieldToEventLoop = () =>
      new Promise<void>((resolve) => {
        const ch = new MessageChannel()
        ch.port1.onmessage = () => resolve()
        ch.port2.postMessage(null)
      })
    const timer = setTimeout(async () => {
      try {
        const ctx = buildContext(ctxValues)
        // PURE PERFORMANCE. Byte-identical input in both zones means both
        // sides are the same pure function of the same world, so reusing one
        // blocks array lets the comparator elide the second (provably
        // identical) evaluate call per world -- roughly halving the work. It
        // no longer changes a single answer, and it must not: a golden test
        // pins the two paths to identical buckets on the real filter.
        const blocksA = a.blocks
        const blocksB = a.text === b.text ? blocksA : b.blocks
        const derived = engine().deriveItemSet([blocksA, blocksB])
        const items = derived.items
        const slices: (typeof items)[] = []
        for (let i = 0; i < items.length; i += COMPARE_CHUNK_ITEMS) {
          slices.push(items.slice(i, i + COMPARE_CHUNK_ITEMS))
        }
        // Degenerate pair with zero derived items: still one (empty) compare,
        // so the result is the engine's own honest empty answer, not a fake.
        if (slices.length === 0) slices.push([])
        const parts: CompareResult[] = []
        for (const slice of slices) {
          if (cancelled) return
          parts.push(engine().compare(blocksA, blocksB, slice, ctx))
          const done = Math.min(parts.length * COMPARE_CHUNK_ITEMS, items.length)
          setStatus(`Comparing… ${done}/${items.length} items`)
          await yieldToEventLoop()
        }
        if (cancelled) return
        setResult(engine().mergeCompareResults(parts))
        setCoverage(derived.coverage)
        setRuleDiff(engine().ruleDiff(blocksA, blocksB))
        setComparing(false)
        setStatus("Up to date")
      } catch (err: unknown) {
        if (cancelled) return
        setComparing(false)
        setResult(null)
        setCoverage(null)
        setRuleDiff(null)
        setFatalError(err instanceof Error ? (err.stack ?? err.message) : String(err))
        setStatus("Error — see below")
      }
    }, 0)
    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  }, [compareTick])

  // Two-stage filtering, the same shape the economy page uses: everything
  // EXCEPT the category selection first, so the category cards can show
  // FACETED counts ("where does the current slice live?") no matter which
  // single category is focused.
  const preCategory = useMemo(
    () => (result ? result.rows.filter((row) => matchesExceptCategory(row, filters)) : []),
    [result, filters],
  )
  const filteredRows = useMemo(
    () => preCategory.filter((row) => matchesCategory(row, filters.category)),
    [preCategory, filters.category],
  )
  // The Differences and Side-by-side views read buckets, so the filtered rows
  // are re-grouped into the same eight the comparator produced.
  const filteredBuckets = useMemo(() => bucketize(filteredRows), [filteredRows])
  const sounds = useMemo(
    () => ({
      mine: soundOptions(result?.rows ?? [], "mine"),
      theirs: soundOptions(result?.rows ?? [], "theirs"),
    }),
    [result],
  )
  const showFilters = result !== null && !fatalError && FILTERABLE_VIEWS.includes(view)

  function renderActiveView() {
    if (!a || !b) {
      return (
        <p className="text-muted-foreground">
          Drop (or choose) both your filter and theirs above to begin. This tool only reads them — nothing is
          ever written back.
        </p>
      )
    }
    if (!a.looksLikeFilter || !b.looksLikeFilter) {
      return <p className="text-muted-foreground">Fix the file(s) flagged above, then load them again.</p>
    }
    if (fatalError) {
      return <p className="text-muted-foreground">Comparison did not complete. See the error above.</p>
    }
    if (comparing && !result) {
      return (
        <div className="flex items-center gap-2.5 py-4 text-muted-foreground">
          <Spinner aria-hidden /> Comparing — this can take a couple of seconds on a full-size filter…
        </div>
      )
    }
    if (!result) {
      return (
        <p className="text-muted-foreground">
          Click <b>Compare now</b> to run the comparison.
        </p>
      )
    }
    if (view === "diff") return <DiffView buckets={filteredBuckets} />
    if (view === "side") return <SideView rows={filteredBuckets.bothShowDiffer} />
    if (view === "all") return <AllItemsView rows={filteredRows} />
    if (view === "strict") return <StrictView result={result} />
    return <RulesView ruleDiff={ruleDiff} />
  }

  return (
    <>
      <header className="border-b bg-gradient-to-b from-card to-background px-5 py-4">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-3">
          <h1 className="text-lg font-semibold tracking-tight">PoE Loot Filter Compare</h1>
          <Badge variant="outline" className="rounded-full text-muted-foreground">
            <b className="text-success">Read-only</b> — this tool never writes, saves, or modifies any filter
            file
          </Badge>
          <div className="ml-auto">
            <ThemeToggle />
          </div>
        </div>
        <p className="mx-auto mt-1.5 max-w-6xl text-sm text-muted-foreground">
          Drop your loot filter and someone else&rsquo;s below. Everything runs locally in this page; nothing is
          uploaded anywhere and nothing on disk is ever changed.
        </p>
      </header>

      <div className="mx-auto max-w-6xl px-5 pb-12">
        <section className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2">
          <DropZone who="your" loaded={a} onFile={(file) => void handleFile("A", file)} />
          <DropZone who="their" loaded={b} onFile={(file) => void handleFile("B", file)} />
        </section>

        <ContextBar
          values={ctxValues}
          onChange={handleCtxChange}
          onCompare={() => {
            if (a && b) scheduleCompare(0)
          }}
          onReset={handleReset}
          status={status}
        />

        <Tabs value={view} onValueChange={(v) => setView(v as ViewId)} className="mt-5">
          <TabsList>
            {VIEW_TABS.map((t) => (
              <TabsTrigger key={t.id} value={t.id}>
                {t.label}
              </TabsTrigger>
            ))}
          </TabsList>
        </Tabs>

        <Banners fatalError={fatalError} a={a} b={b} />

        <StatsBar result={result} comparing={comparing} />
        <CoverageLine coverage={coverage} />

        {/* The tiles above stay on the WHOLE comparison; these controls narrow
            only the item tables below, and the bar states its own match count
            so the two numbers are never mistaken for each other. */}
        {showFilters && result ? (
          <>
            <ItemFilterBar
              filters={filters}
              sounds={sounds}
              matched={filteredRows.length}
              total={result.rows.length}
              active={hasRowFilters(filters)}
              onChange={(patch) => setFilters((prev) => ({ ...prev, ...patch }))}
              onReset={() => setFilters(NO_ROW_FILTERS)}
            />
            <CategoryCards
              rows={result.rows}
              facetRows={preCategory}
              active={filters.category}
              onToggle={(category) =>
                setFilters((prev) => ({ ...prev, category: prev.category === category ? null : category }))
              }
              onClear={() => setFilters((prev) => ({ ...prev, category: null }))}
            />
          </>
        ) : null}

        <main className="mt-4">{renderActiveView()}</main>

        <footer className="mt-10 border-t pt-4 text-xs text-muted-foreground">
          PoE Loot Filter Compare — a local, read-only comparison tool for Path of Exile 1 and 2 filters. Engine:{" "}
          <code className="font-mono">tools/engine.bundle.js</code> (built from{" "}
          <code className="font-mono">src/engine/*.ts</code>). No network requests, no file writes.
        </footer>
      </div>
    </>
  )
}
