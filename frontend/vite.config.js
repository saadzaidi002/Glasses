import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react()],
  // On Vercel the site is published from dist/; otherwise FastAPI serves it from app/static.
  build: process.env.VERCEL ? { outDir: 'dist' } : { outDir: '../app/static', emptyOutDir: true },
  // `npm run dev` forwards API calls to the live Hugging Face server, so logging in on localhost works
  // like on Vercel. Set API_TARGET=http://127.0.0.1:8080 to use a Python server on this computer instead.
  server: {
    proxy: {
      '/api': {
        target: process.env.API_TARGET || 'https://smsaad001-memory-glasses.hf.space',
        changeOrigin: true,
      },
    },
  },
})
