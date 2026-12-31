import { defineConfig } from 'vitest/config'

// Separate from vite.config.ts: unit tests don't need Tailwind or the PWA plugin.
export default defineConfig({
  resolve: {
    alias: [{ find: /^@\//, replacement: '/src/' }],
  },
  test: {
    // e2e/ holds node:test and Playwright scripts with their own runners; vitest only runs unit tests.
    include: ['src/**/*.test.{ts,tsx}'],
    environment: 'jsdom',
    setupFiles: ['./src/test-setup.ts'],
  },
})
