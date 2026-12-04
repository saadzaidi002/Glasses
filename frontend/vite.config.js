import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react()],
  // The built dashboard is served by FastAPI.
  build: { outDir: '../app/static', emptyOutDir: true },
  // `npm run dev` forwards API calls to the Python server.
  server: {
    proxy: {
      '/api': 'http://127.0.0.1:8080',
      '/logout': 'http://127.0.0.1:8080',
      '/login': {
        target: 'http://127.0.0.1:8080',
        bypass: (req) => (req.method === 'GET' ? '/index.html' : undefined),
      },
    },
  },
})
