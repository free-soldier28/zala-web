import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
    // модули используют localStorage и window.* — подменяем минимальными шимами
    setupFiles: ['./src/test/setup.ts'],
    coverage: {
      provider: 'v8',
      // показываем и файлы без тестов — чтобы цифра была честной по всему проекту
      all: true,
      include: ['src/**/*.{ts,tsx}'],
      exclude: ['src/**/*.test.ts', 'src/test/**'],
      reporter: ['text', 'html'],
    },
  },
})
