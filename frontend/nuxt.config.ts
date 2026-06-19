// Nuxt config — dev server on 3001 (3000 is Juice Shop), Tailwind, fonts, and a
// dev proxy so the browser hits /scan same-origin and reaches FastAPI (no CORS).
export default defineNuxtConfig({
  compatibilityDate: '2025-01-01',
  devtools: { enabled: false },
  modules: ['@nuxtjs/tailwindcss'],
  css: ['~/assets/css/main.css'],
  devServer: { port: 3001 },
  app: {
    head: {
      title: 'Pensure — Vulnerability Scanner',
      meta: [{ name: 'viewport', content: 'width=device-width, initial-scale=1' }],
      link: [
        { rel: 'preconnect', href: 'https://fonts.googleapis.com' },
        { rel: 'preconnect', href: 'https://fonts.gstatic.com', crossorigin: '' },
        {
          rel: 'stylesheet',
          href: 'https://fonts.googleapis.com/css2?family=Geist:wght@400;500;600;700&family=JetBrains+Mono:wght@400;500;600&display=swap',
        },
      ],
    },
  },
  nitro: {
    // The single seam to the backend: /scan -> FastAPI on :8000.
    devProxy: {
      '/scan': { target: 'http://localhost:8000/scan', changeOrigin: true },
    },
  },
})
