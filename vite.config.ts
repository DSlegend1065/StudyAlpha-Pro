import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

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
  assetsInclude: ['**/*.zip', '**/*.php'],
  server: {
    port: 3000,
    host: true,
    hmr: false,
  },
});
