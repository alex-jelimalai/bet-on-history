import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

/* In development the API runs separately on 8080; in the Maven build the
   bundle is served by the same Spring Boot app, so paths stay relative. The
   SSR build is the prerender step (src/prerender), which needs no copy of
   public/. */
export default defineConfig(({ isSsrBuild }) => ({
  plugins: [react()],
  server: {
    port: 5173,
    proxy: { '/api': { target: 'http://localhost:8080', changeOrigin: false } }
  },
  build: { outDir: 'dist', emptyOutDir: true, sourcemap: false, copyPublicDir: !isSsrBuild }
}));
