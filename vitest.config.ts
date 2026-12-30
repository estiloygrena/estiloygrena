import { defineConfig } from 'vitest/config';
import { fileURLToPath } from 'node:url';
export default defineConfig({
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
  test: { fileParallelism: !process.env.TEST_DATABASE_URL, include: ['tests/**/*.test.ts'], testTimeout: 20_000, hookTimeout: 30_000 },
});
