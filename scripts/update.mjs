// scripts/update.mjs -- runs the FilterBlade update report.
//
//   npm run update -- <path-to-new-export.filter> [--all]
//
// Node can strip TypeScript types on its own, but it cannot resolve the engine's
// EXTENSIONLESS relative imports (`from './parser'`), so src/cli/update.ts is bundled
// with esbuild -- the dependency this repo already has -- and then imported. The
// bundle is a throwaway under node_modules/.cache: it is not an artifact, unlike
// tools/engine.bundle.js, which is committed on purpose.
//
// This file owns `process` (argv in, exit code out). src/cli/update.ts does not touch
// it, which is what keeps the report a pure function the tests can drive in memory.
import { build } from 'esbuild';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const OUT_DIR = join(ROOT, 'node_modules', '.cache', 'poe2-update');
const OUT = join(OUT_DIR, 'update.mjs');

const result = await build({
  entryPoints: [join(ROOT, 'src', 'cli', 'update.ts')],
  bundle: true,
  format: 'esm',
  platform: 'node', // leaves node:fs / node:path as real imports
  target: 'node20',
  write: false,
  legalComments: 'none',
});

mkdirSync(OUT_DIR, { recursive: true });
writeFileSync(OUT, result.outputFiles[0].text);

const { main } = await import(pathToFileURL(OUT).href);
const { output, exitCode } = main({ root: ROOT, argv: process.argv.slice(2) });

console.log(output);
process.exitCode = exitCode;
