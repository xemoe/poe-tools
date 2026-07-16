// src/ui/components/ThemeToggle.tsx -- standard shadcn light/dark, driven by the
// `dark` class on <html>. A tiny inline script in filter-compare.html's <head>
// applies the saved choice BEFORE first paint (no flash of the wrong theme);
// this button only flips and persists it. localStorage can be unavailable on
// file:// in some browsers; then the choice simply does not persist.
import { useState } from "react"
import { Moon, Sun } from "lucide-react"
import { Button } from "@/components/ui/button"

const STORAGE_KEY = "fc-theme"

export function ThemeToggle() {
  const [dark, setDark] = useState(() => document.documentElement.classList.contains("dark"))

  function toggle() {
    const next = !dark
    document.documentElement.classList.toggle("dark", next)
    try {
      localStorage.setItem(STORAGE_KEY, next ? "dark" : "light")
    } catch {
      // theme still applies for this page load
    }
    setDark(next)
  }

  return (
    <Button
      variant="outline"
      size="icon-sm"
      onClick={toggle}
      aria-label={dark ? "Switch to light theme" : "Switch to dark theme"}
      title={dark ? "Switch to light theme" : "Switch to dark theme"}
    >
      {dark ? <Sun /> : <Moon />}
    </Button>
  )
}
