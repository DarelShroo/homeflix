import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import legacy from '@vitejs/plugin-legacy'

// https://vite.dev/config/
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  return {
    plugins: [
      react(),
      legacy({
        targets: ['chrome >= 56', 'safari >= 11', 'defaults', 'not IE 11'],
      })
    ],
    base: '/homeflix/',
    build: {
      target: 'chrome56',
      cssTarget: 'chrome56',
      minify: 'terser', // Terser often handles old engines better than esbuild
    },
    server: {
      host: true,
      allowedHosts: ['your-domain.example.com'],
      proxy: {
        '/api': {
          target: env.VITE_API_URL || 'http://localhost:3001',
          changeOrigin: true,
          secure: false,
        }
      }
    }
  }
})
