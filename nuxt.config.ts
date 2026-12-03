// https://nuxt.com/docs/api/configuration/nuxt-config
export default defineNuxtConfig({
  compatibilityDate: '2026-01-01',
  devtools: { enabled: false },

  css: [
    '@fontsource-variable/oswald/wght.css',
    '@fontsource-variable/mona-sans/wdth.css',
    '@fontsource-variable/geist-mono/wght.css',
    'lenis/dist/lenis.css',
    '~/assets/css/main.css',
  ],

  app: {
    head: {
      htmlAttrs: { lang: 'fr' },
      meta: [
        { name: 'viewport', content: 'width=device-width, initial-scale=1, viewport-fit=cover' },
      ],
      link: [{ rel: 'icon', type: 'image/svg+xml', href: '/favicon.svg' }],
      // Lets CSS hide "reveal" elements only when JS is available (no flash without JS).
      script: [{ innerHTML: "document.documentElement.classList.add('js')", tagPosition: 'head' }],
    },
    // page changes are animated by the curtain (plugins/curtain.client.ts)
    pageTransition: false,
  },

  // Everything here can be overridden with NUXT_* environment variables (see .env.example).
  runtimeConfig: {
    adminPassword: '',
    sessionSecret: '',
    dataDir: '',
    deeplApiKey: '',
    deeplApiUrl: '',
    libretranslateUrl: '',
    libretranslateApiKey: '',
    mymemoryEmail: '',
    // secret of the Claude connector (/mcp); can also be created from the back-office
    mcpToken: '',
    // false = block the crawlers that train AI models (search / assistant bots stay allowed)
    aiTraining: 'true',
    // commit of this build (filled by GitHub Actions), sent as the X-Release header
    release: (process.env.GITHUB_SHA || 'local').slice(0, 7),
    // ffmpeg binary used to compress uploaded videos (default: "ffmpeg" on the PATH)
    ffmpegPath: '',
    // false = never compress videos (they are served as uploaded)
    videoOptimize: 'true',
    public: {
      siteUrl: '',
    },
  },

  // The back-office is a client-side app (drag & drop, uploads…)
  routeRules: {
    // basic security headers on every response (HTTPS-only header ignored on http://localhost)
    '/**': {
      headers: {
        'Strict-Transport-Security': 'max-age=31536000',
        'X-Content-Type-Options': 'nosniff',
        'X-Frame-Options': 'SAMEORIGIN',
        'Referrer-Policy': 'strict-origin-when-cross-origin',
        'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
      },
    },
    '/admin/**': { ssr: false },
    '/admin': { ssr: false },
  },

  nitro: {
    // sharp is a native module: keep it external so the build stays portable.
    externals: { external: ['sharp'] },
    // .js / .css / .svg are also stored compressed (brotli, gzip) and served that way
    compressPublicAssets: true,
  },

  vite: {
    optimizeDeps: { include: ['sortablejs', 'lenis', 'lucide-vue-next'] },
  },

  typescript: { strict: false },
})
