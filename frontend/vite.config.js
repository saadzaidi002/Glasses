import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react()],
  // On Vercel the site is published from dist/; otherwise FastAPI serves it from app/static.
  build: process.env.VERCEL ? { outDir: 'dist' } : { outDir: '../app/static', emptyOutDir: true },
  // `npm run dev` forwards API calls to the Python server.
  server: { proxy: { '/api': 'http://127.0.0.1:8080' } },
})
