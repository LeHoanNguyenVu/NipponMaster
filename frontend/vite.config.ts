import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
  ],
  server: {
    host: true,
    port: 3000,
    strictPort: true,
    proxy: {
      '/api': {
        target: 'http://127.0.0.1:8088',
        changeOrigin: true,
        proxyTimeout: 300000,
        timeout: 300000,
      },
      '/ws': {
        target: 'http://127.0.0.1:8088',
        changeOrigin: true,
        ws: true,
      }
    }
  }
})
