import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { swapThreeClock } from './scripts/build/swapThreeClock.js'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), swapThreeClock()],
  // The dev server prepares libraries separately, so it needs the swap too.
  optimizeDeps: { rolldownOptions: { plugins: [swapThreeClock()] } },
})
