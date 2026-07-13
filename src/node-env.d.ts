// The exact slice of Node's stdlib this repo's TypeScript uses, declared locally.
//
// WHY NOT @types/node: the port is pinned to exactly three dependencies
// (typescript, vitest, esbuild). @types/node is a fourth, and every symbol the CLI
// and the tests actually touch fits in the 20 lines below. If they ever grow a real
// appetite for Node's API, add @types/node and delete this file -- do not let it
// grow into a hand-maintained copy of the standard library.
//
// It lives under src/ rather than tests/ because src/cli/update.ts needs it too, and
// production code must not depend on a declaration file that only exists for tests.
// Ambient declarations are program-wide, so tests still see it.
//
// `process` is deliberately ABSENT. src/cli/update.ts takes its argv and its root as
// arguments and RETURNS an exit code, so it never touches `process` -- which is what
// lets the tests drive the whole report with synthetic filters held in memory.
// scripts/update.mjs owns the process, and it is not typechecked.

declare module 'node:fs' {
  export function readFileSync(path: string, encoding: 'utf8'): string;
  export function existsSync(path: string): boolean;
  export function readdirSync(path: string): string[];
}

declare module 'node:path' {
  export function join(...parts: string[]): string;
  export function resolve(...parts: string[]): string;
  export function dirname(p: string): string;
  export function basename(p: string): string;
}

declare module 'node:url' {
  export function fileURLToPath(url: string | URL): string;
}
