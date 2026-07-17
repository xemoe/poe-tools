// src/ui/economy/useThemeMode.ts -- observes the `dark` class ThemeToggle flips
// on <html>, so React state (the data table's colorMode prop) follows the theme
// without ThemeToggle having to know who is listening.
import { useEffect, useState } from "react"

export type ThemeMode = "light" | "dark"

const current = (): ThemeMode => (document.documentElement.classList.contains("dark") ? "dark" : "light")

export function useThemeMode(): ThemeMode {
  const [mode, setMode] = useState<ThemeMode>(current)

  useEffect(() => {
    const observer = new MutationObserver(() => setMode(current()))
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] })
    return () => observer.disconnect()
  }, [])

  return mode
}
