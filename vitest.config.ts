import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['tests/**/*.test.ts'],
    // The golden tests parse and compare full real filters (5172-line PoE2,
    // 10520-line PoE1) against seven stock NeverSink tiers each. These are real
    // workloads, not slow tests.
    testTimeout: 600_000,
    hookTimeout: 600_000,
    // Minutes of uninterrupted synchronous CPU per worker starves the default
    // worker-thread RPC channel: every test PASSES yet the run exits 1 with
    // "Timeout calling onTaskUpdate". Child processes ride it out.
    pool: 'forks',
  },
});
