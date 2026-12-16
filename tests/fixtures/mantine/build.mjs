import { readFile, writeFile } from 'node:fs/promises';
import { build } from 'vite';
import tailwindcss from '@tailwindcss/vite';

// Build separately so the fixture never ships in Luna or its offline cache.
const outDir = '.devhome/mantine-fixture';
await build({
  configFile: false,
  plugins: [tailwindcss()],
  esbuild: { jsx: 'automatic' },
  build: { outDir, emptyOutDir: true, rollupOptions: {
    onwarn(warning, warn) {
      if (warning.code !== 'MODULE_LEVEL_DIRECTIVE' || !warning.message.includes('use client')) warn(warning);
    },
    input: 'tests/fixtures/mantine/controls.tsx',
    output: { entryFileNames: 'controls.js', assetFileNames: '[name][extname]' },
  } },
});
const template = await readFile('src/web/index.html', 'utf8');
await writeFile(outDir + '/index.html', template.replace('./main.ts', './controls.js')
  .replace('./styles.css?direct', './controls.css').replace(/.*rel="(icon|manifest)".*\n/g, ''));
