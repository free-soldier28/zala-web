import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
    // модули используют localStorage и window.* — подменяем минимальными шимами
    setupFiles: ['./src/test/setup.ts'],
  },
})
