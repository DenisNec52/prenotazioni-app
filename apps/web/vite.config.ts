import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { defineConfig } from 'vitest/config'

// In sviluppo /api viene inoltrato al backend: stessa origine, quindi i cookie sameSite=lax funzionano.
// In produzione lo stesso lavoro lo fa la rewrite di Vercel (vercel.json).
export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    proxy: { '/api': { target: 'http://localhost:4000', changeOrigin: false } },
  },
  test: { environment: 'node', include: ['{src,tests}/**/*.test.ts'] },
})
