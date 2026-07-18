// src/ui/components/OutcomeChip.tsx -- one filter's verdict on one item, drawn
// the way the game would draw it (approximately -- the chip renders the
// FILTER'S colors on a dark backdrop in both themes, because filter colors
// assume the game's dark screen).
import type { ReactNode } from "react"
import type { Item, MinimapIcon, Outcome } from "../../engine/types"
import { NAMED_COLOR, SHAPE_GLYPH } from "../constants"
import { conditionLabel, cssColor, fontPx } from "../lib/outcome"
import { Badge } from "@/components/ui/badge"

function MinimapGlyph({ icon }: { icon: MinimapIcon }) {
  const color = NAMED_COLOR[icon.color] || "#888"
  const glyph = SHAPE_GLYPH[icon.shape] || "●"
  const sizePx = icon.size === 0 ? 16 : icon.size === 1 ? 13 : 10
  return (
    <span
      className="ml-1.5 cursor-help [text-shadow:0_0_2px_var(--glyph-halo)]"
      style={{ color, fontSize: sizePx }}
      title={`Minimap icon: ${icon.color} ${icon.shape}, size ${icon.size}`}
    >
      {glyph}
    </span>
  )
}

function StyleUncertainMark({ outcome }: { outcome: Outcome }) {
  if (!outcome.styleUncertain) return null
  return (
    <span
      className="ml-1 cursor-help font-bold text-warning"
      title="Styling not fully pinned: an ambiguous rule on the way to this decision may or may not really apply. This is flagged, never overstated."
    >
      ±
    </span>
  )
}

export function DecidedInfo({ outcome }: { outcome: Outcome | null }) {
  if (!outcome || !outcome.decidedBy) return null
  const b = outcome.decidedBy
  const tag = b.tag && b.tag.type ? ` ${b.tag.type}${b.tag.tier ? `/${b.tag.tier}` : ""}` : ""
  return (
    <div className="text-xs text-muted-foreground">
      decided by L{b.line}
      {tag}
    </div>
  )
}

export function HiddenChip() {
  return <span className="italic text-muted-foreground">hidden</span>
}

/** The chip's trailing annotations -- minimap icon, beam, the four distinct
 * sound directives, drop-sound-off. Split out so the economy page can render
 * them in its Item column while the compare page keeps them inline after the
 * chip (OutcomeChip's showExtras). Only a SHOWN item has any: hide and
 * uncertain verdicts return null. */
export function OutcomeExtras({ outcome }: { outcome: Outcome | null }) {
  if (!outcome || outcome.visibility !== "show") return null
  const s = outcome.style
  const extras: ReactNode[] = []
  if (s.minimapIcon) extras.push(<MinimapGlyph key="mm" icon={s.minimapIcon} />)
  if (s.beam) {
    extras.push(
      <span
        key="beam"
        className="ml-1.5 inline-block h-3.5 w-[5px] cursor-help rounded-sm align-middle [box-shadow:0_0_0_1px_var(--glyph-halo)]"
        style={{ background: NAMED_COLOR[s.beam.color] || "#888" }}
        title={`Beam: ${s.beam.color}${s.beam.temp ? " (temporary)" : ""}`}
      />,
    )
  }
  // The four sound directives are four DIFFERENT sounds, and the chips say so:
  // "optional" (CustomAlertSoundOptional) and "positional" (PlayAlertSoundPositional)
  // are not decoration, they are the whole difference between two filters that
  // otherwise look identical here.
  if (s.sound) {
    extras.push(
      <span
        key="snd"
        className="ml-1.5 text-xs text-muted-foreground"
        title={s.sound.optional ? "Custom alert sound (optional — CustomAlertSoundOptional)" : "Custom alert sound"}
      >
        ♪ {s.sound.file}
        {s.sound.optional ? <i> (optional)</i> : null}
      </span>,
    )
  }
  if (s.builtinSound) {
    extras.push(
      <span
        key="bsnd"
        className="ml-1.5 text-xs text-muted-foreground"
        title={
          s.builtinSound.positional
            ? "Built-in alert sound (positional — PlayAlertSoundPositional)"
            : "Built-in alert sound"
        }
      >
        ♪ #{s.builtinSound.id}
        {s.builtinSound.positional ? <i> (positional)</i> : null}
      </span>,
    )
  }
  if (s.disableDropSound) {
    extras.push(
      <span key="dds" className="ml-1.5 text-xs text-muted-foreground">
        (drop sound off)
      </span>,
    )
  }
  if (extras.length === 0) return null
  return <>{extras}</>
}

export function OutcomeChip({
  item,
  outcome,
  showExtras = true,
}: {
  item: Item
  outcome: Outcome | null
  /** false = the caller renders OutcomeExtras somewhere else (economy page's
   * Item column); the chip stays purely the in-game look. */
  showExtras?: boolean
}) {
  if (!outcome) return <span className="text-muted-foreground">n/a</span>

  if (outcome.visibility === "uncertain") {
    const reasons: string[] = []
    const seen = new Set<string>()
    for (const c of outcome.uncertainBecause || []) {
      const label = conditionLabel(c)
      if (!seen.has(label)) {
        seen.add(label)
        reasons.push(label)
      }
    }
    const why = reasons.length
      ? reasons.join(", ")
      : item.isPattern
        ? "BaseType pattern ambiguity"
        : "an undecidable condition"
    return (
      <Badge
        variant="outline"
        className="cursor-help rounded-md border-dashed border-warning/60 bg-warning-background text-warning"
        title={`Depends on: ${why}`}
      >
        uncertain
      </Badge>
    )
  }

  if (outcome.visibility === "hide") {
    return (
      <>
        <HiddenChip />
        <StyleUncertainMark outcome={outcome} />
      </>
    )
  }

  const s = outcome.style

  return (
    <>
      <span
        // max-w-full + wrap: a long unique name folds inside its cell instead
        // of overflowing it (both tool pages put chips in width-capped cells).
        className="inline-block max-w-full whitespace-normal rounded px-2 py-0.5 font-semibold leading-normal"
        style={{
          overflowWrap: "anywhere",
          color: cssColor(s.textColor, "rgb(200,200,200)"),
          background: cssColor(s.bgColor, "var(--chip)"),
          border: `1px solid ${s.borderColor ? cssColor(s.borderColor, "transparent") : "rgba(255,255,255,.15)"}`,
          fontSize: `${fontPx(s.fontSize).toFixed(1)}px`,
        }}
      >
        {item.name || "item"}
      </span>
      <StyleUncertainMark outcome={outcome} />
      {showExtras ? <OutcomeExtras outcome={outcome} /> : null}
    </>
  )
}
