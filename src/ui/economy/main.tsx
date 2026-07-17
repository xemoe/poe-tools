// src/ui/economy/main.tsx -- entry point, bundled by `npm run build` into
// tools/economy.bundle.js: a classic-script IIFE, because type="module" dies on
// file:// and the page must keep opening by double-click with nothing installed.
// Loads AFTER engine.bundle.js (global FC) and the economy.<game>.js data files.
import { createRoot } from "react-dom/client"
import { getEngine } from "../fc"
import { EconomyApp } from "./EconomyApp"

function EngineMissing() {
  return (
    <div className="mx-auto max-w-2xl px-5 py-10">
      <h1 className="text-lg font-semibold">PoE Filter Economy Review</h1>
      <p className="mt-3 text-sm">
        <b>engine.bundle.js did not load.</b> This page needs the committed bundles next to it:{" "}
        <code className="font-mono">tools/engine.bundle.js</code>,{" "}
        <code className="font-mono">tools/economy.bundle.js</code> and the{" "}
        <code className="font-mono">tools/economy.&lt;game&gt;.js</code> data files. If you are working from
        source, run <code className="font-mono">npm run build</code> (and{" "}
        <code className="font-mono">npm run economy</code> for the data).
      </p>
    </div>
  )
}

const rootEl = document.getElementById("root")
if (rootEl) {
  createRoot(rootEl).render(getEngine() ? <EconomyApp /> : <EngineMissing />)
}
