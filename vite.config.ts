/// <reference types="vitest/config" />
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'

// https://vite.dev/config/
export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      injectRegister: 'auto',
      includeAssets: ['favicon.svg'],
      manifest: {
        name: 'Seat Planner — wedding seating, to scale',
        short_name: 'Seat Planner',
        description: 'Plan wedding seating to scale, seat guests, and keep the order of service — private, no sign-up, works offline.',
        theme_color: '#a2456b',
        background_color: '#f6f2ec',
        display: 'standalone',
        start_url: '.',
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icon-512-maskable.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
          { src: 'favicon.svg', sizes: 'any', type: 'image/svg+xml' },
        ],
        // Installed app opens .seatplan / .seatvenue files directly (Chromium browsers).
        file_handlers: [
          { action: '.', accept: { 'application/x-seatplan+zip': ['.seatplan', '.seatvenue'] } },
        ],
      },
      workbox: {
        // Cache the whole app (including the PDF and spreadsheet code) so it works fully offline.
        globPatterns: ['**/*.{js,mjs,css,html,svg,png,woff2}'],
        maximumFileSizeToCacheInBytes: 8 * 1024 * 1024,
        navigateFallback: 'index.html',
      },
    }),
  ],
  test: {
    include: ['src/**/*.test.ts'],
  },
})
