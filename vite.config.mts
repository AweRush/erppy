import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';

// The content security policy is only injected into production builds; the dev
// server needs inline scripts for React refresh.
function productionCsp(): Plugin {
  return {
    name: 'production-csp',
    apply: 'build',
    transformIndexHtml: () => [
      {
        tag: 'meta',
        attrs: {
          'http-equiv': 'Content-Security-Policy',
          content: "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:",
        },
        injectTo: 'head-prepend',
      },
    ],
  };
}

export default defineConfig({
  root: 'src/renderer',
  base: './',
  plugins: [react(), productionCsp()],
  build: { outDir: '../../build/renderer', emptyOutDir: true },
});
