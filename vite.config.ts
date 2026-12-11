import { defineConfig } from 'vite';

// VITE_BASE lets CI build for a sub-path (GitHub Pages: /BattleBots-release/). Local dev and the Capacitor build use a relative base.
export default defineConfig({
  base: process.env.VITE_BASE ?? './',
  server: { host: true, port: 5173 },
  build: {
    target: 'es2020',
    sourcemap: false,
    chunkSizeWarningLimit: 900,
    rollupOptions: {
      output: {
        // three.js in its own long-cacheable chunk; the fight code (sim, anim library, HUD, arena, victory / stretcher) is lazy-loaded by combat/matchApi.ts
        manualChunks: (id: string) => (id.includes('node_modules/three/') ? 'three' : undefined),
      },
    },
  },
});
