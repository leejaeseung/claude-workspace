import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

// Loaded from file:// inside Electron, so asset URLs must be relative.
export default defineConfig({
  base: './',
  plugins: [react()],
  build: { outDir: 'dist', emptyOutDir: true, chunkSizeWarningLimit: 2000 },
});
