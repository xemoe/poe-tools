import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['tests/**/*.test.ts'],
    // The golden tests parse and compare a 5172-line filter against seven stock
    // NeverSink tiers; the differential gate does it twice (once per engine). These
    // are real workloads, not slow tests.
    testTimeout: 600_000,
    hookTimeout: 600_000,
  },
});
