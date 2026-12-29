import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { redirectArticleRequest } from './src/utils/articleRedirect.js'

export default defineConfig({
  plugins: [react(), {
    name: 'legacy-article-redirect',
    configureServer(server) { server.middlewares.use(redirectArticleRequest) },
    configurePreviewServer(server) { server.middlewares.use(redirectArticleRequest) },
  }],
  server: {
    port: 5173,
    proxy: {
      '/api': {
        target: 'http://localhost:5000',
        changeOrigin: true,
      },
      '/uploads': {
        target: 'http://localhost:5000',
        changeOrigin: true,
      },
    },
  },
})
