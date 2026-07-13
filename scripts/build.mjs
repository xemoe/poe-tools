// scripts/build.mjs -- bundles src/engine/*.ts into the committed classic-script IIFE
// the two HTML pages load. Run via `npm run build`.
import { build } from 'esbuild';
import { writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
export const BUNDLE_PATH = join(ROOT, 'tools', 'engine.bundle.js');

const BANNER = [
  '// tools/engine.bundle.js -- GENERATED. DO NOT EDIT.',
  '//',
  '// Built from src/engine/*.ts by `npm run build` (esbuild). Committed on purpose:',
  '// it is the only way tools/filter-compare.html stays double-clickable with nothing',
  '// installed -- TypeScript compiles to ES modules, and type="module" DIES on file://.',
  '// `npm run verify:bundle` fails if this file has drifted from the source.',
].join('\n');

/** Builds the bundle and returns its text. Never writes. */
export async function buildBundleText() {
  const result = await build({
    entryPoints: [join(ROOT, 'src', 'engine', 'index.ts')],
    bundle: true,
    format: 'iife', // classic script, NOT a module -- see the banner
    target: 'es2019',
    platform: 'browser',
    write: false,
    banner: { js: BANNER },
    legalComments: 'none',
  });
  return result.outputFiles[0].text;
}

// Only write when run directly (`node scripts/build.mjs`), not when imported by
// verify-bundle.mjs -- a verifier that rewrites the file it is verifying always passes.
if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const text = await buildBundleText();
  writeFileSync(BUNDLE_PATH, text);
  console.log(`built tools/engine.bundle.js (${text.length} bytes)`);
}
