import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react()],
  server: {
    port: 3000,
    proxy: {
      '/api': { target: 'http://127.0.0.1:8081', changeOrigin: true },
      '/output': { target: 'http://127.0.0.1:8081', changeOrigin: true },
    },
  },
  build: {
    rollupOptions: {
      output: {
        // 按依赖拆包：three.js 最大且变动最少，单独成块利于缓存
        manualChunks: {
          'react-vendor': ['react', 'react-dom'],
          three: ['three', '@pixiv/three-vrm'],
          ui: ['framer-motion', 'lucide-react', '@nextui-org/react'],
        },
      },
    },
    chunkSizeWarningLimit: 800,
  },
})
