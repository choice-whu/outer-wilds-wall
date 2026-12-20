import { defineConfig } from 'vite'
import { cloudflare } from '@cloudflare/vite-plugin'
import { execFileSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { readdir, rm } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

export default defineConfig(() => {
  let clientOutDir = fileURLToPath(new URL('./dist', import.meta.url))

  return {
    base: './',
    build: {
      emptyOutDir: true,
      rollupOptions: {
        output: {
          manualChunks(id) {
            if (id.endsWith('/three/build/three.core.js')) return 'three-core'
          },
        },
      },
    },
    plugins: [
      cloudflare(),
      {
        name: 'remove-development-assets',
        apply: 'build',
        configResolved(config) {
          if (!this.environment || this.environment.name === 'client') {
            clientOutDir = path.resolve(config.root, config.build.outDir)
          }
        },
        async writeBundle(options, bundle) {
          if (this.environment && this.environment.name !== 'client') return
          const dir = options.dir || clientOutDir
          clientOutDir = dir
          const assets = path.join(dir, 'assets')
          if (!existsSync(assets)) return
          for (const name of await readdir(assets)) {
            if (/^(index|three-core)-[\w-]+\.(js|css)$/.test(name) && !bundle['assets/' + name]) {
              await rm(path.join(assets, name), { force: true })
            }
          }
        },
        async closeBundle() {
          if (this.environment && this.environment.name !== 'client') return
          const dir = this.environment?.config.build.outDir
            ? path.resolve(this.environment.config.root, this.environment.config.build.outDir)
            : clientOutDir
          const excluded = [
            'assets/raw',
            'assets/ref',
            'audio/preview.html',
            'assets/textures/preview.html',
            'audio/bgm/README.txt',
            'assets/models/README.txt',
            'audio/sfx/ruin_ambience.mp3',
            'audio/sfx/translator_scan_loop.mp3',
          ]
          for (const name of excluded) {
            await rm(path.join(dir, name), {
              recursive: true,
              force: true,
            })
          }
          const optimizer = fileURLToPath(new URL('./scripts/optimize-deploy-assets.py', import.meta.url))
          if (existsSync(optimizer)) {
            execFileSync('python', [optimizer, dir], { stdio: 'inherit' })
          }
        },
      },
    ],
  }
})
