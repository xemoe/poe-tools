// scripts/verify-bundle.mjs -- fails if any COMMITTED tools/ artifact has
// drifted from its source: engine.bundle.js (src/engine), app.bundle.js
// (src/ui) or app.css (src/ui/app.css).
//
// The artifacts are build outputs that are committed, which is normally poor
// practice. It is correct here: it is the only way the browser tool stays
// zero-install. This check is what stops them rotting.
import { existsSync, readFileSync } from 'node:fs';
import {
  APP_BUNDLE_PATH, APP_CSS_PATH, BUNDLE_PATH, ECONOMY_BUNDLE_PATH,
  buildAppBundleText, buildBundleText, buildCssText, buildEconomyBundleText,
} from './build.mjs';

// Compare CRLF-insensitively: git may check an artifact out with native line
// endings on another machine, and that is not drift.
const norm = (s) => s.replace(/\r\n/g, '\n');

const ARTIFACTS = [
  { name: 'tools/engine.bundle.js', path: BUNDLE_PATH, fresh: await buildBundleText() },
  { name: 'tools/app.bundle.js', path: APP_BUNDLE_PATH, fresh: await buildAppBundleText() },
  { name: 'tools/economy.bundle.js', path: ECONOMY_BUNDLE_PATH, fresh: await buildEconomyBundleText() },
  { name: 'tools/app.css', path: APP_CSS_PATH, fresh: buildCssText() },
];
// tools/economy.<game>.js are NOT checked here: they are DATA snapshots written
// by `npm run economy` (network), not builds of committed source -- there is no
// "fresh" to compare against without fetching poe.ninja again.

let failed = false;
for (const { name, path, fresh } of ARTIFACTS) {
  if (!existsSync(path)) {
    console.error(`FAIL: ${name} does not exist. Run \`npm run build\` and commit it.`);
    failed = true;
    continue;
  }
  if (norm(readFileSync(path, 'utf8')) !== norm(fresh)) {
    console.error(
      `FAIL: the committed ${name} is STALE -- it does not match a fresh build of its source.\n` +
      '      The browser tool ships the committed artifacts, not the source, so a stale artifact\n' +
      '      means the page the user double-clicks is running code nobody reviewed.\n' +
      '      Fix: `npm run build`, then commit the tools/ artifacts.',
    );
    failed = true;
    continue;
  }
  console.log(`OK: ${name} matches a fresh build of its source`);
}

if (failed) process.exit(1);
