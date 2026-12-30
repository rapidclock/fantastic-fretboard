import { defineConfig } from 'vitest/config';

// some tests work through thousands of cases, and GitHub's machines can take twice as long as usual
export default defineConfig({ test: { include: ['tests/unit/**/*.test.ts'], testTimeout: 30_000 } });
