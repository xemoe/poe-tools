// src/ui/components/Banners.tsx -- everything the user must not miss, above the
// views: fatal errors, unreadable files, unparsed/unevaluatable line listings,
// the cross-game warning, and the self-comparison note.
import { useState } from "react"
import type { ReactNode } from "react"
import { ChevronRight } from "lucide-react"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible"
import type { LoadedFilter } from "../lib/filter-file"

interface BannersProps {
  fatalError: string | null
  a: LoadedFilter | null
  b: LoadedFilter | null
}

function CollapsibleBanner({
  variant,
  summary,
  children,
}: {
  variant: "warning" | "quiet"
  summary: string
  children: ReactNode
}) {
  const [open, setOpen] = useState(false)
  return (
    <Alert variant={variant} className="mt-2.5">
      <Collapsible open={open} onOpenChange={setOpen} className="col-start-2">
        <CollapsibleTrigger className="flex items-start gap-1 text-left font-medium">
          <ChevronRight
            className={`mt-0.5 size-3.5 shrink-0 transition-transform ${open ? "rotate-90" : ""}`}
            aria-hidden
          />
          {summary}
        </CollapsibleTrigger>
        <CollapsibleContent className="mt-2 flex flex-col gap-2">{children}</CollapsibleContent>
      </Collapsible>
    </Alert>
  )
}

function SourceLineList({ f, label, pick }: { f: LoadedFilter; label: string; pick: "unparsed" | "ambiguousDisabled" }) {
  const lines = f[pick]
  if (!f.looksLikeFilter || !lines.length) return null
  return (
    <div className="text-xs">
      <p>{label}:</p>
      <ul className="mt-1 max-h-56 list-disc overflow-auto pl-5">
        {lines.map((u) => (
          <li key={`${u.line}-${u.text}`}>
            L{u.line}: <code className="font-mono">{u.text}</code>
          </li>
        ))}
      </ul>
    </div>
  )
}

// The blocks that carry an unreadable line, each with the line(s) in question
// and the tag that identifies the rule. The design doc is explicit: "An unknown
// condition keyword marks its block unevaluatable; the block is LISTED rather
// than skipped." A bare count of lines is not a list of blocks.
function UnevaluatableList({ f, label }: { f: LoadedFilter; label: string }) {
  if (!f.looksLikeFilter || !f.unevaluatable.length) return null
  return (
    <div className="text-xs">
      <p>{label}:</p>
      <ul className="mt-1 max-h-56 list-disc overflow-auto pl-5">
        {f.unevaluatable.map((block) => (
          <li key={block.line}>
            L{block.line} <b>{block.kind}</b>
            {block.tag && block.tag.type ? (
              <>
                {" "}
                <code className="font-mono">
                  {block.tag.type}
                  {block.tag.tier ? `/${block.tag.tier}` : ""}
                </code>
              </>
            ) : null}{" "}
            — cannot be evaluated:
            <ul className="list-disc pl-5">
              {block.unrecognized.map((n) => (
                <li key={n.line}>
                  L{n.line}: <code className="font-mono">{String(n.raw).trim()}</code>
                </li>
              ))}
            </ul>
          </li>
        ))}
      </ul>
    </div>
  )
}

export function Banners({ fatalError, a, b }: BannersProps) {
  const banners: ReactNode[] = []

  if (fatalError) {
    banners.push(
      <Alert key="fatal" variant="destructive" className="mt-2.5">
        <AlertTitle>Internal error while comparing</AlertTitle>
        <AlertDescription className="break-all whitespace-pre-wrap">{fatalError}</AlertDescription>
      </Alert>,
    )
  }

  for (const [slot, f] of [["A", a], ["B", b]] as const) {
    const who = slot === "A" ? "Your" : "Their"
    if (f && f.error !== null) {
      banners.push(
        <Alert key={`err-${slot}`} variant="destructive" className="mt-2.5">
          <AlertTitle className="line-clamp-none">
            {who} file could not be read: {f.error}
          </AlertTitle>
        </Alert>,
      )
    } else if (f && !f.looksLikeFilter) {
      banners.push(
        <Alert key={`nofilter-${slot}`} variant="destructive" className="mt-2.5">
          <AlertTitle className="line-clamp-none">
            {who} file has no Show/Hide blocks — this does not look like a filter.
          </AlertTitle>
        </Alert>,
      )
    }
  }

  const okA = a !== null && a.looksLikeFilter ? a : null
  const okB = b !== null && b.looksLikeFilter ? b : null

  const unparsedTotal = (okA?.unparsed.length ?? 0) + (okB?.unparsed.length ?? 0)
  const unevalTotal = (okA?.unevaluatable.length ?? 0) + (okB?.unevaluatable.length ?? 0)
  if (unparsedTotal > 0) {
    banners.push(
      <CollapsibleBanner
        key="unparsed"
        variant="warning"
        summary={`${unparsedTotal} line(s) not understood, in ${unevalTotal} rule(s) that therefore cannot be evaluated`}
      >
        <p className="text-xs">
          These rules are neither assumed to match nor assumed to be skipped: every item they could affect is
          reported <b>uncertain</b> rather than guessed. Nothing was dropped.
        </p>
        {okA ? <UnevaluatableList f={okA} label="Yours" /> : null}
        {okB ? <UnevaluatableList f={okB} label="Theirs" /> : null}
        {okA ? <SourceLineList f={okA} label="All unreadable lines, yours" pick="unparsed" /> : null}
        {okB ? <SourceLineList f={okB} label="All unreadable lines, theirs" pick="unparsed" /> : null}
      </CollapsibleBanner>,
    )
  }

  const ambigTotal = (okA?.ambiguousDisabled.length ?? 0) + (okB?.ambiguousDisabled.length ?? 0)
  if (ambigTotal > 0) {
    banners.push(
      <CollapsibleBanner
        key="ambig"
        variant="quiet"
        summary={`${ambigTotal} ambiguous line(s) inside disabled blocks (expected — not shown as errors)`}
      >
        {okA ? <SourceLineList f={okA} label="Yours" pick="ambiguousDisabled" /> : null}
        {okB ? <SourceLineList f={okB} label="Theirs" pick="ambiguousDisabled" /> : null}
      </CollapsibleBanner>,
    )
  }

  if (okA && okB && okA.game && okB.game && okA.game !== okB.game) {
    banners.push(
      <Alert key="crossgame" variant="warning" className="mt-2.5">
        <AlertTitle>These filters are for different games</AlertTitle>
        <AlertDescription>
          One is Path of Exile 1, the other Path of Exile 2. The comparison still runs (nothing is blocked), but
          the differences below mostly reflect the two games&rsquo; different items and rules, not choices either
          filter author made.
        </AlertDescription>
      </Alert>,
    )
  }

  if (okA && okB && okA.text === okB.text) {
    banners.push(
      <Alert key="selfcompare" variant="quiet" className="mt-2.5">
        <AlertTitle className="line-clamp-none font-normal">
          Both files have byte-identical contents — this is a self-comparison.
        </AlertTitle>
      </Alert>,
    )
  }

  if (!banners.length) return null
  return <div>{banners}</div>
}
