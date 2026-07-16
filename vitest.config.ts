import { availableParallelism } from 'node:os';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['tests/**/*.test.ts'],
    // The golden tests parse and compare full real filters (5172-line PoE2,
    // 10520-line PoE1) against seven stock NeverSink tiers each. These are real
    // workloads, not slow tests.
    testTimeout: 600_000,
    hookTimeout: 600_000,
    // The golden files block their worker's event loop with 10s+ of synchronous
    // CPU per test. Under vitest 3 that intermittently starved the runner's RPC
    // channel: every test PASSED yet the run exited 1 with "Timeout calling
    // onTaskUpdate". vitest 4's rewritten pool layer is what actually fixed it;
    // forks + head-room are kept as cheap insurance.
    pool: 'forks',
    maxWorkers: Math.max(1, availableParallelism() - 2),
  },
});
