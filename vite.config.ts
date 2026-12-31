import { defineConfig } from 'vitest/config'

export default defineConfig({
  build: {
    rolldownOptions: {
      input: ['index.html', 'src/vision/lab/strings/index.html', 'src/vision/lab/index.html'],
    },
  },
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts', 'bench/**/*.test.ts', 'server/src/**/*.test.ts'],
    exclude: ['src/ui/e2e/**', 'node_modules/**'],
  },
})
