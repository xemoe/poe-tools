// src/ui/main.tsx -- entry point, bundled by `npm run build` into
// tools/app.bundle.js: a classic-script IIFE, because type="module" dies on
// file:// and the page must keep opening by double-click with nothing installed.
import { createRoot } from "react-dom/client"
import { App } from "./App"
import { getEngine } from "./fc"

function EngineMissing() {
  return (
    <div className="mx-auto max-w-2xl px-5 py-10">
      <h1 className="text-lg font-semibold">PoE Loot Filter Compare</h1>
      <p className="mt-3 text-sm">
        <b>engine.bundle.js did not load.</b> This page needs both committed bundles next to it:{" "}
        <code className="font-mono">tools/engine.bundle.js</code> and{" "}
        <code className="font-mono">tools/app.bundle.js</code>. If you are working from source, run{" "}
        <code className="font-mono">npm run build</code>.
      </p>
    </div>
  )
}

const rootEl = document.getElementById("root")
if (rootEl) {
  createRoot(rootEl).render(getEngine() ? <App /> : <EngineMissing />)
}
