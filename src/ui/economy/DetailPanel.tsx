// src/ui/economy/DetailPanel.tsx -- the item detail side panel, opened by
// clicking a row (or the item name) in the economy table. Everything shown is
// already in the row: the poe.ninja line (icon URL, explicit mods, price
// facts) and the filter's outcome. The two link buttons are plain hrefs the
// user opens; the panel itself fetches nothing -- the ONLY external load is
// the item-art <img>, which the browser fetches from the PoE CDN and caches
// like any image.
import { ArrowLeftRightIcon, ExternalLinkIcon } from "lucide-react"
import type { Game } from "../../engine/game"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Separator } from "@/components/ui/separator"
import {
  Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle,
} from "@/components/ui/sheet"
import { OutcomeChip, OutcomeExtras } from "../components/OutcomeChip"
import { factsFor, fmtChange, fmtValue, unitShort } from "./data"
import type { EconomyRow } from "./data"
import { poedbUrl, tradeUrl } from "./links"
import { cn } from "@/lib/utils"

export interface DetailPanelProps {
  /** The clicked row; null keeps the sheet closed (and animates it out). */
  row: EconomyRow | null
  game: Game
  /** League name from the active snapshot -- names the trade-site search. */
  league: string
  /** The page's display unit + primary->unit rate, same pair the table uses. */
  unit: string
  rate: number
  onClose: () => void
}

function LinkButton({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <Button variant="outline" size="sm" asChild>
      <a href={href} target="_blank" rel="noopener noreferrer">
        {children}
        <ExternalLinkIcon aria-hidden className="size-3.5" />
      </a>
    </Button>
  )
}

/** Non-modal on purpose: the panel is an inspector, not a dialog -- the table
 * stays clickable so the next row swaps the panel's content in place. */
export function DetailPanel({ row, game, league, unit, rate, onClose }: DetailPanelProps) {
  const line = row?.line
  const trade = line ? tradeUrl(game, league, line) : null
  return (
    <Sheet open={row !== null} modal={false} onOpenChange={(open) => { if (!open) onClose() }}>
      <SheetContent
        side="right"
        overlay={false}
        className="w-full overflow-y-auto sm:max-w-md"
        // Non-modal Radix still closes on outside pointerdown by default;
        // that would close-then-reopen on every row click. The X and Esc close.
        onInteractOutside={(e) => e.preventDefault()}
        aria-describedby={undefined}
      >
        {row && line ? (
          <>
            <SheetHeader className="pb-0 pr-10">
              <div className="flex items-start gap-3">
                {line.icon ? (
                  // Art size varies per item (1x1 currency to 2x4 weapons);
                  // the fixed box reserves layout, object-contain letterboxes.
                  <img
                    src={line.icon}
                    alt=""
                    width={64}
                    height={64}
                    loading="lazy"
                    className="size-16 shrink-0 object-contain"
                  />
                ) : null}
                <div className="min-w-0">
                  <SheetTitle className="text-base leading-tight">{line.name}</SheetTitle>
                  <SheetDescription>
                    {line.baseType !== line.name ? `${line.baseType} — ` : ""}
                    {line.ninjaType}
                  </SheetDescription>
                  <div className="mt-1.5 flex flex-wrap items-center gap-1">
                    {factsFor(line).map((f) => (
                      <Badge key={f} variant="outline" className="rounded-md font-normal text-muted-foreground">
                        {f}
                      </Badge>
                    ))}
                  </div>
                </div>
              </div>
            </SheetHeader>

            <div className="flex flex-col gap-4 px-4 pb-6">
              <div className="flex items-baseline gap-2">
                <span className="text-3xl font-semibold tabular-nums">{fmtValue(line.value * rate)}</span>
                <span className="text-sm text-muted-foreground">{unitShort(unit)}</span>
                {line.change !== undefined && line.change !== 0 ? (
                  <span className={cn("text-sm tabular-nums", line.change > 0 ? "text-success" : "text-destructive")}>
                    {line.change > 0 ? "+" : ""}
                    {fmtChange(line.change)} 7d
                  </span>
                ) : null}
                {line.listingCount ? (
                  <span className="ml-auto text-xs text-muted-foreground">
                    {line.listingCount.toLocaleString()} listings
                  </span>
                ) : null}
              </div>

              <div>
                <div className="mb-1 text-xs font-medium uppercase tracking-wide text-muted-foreground">
                  In game
                </div>
                <OutcomeChip item={{ ...row.item, name: line.name }} outcome={row.outcome} showExtras={false} />
                <div className="-ml-1.5 mt-1 flex flex-wrap items-center">
                  <OutcomeExtras outcome={row.outcome} />
                </div>
              </div>

              {line.explicitMods && line.explicitMods.length > 0 ? (
                <div>
                  <div className="mb-1 text-xs font-medium uppercase tracking-wide text-muted-foreground">
                    Explicit modifiers
                  </div>
                  <ul className="rounded-md border bg-card px-3 py-2 text-xs leading-relaxed text-primary">
                    {line.explicitMods.map((mod, i) => (
                      <li key={i}>{mod}</li>
                    ))}
                  </ul>
                  {line.variants && line.variants > 1 ? (
                    <p className="mt-1 text-xs text-muted-foreground">
                      Mods of the priciest of ×{line.variants} market variants.
                    </p>
                  ) : null}
                </div>
              ) : null}

              <Separator />

              <div className="flex flex-wrap items-center gap-2">
                {trade ? (
                  <LinkButton href={trade}>Find on trade site</LinkButton>
                ) : (
                  <Badge variant="outline" className="gap-1.5 rounded-md py-1.5 font-normal text-muted-foreground">
                    <ArrowLeftRightIcon aria-hidden className="size-3.5" />
                    Traded at the in-game Currency Exchange
                  </Badge>
                )}
                <LinkButton href={poedbUrl(game, line)}>{game === "poe1" ? "poedb" : "poe2db"}</LinkButton>
              </div>
            </div>
          </>
        ) : (
          // Radix requires a Title even while animating closed with no row.
          <SheetHeader>
            <SheetTitle className="sr-only">Item detail</SheetTitle>
          </SheetHeader>
        )}
      </SheetContent>
    </Sheet>
  )
}
