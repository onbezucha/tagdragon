import { defineConfig } from 'vitest/config';
import { resolve } from 'path';

export default defineConfig({
  resolve: {
    alias: {
      '@': resolve(__dirname, 'src'),
    },
  },
  test: {
    include: ['tests/**/*.test.ts'],
    environment: 'jsdom',
    globals: true,
    coverage: {
      // F10 (stabilization audit): coverage gate. Baseline measured 2026-09-23:
      // lines 59.65 / branches 51.95 / functions 57.19 / statements 61.07.
      // Thresholds sit ~5 pp below reality so CI stays green; tighten over time.
      provider: 'v8',
      include: ['src/**/*.ts'],
      thresholds: {
        lines: 54,
        branches: 46,
        functions: 52,
        statements: 56,
      },
    },
  },
});
