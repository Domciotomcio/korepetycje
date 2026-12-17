// Interfejs aplikacji Korepetycje: Nuxt + Nuxt UI w trybie SPA.
// `npm run build` generuje statyczne pliki i kopiuje je do ../public,
// skąd serwuje je server.js (API zostaje bez zmian).
export default defineNuxtConfig({
  modules: ['@nuxt/ui'],
  ssr: false,
  devtools: { enabled: false },
  compatibilityDate: '2025-07-15',
  css: ['~/assets/css/main.css'],

  // adresy w stylu /#/kalendarz – server.js nie potrzebuje przekierowań
  router: { options: { hashMode: true } },

  app: {
    head: {
      htmlAttrs: { lang: 'pl' },
      title: 'Korepetycje',
      // tablica (whiteboard) to samodzielny skrypt: frontend/public/tablica.js
      script: [{ src: '/tablica.js', tagPosition: 'bodyClose' }],
    },
  },

  // ikony dołączone do paczki (aplikacja ma działać bez internetu)
  icon: {
    clientBundle: { scan: true },
  },

  // w trybie `npm run dev` zapytania idą do prawdziwego serwera na :3000
  nitro: {
    devProxy: {
      '/api': { target: 'http://localhost:3000/api' },
      '/pliki': { target: 'http://localhost:3000/pliki' },
    },
  },
})
