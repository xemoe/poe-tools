// scripts/economy.mjs -- fetches poe.ninja economy snapshots into tools/.
//
//   npm run economy                    # both games, current challenge league each
//   npm run economy -- --game poe1 --league "Mirage"
//
// Same execution model as scripts/update.mjs: src/cli/economy.ts is bundled with
// esbuild into a throwaway under node_modules/.cache and imported. This wrapper
// owns process (argv, exit code, network fetch, file writes); the TS module is
// dependency-injected so the tests can drive it entirely offline.
//
// THIS IS THE ONLY NETWORKED COMMAND IN THE REPO. The browser pages stay
// zero-network: they load the committed tools/economy.<game>.js files this
// script writes. Re-run it whenever fresher prices (or a new league) matter.
import { build } from 'esbuild';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const OUT_DIR = join(ROOT, 'node_modules', '.cache', 'poe2-economy');
const OUT = join(OUT_DIR, 'economy.mjs');

const result = await build({
  entryPoints: [join(ROOT, 'src', 'cli', 'economy.ts')],
  bundle: true,
  format: 'esm',
  platform: 'node',
  target: 'node20',
  write: false,
  legalComments: 'none',
});

mkdirSync(OUT_DIR, { recursive: true });
writeFileSync(OUT, result.outputFiles[0].text);

const { main } = await import(pathToFileURL(OUT).href);
const { files, output, exitCode } = await main({
  argv: process.argv.slice(2),
  fetchImpl: fetch,
});

for (const [name, text] of Object.entries(files)) {
  writeFileSync(join(ROOT, 'tools', name), text);
}

console.log(output);
process.exitCode = exitCode;
