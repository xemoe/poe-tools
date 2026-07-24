// src/ui/lib/outcome.ts -- pure helpers for turning engine outcomes into
// something drawable. No DOM, no React: OutcomeChip renders what these return.
import type { Color, Directive, Style } from "../../engine/types"

export function cssColor(arr: Color | null | undefined, fallback: string): string {
  if (!arr || !arr.length) return fallback
  const [r, g, b] = arr
  const a = arr.length > 3 ? arr[3] : 255
  return `rgba(${r},${g},${b},${(a / 255).toFixed(3)})`
}

// Maps the game's 18-45 SetFontSize range onto a readable ~10-28px UI range.
// Relative only -- explicitly not meant to be pixel-accurate (see the design
// doc: "approximate is fine").
export function fontPx(fontSize: number | undefined): number {
  const fs = fontSize || 32
  const px = 11 + (fs - 18) * (17 / 27)
  return Math.min(28, Math.max(10, px))
}

// What to call ONE condition in the "Depends on: ..." tooltip. Most carry a
// keyword. One shape does not: the parser records `{keyword: null}` for a body
// line that is not even directive-SHAPED (it still marks its block
// unevaluatable, which is why it reaches us at all). Joining `c.keyword`
// straight into the tooltip printed a literal "Depends on: null" -- a
// non-answer dressed up as an answer. Name the real thing instead: the line.
export function conditionLabel(c: Directive | null | undefined): string {
  if (c && c.keyword) return c.keyword
  const raw = c && c.raw ? String(c.raw).trim() : ""
  return raw ? `an unreadable line — ${raw}` : "an unreadable line"
}

/** The alert sound an outcome plays, as a sound filter's option key -- the
 * custom file name ("3uniques.mp3") or "#id" for a built-in PlayAlertSound,
 * null when it plays none. Custom wins when a block carries both, matching the
 * chip annotations (OutcomeExtras). Structurally typed so tests feed it minimal
 * fixtures. Lives here rather than on either page: BOTH the economy review's
 * sound filter and the compare page's two per-side sound filters key on it. */
export function soundKey(outcome: { style: Pick<Style, "sound" | "builtinSound"> }): string | null {
  if (outcome.style.sound) return outcome.style.sound.file
  if (outcome.style.builtinSound) return `#${outcome.style.builtinSound.id}`
  return null
}

export function styleDiffSummary(a: Style | null | undefined, b: Style | null | undefined): string[] {
  const sa: Partial<Style> = a ?? {}
  const sb: Partial<Style> = b ?? {}
  const differs = (x: unknown, y: unknown) => JSON.stringify(x) !== JSON.stringify(y)
  const out: string[] = []
  if (differs(sa.textColor, sb.textColor)) out.push("text color")
  if (differs(sa.bgColor, sb.bgColor)) out.push("background")
  if (differs(sa.borderColor, sb.borderColor)) out.push("border")
  if ((sa.fontSize || 32) !== (sb.fontSize || 32)) out.push("font size")
  if (differs(sa.minimapIcon, sb.minimapIcon)) out.push("minimap icon")
  if (differs(sa.beam, sb.beam)) out.push("beam")
  if (differs(sa.sound, sb.sound) || differs(sa.builtinSound, sb.builtinSound)) out.push("sound")
  if (!!sa.disableDropSound !== !!sb.disableDropSound) out.push("drop sound")
  return out
}
