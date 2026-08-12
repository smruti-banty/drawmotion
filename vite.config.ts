import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'

export default defineConfig({
  plugins: [react()],
  // Root-relative: Vercel serves from the domain root, and './' breaks assets on nested routes.
  base: '/',
  define: { 'process.env.IS_PREACT': JSON.stringify('false') },
  test: { globals: true },
})
