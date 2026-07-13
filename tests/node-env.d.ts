// The exact slice of Node's stdlib the test suite uses, declared locally.
//
// WHY NOT @types/node: the port is pinned to exactly three dependencies
// (typescript, vitest, esbuild). @types/node is a fourth, and every symbol the
// tests actually touch fits in the 30 lines below. If the tests ever grow a real
// appetite for Node's API, add @types/node and delete this file -- do not let it
// grow into a hand-maintained copy of the standard library.

declare module 'node:fs' {
  export function readFileSync(path: string, encoding: 'utf8'): string;
  export function writeFileSync(path: string, data: string): void;
  export function existsSync(path: string): boolean;
  export function readdirSync(path: string): string[];
}

declare module 'node:path' {
  export function join(...parts: string[]): string;
  export function resolve(...parts: string[]): string;
  export function dirname(p: string): string;
}

declare module 'node:url' {
  export function fileURLToPath(url: string | URL): string;
}

declare module 'node:vm' {
  export interface Context {
    [key: string]: unknown;
  }
  export function createContext(sandbox: object): Context;
  export function runInContext(code: string, context: Context, options?: { filename?: string }): unknown;
}
