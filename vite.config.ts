import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// Relative asset paths: the same build runs in a browser (npm run dev / preview) and inside the Android app.
export default defineConfig({
  base: './',
  plugins: [react()],
  server: { port: 5190 },
  build: { outDir: 'dist', chunkSizeWarningLimit: 1500 },
})
