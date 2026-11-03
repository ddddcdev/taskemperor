import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'

// The dev server proxies the API to a running `temperor` (just dev-server).
export default defineConfig({
  plugins: [react(), tailwindcss()],
  // The licenses of the bundled dependencies, served with the UI and shipped
  // in the release archives.
  build: { license: { fileName: 'THIRD-PARTY-WEB.md' } },
  server: {
    proxy: { '/api': 'http://127.0.0.1:3100' },
  },
  test: {
    environment: 'jsdom',
  },
})
