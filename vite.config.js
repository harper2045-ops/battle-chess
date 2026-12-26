import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { swapThreeClock } from './scripts/build/swapThreeClock.js'

// https://vite.dev/config/
export default defineConfig({
  // Relative paths, so the built game works in any folder of a site (GitHub Pages serves it from /battle-chess/).
  base: './',
  plugins: [react(), swapThreeClock()],
  // The dev server prepares libraries separately, so it needs the swap too.
  optimizeDeps: { rolldownOptions: { plugins: [swapThreeClock()] } },
})
