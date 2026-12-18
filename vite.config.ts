import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['favicon.svg', 'favicon.ico', 'apple-touch-icon.png', 'mask-icon.svg'],
      manifest: {
        name: 'Mivadounuu',
        short_name: 'Mivadounuu',
        description: "Trouve et partage les événements où l'on mange gratuitement partout au Togo",
        lang: 'fr',
        start_url: '/',
        scope: '/',
        theme_color: '#fdf5ee',
        background_color: '#fdf5ee',
        display: 'standalone',
        orientation: 'portrait',
        icons: [
          { src: 'pwa-192x192.png', sizes: '192x192', type: 'image/png' },
          { src: 'pwa-512x512.png', sizes: '512x512', type: 'image/png' },
          // Full-bleed version: Android crops icons to a circle or squircle.
          { src: 'pwa-maskable-512x512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        // API calls and uploaded photos are never served from the app shell.
        navigateFallbackDenylist: [/^\/api\//, /^\/uploads\//],
      },
    })
  ],
  server: {
    proxy: {
      '/api': {
        target: 'http://localhost:3000',
        changeOrigin: true
      }
    }
  }
});
