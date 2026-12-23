import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, __dirname, '');
  const port = Number(env.VITE_PORT) || 5173;
  // Target for Vite proxy when running frontend as a standalone service on its own port.
  // Uses 127.0.0.1 instead of localhost to avoid Windows IPv6 ::1 resolution issues.
  const apiProxyTarget =
    env.VITE_API_PROXY_TARGET || env.VITE_API_URL || 'http://127.0.0.1:3000';

  const proxy = {
    '/api': {
      target: apiProxyTarget,
      changeOrigin: true,
    },
    '/uploads': {
      target: apiProxyTarget,
      changeOrigin: true,
    },
  };

  return {
    base: env.VITE_BASE_PATH || '/',
    plugins: [react(), tailwindcss()],
    resolve: {
      alias: {
        '@': path.resolve(__dirname, './src'),
      },
      dedupe: ['react', 'react-dom', 'react-router-dom'],
    },
    build: {
      rollupOptions: {
        output: {
          manualChunks(id) {
            if (id.includes('node_modules')) {
              if (id.includes('motion') || id.includes('framer-motion')) return 'vendor-motion';
              if (id.includes('@pbe/react-yandex-maps')) return 'vendor-ymaps';
              if (id.includes('lucide-react')) return 'vendor-icons';
              if (id.includes('react-router')) return 'vendor-router';
            }
          },
        },
      },
    },
    server: {
      host: '0.0.0.0',
      port,
      proxy,
    },
    preview: {
      host: '0.0.0.0',
      port,
      proxy,
    },
  };
});
