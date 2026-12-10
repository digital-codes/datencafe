import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
import { fileURLToPath, URL } from 'node:url'

// https://vitejs.dev/config/
export default defineConfig({
  plugins: [vue()],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
      'danfojs/dist/danfojs-base': fileURLToPath(
        new URL('./node_modules/danfojs/dist/danfojs-base/', import.meta.url)
      ),
      'danfojs/dist/danfojs-browser/src': fileURLToPath(
        new URL('./node_modules/danfojs/dist/danfojs-browser/src/', import.meta.url)
      ),
    },
  },
})
