import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: { tsconfigPaths: true },
  test: {
    globals: true,
    root: './',
    include: ['**/*.e2e-spec.ts'],
    // All e2e files share the one ecommerce_test database: run them one at a time.
    fileParallelism: false,
    // Real MySQL, migrations and concurrency rounds take longer than unit tests.
    testTimeout: 30_000,
    hookTimeout: 60_000,
  },
});
