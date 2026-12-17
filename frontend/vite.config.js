import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    port: 5173,
    // En développement, l'API est servie sur la même origine via ce proxy
    // (cookies SameSite=Strict, pas de CORS).
    proxy: {
      '/api': { target: process.env.VITE_API_PROXY || 'http://localhost:3000', changeOrigin: false },
    },
  },
  build: {
    sourcemap: false,
  },
});
