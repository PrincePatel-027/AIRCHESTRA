import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts', 'bench/**/*.test.ts', 'server/src/**/*.test.ts'],
    exclude: ['src/ui/e2e/**', 'node_modules/**'],
  },
})
