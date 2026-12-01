import { fileURLToPath, URL } from 'node:url';

import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

/**
 * The dev server runs on `:5173`. The aggregator runs on `:3000` and is
 * configured with `CORS_ALLOWED_ORIGINS=http://localhost:5173`.
 *
 * Two setups are supported and the app behaves the same in both:
 *
 * | Setup | Configuration |
 * |---|---|
 * | Direct, cross-origin | `VITE_API_BASE_URL=http://localhost:3000/api/v1` — the default |
 * | Dev proxy, same-origin | `VITE_API_BASE_URL=/api/v1` and the `server.proxy` entry below |
 */
export default defineConfig({
  plugins: [react()],

  resolve: {
    alias: {
      // The contracts package is a workspace package built to CommonJS. It is
      // aliased to its TypeScript source so the bundler reads it as the
      // module it is, rather than as a CommonJS file.
      '@demo/contracts': fileURLToPath(
        new URL('../../packages/contracts/src/index.ts', import.meta.url),
      ),
    },
  },

  server: {
    port: 5173,
    strictPort: true,
    proxy: {
      '/api': {
        target: 'http://localhost:3000',
        changeOrigin: true,
      },
      '/v1': {
        target: 'http://localhost:3003',
        changeOrigin: true,
      },
    },
  },

  // The preview server serves the built app. It runs on 4173 rather than
  // 5173 so it can run alongside the dev server, which means the aggregator
  // and the mock gateway have to allow both origins.
  preview: {
    port: 4173,
    strictPort: true,
  },

  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: ['./src/testing/setup.ts'],
    include: ['src/**/*.test.ts', 'src/**/*.test.tsx'],
  },
});
