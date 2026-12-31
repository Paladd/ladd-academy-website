import { defineConfig } from 'vite'
import { resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
const root = dirname(fileURLToPath(import.meta.url))

// laddacademy.com is a set of plain HTML pages. Each page below is built into dist/.
const pages = ['index', 'broken-at-work', 'focus', 'privacy', 'terms', 'disclaimer', '404']

export default defineConfig({
  build: {
    rollupOptions: {
      input: Object.fromEntries(pages.map(p => [p, resolve(root, `${p}.html`)])),
    },
  },
})
