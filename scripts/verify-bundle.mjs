// scripts/verify-bundle.mjs -- fails if the COMMITTED tools/engine.bundle.js has
// drifted from src/engine/*.ts.
//
// The bundle is a build artifact that is committed, which is normally poor practice.
// It is correct here: it is the only way the browser tool stays zero-install. This
// check is what stops it rotting.
import { existsSync, readFileSync } from 'node:fs';
import { buildBundleText, BUNDLE_PATH } from './build.mjs';

const fresh = await buildBundleText();

if (!existsSync(BUNDLE_PATH)) {
  console.error('FAIL: tools/engine.bundle.js does not exist. Run `npm run build` and commit it.');
  process.exit(1);
}

// Compare CRLF-insensitively: git may check the artifact out with native line endings
// on another machine, and that is not drift.
const norm = (s) => s.replace(/\r\n/g, '\n');
const committed = readFileSync(BUNDLE_PATH, 'utf8');

if (norm(committed) !== norm(fresh)) {
  console.error(
    'FAIL: the committed tools/engine.bundle.js is STALE -- it does not match a fresh build of\n' +
    '      src/engine/*.ts. The browser tool ships the bundle, not the source, so a stale bundle\n' +
    '      means the page the user double-clicks is running code nobody reviewed.\n' +
    '      Fix: `npm run build`, then commit tools/engine.bundle.js.',
  );
  process.exit(1);
}

console.log('OK: tools/engine.bundle.js matches a fresh build of src/engine/*.ts');
