import { defineConfig } from 'vite';

// VITE_BASE lets CI build for a sub-path (GitHub Pages: /BattleBots-release/). Local dev and the Capacitor build use a relative base.
export default defineConfig({
  base: process.env.VITE_BASE ?? './',
  server: { host: true, port: 5173 },
  build: {
    target: 'es2020',
    sourcemap: false,
    chunkSizeWarningLimit: 1600,
  },
});
