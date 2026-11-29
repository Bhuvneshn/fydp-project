import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  worker: { format: 'es' }, // MapLibre's worker is an ES module
  // Built into the project's public/ folder, which Vercel serves from its CDN and Express serves elsewhere.
  build: { outDir: '../public', emptyOutDir: true },
  server: {
    port: 5173,
    // Forward API calls to the Express server during development.
    proxy: { '/api': 'http://localhost:3000' },
  },
});
