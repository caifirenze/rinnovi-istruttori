import { defineConfig } from 'vite';
import preact from '@preact/preset-vite';
import { viteSingleFile } from 'vite-plugin-singlefile';

// `npm run build` -> cartella dist/ per GitHub Pages
// `npm run build:single` -> un unico file HTML autosufficiente (dist-single/index.html)
export default defineConfig(({ mode }) => ({
  base: './',
  plugins: mode === 'single' ? [preact(), viteSingleFile()] : [preact()],
  build: { outDir: mode === 'single' ? 'dist-single' : 'dist' },
}));
