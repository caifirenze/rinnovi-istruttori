import { defineConfig, type Plugin } from 'vite';
import preact from '@preact/preset-vite';
import { viteSingleFile } from 'vite-plugin-singlefile';

/**
 * Content-Security-Policy aggiunta solo alla build (il dev server ha bisogno di WebSocket e script inline).
 * `connect-src 'none'`: il browser blocca qualsiasi fetch/XHR/WebSocket/beacon, quindi nessun dato
 * dei file caricati può uscire dalla pagina, anche se un domani una dipendenza ci provasse.
 * `worker-src blob:` serve a read-excel-file, che scompatta l'xlsx in un worker creato localmente.
 */
function csp(single: boolean): Plugin {
  const inline = single ? " 'unsafe-inline'" : '';
  const policy = [
    "default-src 'none'",
    `script-src 'self'${inline}`,
    `style-src 'self'${inline}`,
    'img-src data:',
    'worker-src blob:',
    "connect-src 'none'",
    "form-action 'none'",
    "base-uri 'none'",
  ].join('; ');
  return {
    name: 'csp',
    apply: 'build',
    transformIndexHtml: () => [
      { tag: 'meta', attrs: { 'http-equiv': 'Content-Security-Policy', content: policy }, injectTo: 'head-prepend' },
    ],
  };
}

// `npm run build` -> cartella dist/ per GitHub Pages
// `npm run build:single` -> un unico file HTML autosufficiente (dist-single/index.html)
export default defineConfig(({ mode }) => {
  const single = mode === 'single';
  return {
    base: './',
    plugins: single ? [preact(), viteSingleFile(), csp(true)] : [preact(), csp(false)],
    build: {
      outDir: single ? 'dist-single' : 'dist',
      // il polyfill di modulepreload usa fetch(): non serve e verrebbe bloccato da connect-src 'none'
      modulePreload: { polyfill: false },
    },
  };
});
