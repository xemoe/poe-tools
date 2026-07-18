// src/ui/economy/heat.ts -- the page's price heat: a 7-bin, log-scaled,
// single-hue sequential scale in TWO renderings. The source cards tint their
// BACKGROUND with the chip ramp (heatSwatch); the Value column carries the
// same bins as TEXT color on the plain row surface (heatText). Pure math +
// color constants; no DOM, no React, no engine -- deliberately import-free so
// tests hit it directly.
//
// Design rules this encodes (from the data-viz method, not taste):
// - Sequential magnitude = ONE hue, light->dark; never a rainbow.
// - At most 7 color classes carry meaning; past that, adjacent bins blur.
// - Dark mode flips the ANCHOR, not the ramp: "near zero" always recedes into
//   the surface (lightest step on light, darkest step on dark), so the loud
//   end is always the expensive end.
// - The domain is log-scaled because prices span ~6 decades (fusings to
//   mirrors); a linear scale would put every row in bin 0.
// - Text inside a tinted cell picks white-or-ink by the fill's luminance (the
//   one sanctioned exception to "text wears text tokens").
import type { ThemeMode } from "./useThemeMode"

export const HEAT_BINS = 7

// The sequential RED ramp, steps 100/200/300/400/500/600/700 -- the reference
// blue ramp's lightness ladder with the hue moved to red (price heat reads as
// literal heat). Strictly monotone luminance + AA ink per step, pinned by the
// same tests that pinned the blue original.
export const HEAT_RAMP: readonly string[] = [
  "#fbd7d7", "#f5b0b0", "#ec8585", "#e25656", "#c13a3a", "#972423", "#6a1413",
]

const INK_DARK = "#0b0b0b"
const INK_LIGHT = "#ffffff"

/** WCAG relative luminance of a #rrggbb hex. Exported for the contrast tests. */
export function relativeLuminance(hex: string): number {
  const channel = (i: number): number => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  }
  return 0.2126 * channel(1) + 0.7152 * channel(3) + 0.0722 * channel(5)
}

/** WCAG contrast ratio between two hexes. Exported for the contrast tests. */
export function contrastRatio(a: string, b: string): number {
  const la = relativeLuminance(a)
  const lb = relativeLuminance(b)
  const [hi, lo] = la >= lb ? [la, lb] : [lb, la]
  return (hi + 0.05) / (lo + 0.05)
}

// Ink per ramp step, chosen once by which ink CONTRASTS harder -- never per
// render, never by eye.
const INK_FOR_STEP: readonly string[] = HEAT_RAMP.map((bg) =>
  contrastRatio(bg, INK_DARK) >= contrastRatio(bg, INK_LIGHT) ? INK_DARK : INK_LIGHT,
)

export interface HeatSwatch {
  bg: string
  ink: string
}

/** Colors for a bin (0..HEAT_BINS-1). Dark mode reverses the ramp so bin 0
 * (cheap) recedes into the dark surface and the top bin pops light. */
export function heatSwatch(bin: number, mode: ThemeMode): HeatSwatch {
  const clamped = Math.min(Math.max(bin, 0), HEAT_BINS - 1)
  const step = mode === "dark" ? HEAT_BINS - 1 - clamped : clamped
  return { bg: HEAT_RAMP[step], ink: INK_FOR_STEP[step] }
}

// The Value column's TEXT ramp: the same 7 log bins, carried by text color on
// the plain row surface instead of a chip fill. The two arrays are
// PRE-ORIENTED per mode -- dark already runs dim->bright so bin 0 recedes into
// the dark surface -- so unlike heatSwatch there is no anchor flip in
// heatText; flipping again would undo what the arrays encode.
//
// Every step must clear WCAG AA (4.5:1) as 16px semibold TEXT against the
// surfaces it actually sits on (#ffffff light; #09090b/#18181b dark) -- pinned
// by tests. That is why light steps 0-1 sit darker than a naive extension of
// the chip ramp would.
export const HEAT_TEXT_RAMP: Record<ThemeMode, readonly string[]> = {
  light: ["#846e6e", "#9d5551", "#b04340", "#a93532", "#912827", "#731c1b", "#521111"],
  dark: ["#a89292", "#c29090", "#d98f8f", "#ef9090", "#fba3a3", "#ffc2c2", "#ffe4e4"],
}

/** Text color for a bin (0..HEAT_BINS-1) -- the Value column's rendering of
 * the heat scale. Clamps like heatSwatch; never flips (see ramp comment). */
export function heatText(bin: number, mode: ThemeMode): string {
  const clamped = Math.min(Math.max(bin, 0), HEAT_BINS - 1)
  return HEAT_TEXT_RAMP[mode][clamped]
}

/** The legend strip's CSS gradient, cheap->expensive left->right in BOTH
 * modes. Built from the TEXT ramp because the legend explains the Value
 * column, and that is what the Value column now renders; the ramps are
 * pre-oriented per mode, so no reverse here either. */
export function heatGradient(mode: ThemeMode): string {
  return `linear-gradient(90deg, ${HEAT_TEXT_RAMP[mode].join(", ")})`
}

export interface HeatScale {
  /** Domain floor: the smallest positive value in the data. */
  min: number
  /** Domain ceiling: the largest value in the data. */
  max: number
  /** Bin (0..HEAT_BINS-1) for a value; <= 0 lands in bin 0. */
  bin(value: number): number
}

/** Log-scaled bins over the data's positive range. Returns null when there is
 * no range to color (no positive values, or all values equal) -- the caller
 * renders plain cells rather than a fake single-color "scale".
 *
 * The domain comes from ALL rows of the loaded filter, never the filtered
 * view: a color must keep meaning the same price while the user filters
 * (recolor-on-filter is the anti-pattern this guards against). */
export function buildHeatScale(values: readonly number[]): HeatScale | null {
  let min = Infinity
  let max = -Infinity
  for (const v of values) {
    if (v > 0) {
      if (v < min) min = v
      if (v > max) max = v
    }
  }
  if (!(max > min)) return null
  const logMin = Math.log(min)
  const span = Math.log(max) - logMin
  return {
    min,
    max,
    bin(value: number): number {
      if (value <= min) return 0
      const t = (Math.log(value) - logMin) / span
      return Math.min(Math.floor(t * HEAT_BINS), HEAT_BINS - 1)
    },
  }
}
