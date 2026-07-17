// scripts/build.mjs -- builds the THREE committed artifacts the browser tool
// ships: tools/engine.bundle.js, tools/app.bundle.js and tools/app.css.
// Run via `npm run build`.
//
// All three are committed on purpose: the page must keep opening by
// double-click with nothing installed. TypeScript compiles to ES modules and
// type="module" DIES on file://, so both bundles are classic-script IIFEs.
// `npm run verify:bundle` fails if any of them has drifted from the source.
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

export const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
export const BUNDLE_PATH = join(ROOT, 'tools', 'engine.bundle.js');
export const APP_BUNDLE_PATH = join(ROOT, 'tools', 'app.bundle.js');
export const ECONOMY_BUNDLE_PATH = join(ROOT, 'tools', 'economy.bundle.js');
export const APP_CSS_PATH = join(ROOT, 'tools', 'app.css');

const ENGINE_BANNER = [
  '// tools/engine.bundle.js -- GENERATED. DO NOT EDIT.',
  '//',
  '// Built from src/engine/*.ts by `npm run build` (esbuild). Committed on purpose:',
  '// it is the only way tools/filter-compare.html stays double-clickable with nothing',
  '// installed -- TypeScript compiles to ES modules, and type="module" DIES on file://.',
  '// `npm run verify:bundle` fails if this file has drifted from the source.',
].join('\n');

const APP_BANNER = [
  '// tools/app.bundle.js -- GENERATED. DO NOT EDIT.',
  '//',
  '// The React + shadcn/ui page, built from src/ui/*.tsx by `npm run build` (esbuild,',
  '// minified). A classic-script IIFE for the same reason as engine.bundle.js: the page',
  '// must keep opening by double-click on file:// with nothing installed. It reads the',
  '// engine from the global FC that engine.bundle.js (loaded first) defines.',
  '// `npm run verify:bundle` fails if this file has drifted from the source.',
].join('\n');

const ECONOMY_BANNER = [
  '// tools/economy.bundle.js -- GENERATED. DO NOT EDIT.',
  '//',
  '// The economy-review page (React + react-data-table-component), built from',
  '// src/ui/economy/*.tsx by `npm run build` (esbuild, minified). A classic-script',
  '// IIFE for the same reason as the other bundles: the page must keep opening by',
  '// double-click on file:// with nothing installed. It reads the global FC from',
  '// engine.bundle.js and the FC_ECONOMY data that tools/economy.<game>.js define',
  '// (both loaded first). `npm run verify:bundle` fails if this file has drifted.',
].join('\n');

const CSS_BANNER = [
  '/* tools/app.css -- GENERATED. DO NOT EDIT.',
  ' * Compiled from src/ui/app.css by `npm run build` (@tailwindcss/cli, minified).',
  ' * Committed so the page keeps working from file:// with nothing installed.',
  ' * `npm run verify:bundle` fails if this file has drifted from the source. */',
].join('\n');

/** Builds the engine bundle and returns its text. Never writes. */
export async function buildBundleText() {
  const result = await build({
    entryPoints: [join(ROOT, 'src', 'engine', 'index.ts')],
    bundle: true,
    format: 'iife', // classic script, NOT a module -- see the banner
    target: 'es2019',
    platform: 'browser',
    write: false,
    banner: { js: ENGINE_BANNER },
    legalComments: 'none',
  });
  return result.outputFiles[0].text;
}

/** Builds the React app bundle and returns its text. Never writes. */
export async function buildAppBundleText() {
  const result = await build({
    entryPoints: [join(ROOT, 'src', 'ui', 'main.tsx')],
    bundle: true,
    format: 'iife', // classic script, NOT a module -- see the banner
    target: 'es2019',
    platform: 'browser',
    write: false,
    minify: true,
    jsx: 'automatic',
    define: { 'process.env.NODE_ENV': '"production"' },
    banner: { js: APP_BANNER },
    legalComments: 'none',
  });
  return result.outputFiles[0].text;
}

/** Builds the economy-review app bundle and returns its text. Never writes. */
export async function buildEconomyBundleText() {
  const result = await build({
    entryPoints: [join(ROOT, 'src', 'ui', 'economy', 'main.tsx')],
    bundle: true,
    format: 'iife', // classic script, NOT a module -- see the banner
    target: 'es2019',
    platform: 'browser',
    write: false,
    minify: true,
    jsx: 'automatic',
    define: { 'process.env.NODE_ENV': '"production"' },
    banner: { js: ECONOMY_BANNER },
    legalComments: 'none',
  });
  return result.outputFiles[0].text;
}

/** Compiles the Tailwind CSS and returns its text. Writes only a temp file. */
export function buildCssText() {
  const tmp = mkdtempSync(join(tmpdir(), 'fc-css-'));
  const out = join(tmp, 'app.css');
  try {
    execFileSync(
      process.execPath,
      [
        join(ROOT, 'node_modules', '@tailwindcss', 'cli', 'dist', 'index.mjs'),
        '-i', join(ROOT, 'src', 'ui', 'app.css'),
        '-o', out,
        '--minify',
      ],
      { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'] },
    );
    return `${CSS_BANNER}\n${readFileSync(out, 'utf8')}`;
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
}

// Only write when run directly (`node scripts/build.mjs`), not when imported by
// verify-bundle.mjs -- a verifier that rewrites the file it is verifying always passes.
if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const engineText = await buildBundleText();
  writeFileSync(BUNDLE_PATH, engineText);
  console.log(`built tools/engine.bundle.js (${engineText.length} bytes)`);

  const appText = await buildAppBundleText();
  writeFileSync(APP_BUNDLE_PATH, appText);
  console.log(`built tools/app.bundle.js (${appText.length} bytes)`);

  const economyText = await buildEconomyBundleText();
  writeFileSync(ECONOMY_BUNDLE_PATH, economyText);
  console.log(`built tools/economy.bundle.js (${economyText.length} bytes)`);

  const cssText = buildCssText();
  writeFileSync(APP_CSS_PATH, cssText);
  console.log(`built tools/app.css (${cssText.length} bytes)`);
}
