import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { VitePWA } from 'vite-plugin-pwa';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  base: './',
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      registerType: 'autoUpdate',
      injectRegister: false,
      includeAssets: [
        'favicon.png',
        'icons/logo-128.png',
        'icons/icon-192.png',
        'icons/icon-512.png',
        'icons/apple-touch-icon.png',
        'og-card.png',
        'robots.txt',
        'sitemap.xml'
      ],
      manifest: {
        id: './',
        name: 'Domino Tournament Manager',
        short_name: 'Domino TM',
        description:
          'Free domino tournament manager for rotating pairs, balanced tables, round timer, live brackets, and printable PDF reports.',
        start_url: './app/',
        scope: './',
        display: 'standalone',
        orientation: 'any',
        theme_color: '#065f46',
        background_color: '#fafaf9',
        lang: 'en',
        categories: ['games', 'sports', 'utilities'],
        icons: [
          {
            src: 'icons/icon-192.png',
            sizes: '192x192',
            type: 'image/png',
            purpose: 'any'
          },
          {
            src: 'icons/icon-512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'any maskable'
          }
        ]
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,ico,webmanifest}'],
        globIgnores: ['screenshots/**'],
        maximumFileSizeToCacheInBytes: 3 * 1024 * 1024,
        navigateFallback: 'app/index.html',
        navigateFallbackAllowlist: [/\/app(\/|$)/],
        ignoreURLParametersMatching: [/^lang$/, /^demo$/],
        cleanupOutdatedCaches: true,
        clientsClaim: true,
        skipWaiting: true
      }
    })
  ],
  build: {
    rollupOptions: {
      input: {
        landingEn: path.resolve(__dirname, 'index.html'),
        landingEs: path.resolve(__dirname, 'es/index.html'),
        guideEn: path.resolve(__dirname, 'guide/index.html'),
        guideEs: path.resolve(__dirname, 'es/guia/index.html'),
        app: path.resolve(__dirname, 'app/index.html')
      }
    }
  },
  clearScreen: false,
  server: {
    port: 1420,
    strictPort: true,
    host: '127.0.0.1'
  }
});
