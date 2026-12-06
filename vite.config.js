import { defineConfig } from 'vite';

// In development Vite serves the client and forwards the room socket to the
// Node server (`npm run dev` starts both).
export default defineConfig({
  define: {
    // On Vercel the room hub runs as the function in api/ws.js.
    __COSPACE_SOCKET_PATH__: JSON.stringify(process.env.VERCEL ? '/api/ws' : '/ws'),
  },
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
