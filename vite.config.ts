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
  base: './',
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
  assetsInclude: ['**/*.zip', '**/*.php', '**/*.webp', '**/*.avif', '**/*.mp3'],
  optimizeDeps: {
    include: [
      'firebase/app',
      'firebase/auth',
      'firebase/firestore',
      'firebase/database'
    ]
  },
  build: {
    outDir: 'dist',
    reportCompressedSize: false,
    assetsInlineLimit: 16384,
    chunkSizeWarningLimit: 1200,
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (!id.includes('node_modules')) return;
          if (id.includes('firebase')) return 'vendor-firebase';
          if (id.includes('pdfjs-dist')) return 'vendor-pdfjs';
          if (id.includes('hls.js')) return 'vendor-hls';
          if (id.includes('mpegts.js')) return 'vendor-mpegts';
          if (id.includes('@google/genai')) return 'vendor-genai';
          if (id.includes('framer-motion')) return 'vendor-motion';
          if (id.includes('lucide-react')) return 'vendor-icons';
          if (id.includes('react-dom') || id.includes('/react/')) return 'vendor-react';
        }
      }
    }
  },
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
