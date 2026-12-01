// node:sqlite prints an ExperimentalWarning on Node 22 in every test worker.
process.env.NODE_NO_WARNINGS = '1';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['tests/**/*.test.ts', 'server/test/**/*.test.ts'],
    environment: 'node',
  },
});
