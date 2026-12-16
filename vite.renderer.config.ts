import { externalCssModules } from './src/renderer/external-css-modules';
import path from 'node:path';
import { defineConfig } from 'vite';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  plugins: [externalCssModules(), tailwindcss()],
  root: path.join(__dirname, 'src/renderer'),
  build: {
    outDir: path.join(__dirname, '.vite/renderer/main_window'),
    rollupOptions: {
      input: path.join(__dirname, 'src/renderer/index.html'),
    },
  },
});
