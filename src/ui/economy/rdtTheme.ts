// src/ui/economy/rdtTheme.ts -- wires react-data-table-component's theme to the
// page's shadcn design tokens. Every color is a `var(--token)` REFERENCE, not a
// resolved value: the component sets these as inline --rdt-* variables, and the
// var() indirection means one theme object stays correct in BOTH light and dark
// (the tokens themselves flip with the `dark` class). Only colorScheme -- which
// controls native scrollbar/selection rendering -- needs the actual mode.
import type { Theme } from "react-data-table-component"
import type { ThemeMode } from "./useThemeMode"

export function rdtTheme(mode: ThemeMode): Partial<Theme> {
  return {
    colorScheme: mode,
    primary: "var(--primary)",
    text: {
      primary: "var(--foreground)",
      secondary: "var(--muted-foreground)",
      disabled: "var(--muted-foreground)",
    },
    background: {
      default: "var(--card)",
      header: "var(--card)",
      footer: "var(--card)",
    },
    divider: { default: "var(--border)" },
    highlightOnHover: {
      default: "var(--accent)",
      text: "var(--accent-foreground)",
    },
    striped: {
      default: "var(--muted)",
      text: "var(--foreground)",
    },
    button: {
      default: "var(--foreground)",
      focus: "var(--accent)",
      hover: "var(--accent)",
      disabled: "var(--muted-foreground)",
    },
    context: {
      background: "var(--popover)",
      text: "var(--popover-foreground)",
    },
    selected: {
      default: "var(--accent)",
      text: "var(--accent-foreground)",
    },
  }
}
