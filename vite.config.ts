import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

const FIREBASE_AUTH_TARGET = 'https://jovial-archive-442604-g0.firebaseapp.com';

const FIREBASE_AUTH_PROXY = {
  '/__/auth': {
    target: FIREBASE_AUTH_TARGET,
    changeOrigin: true,
    secure: true
  },
  '/__/firebase': {
    target: FIREBASE_AUTH_TARGET,
    changeOrigin: true,
    secure: true
  }
};

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    {
      name: 'zip-mime-fix',
      configureServer(server) {
        server.middlewares.use((req, res, next) => {
          if (req.url && (req.url.endsWith('.zip') || req.url.endsWith('.php'))) {
            res.setHeader('Cache-Control', 'no-cache');
            res.setHeader('Content-Type', req.url.endsWith('.zip') ? 'application/zip' : 'text/plain');
          }
          next();
        });
      }
    }
  ],
  assetsInclude: ['**/*.zip', '**/*.php', '**/*.webp', '**/*.avif'],
  server: {
    port: 3000,
    host: true,
    hmr: false,
    proxy: FIREBASE_AUTH_PROXY
  },
  preview: {
    port: 3000,
    host: true,
    proxy: FIREBASE_AUTH_PROXY
  }
});
