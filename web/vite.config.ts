import react from '@vitejs/plugin-react'
import type { Plugin } from 'vite'
import { defineConfig } from 'vitest/config'

/** Has the browser itself enforce the promise that nobody's data leaves their computer: no connections at all. */
const noConnections: Plugin = {
  name: 'no-connections',
  apply: 'build', // the development server needs one for reloading
  transformIndexHtml: () => [{
    tag: 'meta',
    attrs: {
      'http-equiv': 'Content-Security-Policy',
      content: "default-src 'none'; script-src 'self'; worker-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'none'; form-action 'none'; base-uri 'none'",
    },
    injectTo: 'head-prepend',
  }],
}

export default defineConfig({
  plugins: [react(), noConnections],
  // Relative addresses, so that the site works in any folder of any host.
  base: './',
  worker: { format: 'es' },
  test: { setupFiles: './src/test-setup.ts' },
})
