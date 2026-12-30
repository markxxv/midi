import { defineConfig } from 'vite';
import { fileURLToPath } from 'node:url';

const path = relative => fileURLToPath(new URL(relative, import.meta.url));

export default defineConfig({
  root: path('./src'),
  publicDir: path('./public'),
  base: './',
  build: {
    outDir: path('./dist'),
    emptyOutDir: true,
    assetsDir: 'pages-assets',
  },
});
