import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  devtools: {
    // Remove this `apply` property to enable devtools for build as well
    apply: 'serve',
  },
  server: {
    host: true,
    port: 5173,
    allowedHosts: ['.app.github.dev'],
    forwardConsole: true,
  },
})