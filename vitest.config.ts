import { defineConfig } from 'vitest/config'
import vue from '@vitejs/plugin-vue'
import { fileURLToPath, URL } from 'node:url'

export default defineConfig({
  plugins: [vue()],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  test: {
    environment: 'jsdom',
    include: ['tests/**/*.test.ts'],
    setupFiles: ['tests/setup.ts'],
    // inline the git dependency so its ESM dist gets bundled by vite
    // (its internal imports are extensionless; raw node externalization fails)
    server: {
      deps: {
        inline: ['xlsxreader'],
      },
    },
    // 5 s default timed out under parallel import storms (known flake family,
    // 2026-12-13: agentSession + chartOption, each green in isolation) — the
    // real-api files set their own generous timeouts
    testTimeout: 20000,
  },
})
