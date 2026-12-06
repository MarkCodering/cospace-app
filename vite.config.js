import { defineConfig } from 'vite';

// In development Vite serves the client and forwards the room socket to the
// Node server (`npm run dev` starts both).
export default defineConfig({
  server: {
    port: 5173,
    proxy: {
      '/ws': { target: 'ws://localhost:3000', ws: true },
    },
  },
  build: {
    target: 'es2022',
    chunkSizeWarningLimit: 2500,
  },
});
