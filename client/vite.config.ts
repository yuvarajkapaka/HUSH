import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { VitePWA } from 'vite-plugin-pwa';

const API = 'http://localhost:3001';

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      registerType: 'autoUpdate',
      injectRegister: 'auto',
      includeAssets: ['icon.svg', 'apple-touch-icon.png'],
      manifest: {
        name: 'Hush',
        short_name: 'Hush',
        description: 'Ad-free music with friends, in sync.',
        theme_color: '#0B0B0F',
        background_color: '#0B0B0F',
        display: 'standalone',
        orientation: 'portrait',
        start_url: '/',
        scope: '/',
        icons: [
          { src: '/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: '/icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: '/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
          { src: '/icon.svg', sizes: 'any', type: 'image/svg+xml' },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,woff2}'],
        navigateFallback: '/index.html',
        // The API, live sockets and the invite gate must always hit the server.
        navigateFallbackDenylist: [/^\/api\//, /^\/socket\.io\//, /^\/invite/, /\.apk$/],
        runtimeCaching: [
          {
            // Artwork: immutable per URL, so cache-first keeps offline playlists looking right.
            urlPattern: ({ url }) => url.pathname === '/api/img',
            handler: 'CacheFirst',
            options: {
              cacheName: 'hush-art',
              expiration: { maxEntries: 600, maxAgeSeconds: 60 * 60 * 24 * 30 },
              cacheableResponse: { statuses: [200] },
            },
          },
          {
            // Audio is never cached by the service worker (Range requests); offline songs live in IndexedDB.
            urlPattern: ({ url }) => url.pathname.startsWith('/api/stream/'),
            handler: 'NetworkOnly',
          },
          {
            urlPattern: ({ url }) => url.origin === 'https://api.fontshare.com' || url.origin === 'https://cdn.fontshare.com',
            handler: 'StaleWhileRevalidate',
            options: { cacheName: 'hush-fonts', expiration: { maxEntries: 20 } },
          },
        ],
      },
      devOptions: { enabled: false },
    }),
  ],
  server: {
    port: 5190,
    strictPort: true,
    host: true,
    proxy: {
      '/api': { target: API, changeOrigin: true },
      '/socket.io': { target: API, ws: true, changeOrigin: true },
      '/invite': { target: API, changeOrigin: true },
    },
  },
  build: {
    target: 'es2022',
    sourcemap: false,
    // One ~166 kB (gzip) app chunk is fine for a personal app served over a tunnel; the Jam room is split out.
    chunkSizeWarningLimit: 600,
  },
});
