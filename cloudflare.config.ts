import { bindings, defineConfig } from '@cloudflare/config/public'

export default defineConfig({
  worker: {
    name: 'outer-wilds',
    compatibilityDate: '2026-12-01',
    entrypoint: './worker/index.ts',
    workersDev: true,
    domains: ['outer-wilds.choicelab.me'],
    observability: {
      enabled: true,
      traces: {
        enabled: true,
      },
    },
    assets: {
      htmlHandling: 'auto-trailing-slash',
      notFoundHandling: 'single-page-application',
      runWorkerFirst: ['/api/*', '/admin', '/admin/*'],
    },
    env: {
      ASSETS: bindings.assets(),
      DB: bindings.d1({
        id: 'aec509c8-21d8-42a5-824c-2a24c25a6b38',
        name: 'outer-wilds-visits',
      }),
    },
  },
})
