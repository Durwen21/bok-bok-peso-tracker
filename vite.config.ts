import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'

import pkg from './package.json' with { type: 'json' }

export default defineConfig({
  define: {
    __APP_VERSION__: JSON.stringify(pkg.version),
    __BUILD_TIME__: JSON.stringify(new Date().toISOString()),
  },
  resolve: {
    // Match only the "@/" prefix so scoped packages (@vitest/*, @radix-ui/*) are never rewritten.
    // Root-relative on purpose: an absolute Windows path (C: vs c:) makes Vite load modules twice.
    alias: [{ find: /^@\//, replacement: '/src/' }],
  },
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      registerType: 'prompt',
      includeAssets: ['favicon.svg', 'apple-touch-icon.png', 'images/*.png'],
      manifest: {
        name: 'Bok-Bok Peso Tracker',
        short_name: 'Bok-Bok',
        description: 'Personal expense tracker and budget allocation.',
        lang: 'en-PH',
        start_url: '/',
        scope: '/',
        display: 'standalone',
        orientation: 'portrait',
        background_color: '#F1F6E8',
        theme_color: '#4E7A1D',
        icons: [
          { src: 'pwa-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'pwa-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'pwa-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        // App shell only. Data always comes from Supabase; offline logging is v0.4.
        // Latin fonts only; other scripts are never used in an en-PH ledger.
        globPatterns: ['**/*.{js,css,html,svg,png}', '**/*latin*.woff2'],
        navigateFallback: '/index.html',
      },
    }),
  ],
})
