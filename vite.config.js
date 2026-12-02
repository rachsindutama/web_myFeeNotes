import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'

// https://vite.dev/config/
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '')
  const appUrl = (env.VITE_APP_URL || 'https://myfeenotes.web.app').replace(/\/+$/, '')

  return {
    plugins: [
      {
        name: 'html-og-url-transform',
        transformIndexHtml(html) {
          return html.replaceAll('%APP_URL%', appUrl)
        }
      },
      react(),
      VitePWA({
        registerType: 'autoUpdate',
        includeAssets: ['favicon.svg', 'logo.png', 'og-image.jpg'],
        manifest: {
          name: 'myFeeNotes',
          short_name: 'myFeeNotes',
          description: 'Aplikasi pencatatan fee dan transaksi',
          theme_color: '#4f46e5',
          background_color: '#ffffff',
          display: 'standalone',
          icons: [
            {
              src: 'logo.png',
              sizes: '192x192',
              type: 'image/png'
            },
            {
              src: 'logo.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'any'
            }
          ]
        }
      })
    ],
  }
})
