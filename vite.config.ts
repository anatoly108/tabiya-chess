import { readFileSync } from 'node:fs';
import react from '@vitejs/plugin-react';
import { AtRule, type Plugin as Styling, type Rule } from 'postcss';
import { defaultClientConditions, defineConfig, type Plugin } from 'vite';
import app from './package.json' with { type: 'json' };
import { engineFile } from './server/files.ts';

/** What `:hover` shows is only for a mouse. After a finger it would stay on what was touched last. */
const pointing: Styling = {
  postcssPlugin: 'pointing',
  Once(root) {
    const rules: Rule[] = [];
    root.walkRules(/:hover/, (rule) => void rules.push(rule));
    for (const rule of rules) {
      const other = rule.selectors.filter((one) => !one.includes(':hover'));
      const media = new AtRule({ name: 'media', params: '(hover: hover)', source: rule.source });
      media.append(rule.clone({ selectors: rule.selectors.filter((one) => one.includes(':hover')) }));
      rule.after(media);
      if (other.length) rule.selectors = other;
      else rule.remove();
    }
  },
};

/** Where the demo is on the web, such as https://<user>.github.io/<repository>/ */
const SITE = app.homepage;
const PAGES = ['practice', 'learn', 'board', 'games', 'settings', 'you', 'rivals'];
const ENGINES = ['stockfish-19-lite-single.js', 'stockfish-19-lite-single.wasm', 'onnx/ort-wasm-simd-threaded.mjs', 'onnx/ort-wasm-simd-threaded.wasm'];
const LICENCES = 'licences.txt';

const HEAD = `<title>Tabiya, a chess trainer: try it here</title>
    <meta name="description" content="${app.description} Every mistake becomes an exercise, openings play themselves, and moves light up on the board." />
    <meta property="og:type" content="website" />
    <meta property="og:title" content="Tabiya, a chess trainer" />
    <meta property="og:description" content="${app.description}" />
    <meta property="og:url" content="${SITE}" />
    <meta property="og:image" content="${SITE}preview.png" />
    <meta name="twitter:card" content="summary_large_image" />`;

/** Vite lists the licences of what it puts together itself. This is what lies next to it. */
const moreLicences = () => {
  const of = (name: string) => `${name} - ${(JSON.parse(readFileSync(`node_modules/${name}/package.json`, 'utf8')) as { version: string }).version}`;
  return `
## ${of('stockfish')} (GPL-3.0)

${readFileSync('node_modules/stockfish/Copying.txt', 'utf8').trim()}

## ${of('onnxruntime-web')} (MIT)

Copyright (c) Microsoft Corporation
https://github.com/microsoft/onnxruntime/blob/main/LICENSE

${readFileSync('public/pieces/README.md', 'utf8').replace('# ', '## ')}`;
};

/**
 * The demo is a website without a server behind it. What the server of the app hands out lies next to its pages,
 * and an address that is no file gets the app as well.
 */
const demo: Plugin = {
  name: 'demo',
  enforce: 'post',
  transformIndexHtml: (html) =>
    html
      // It is not the app for somebody's Home Screen.
      .replace(/ *<link rel="manifest".*\n/, '')
      .replace('<title>Tabiya</title>', HEAD),
  generateBundle: {
    order: 'post',
    handler(_, bundle) {
      const asset = (name: string) => {
        const found = bundle[name];
        if (found?.type !== 'asset') throw new Error(`The demo has no ${name}.`);
        return found;
      };
      for (const name of ENGINES) this.emitFile({ type: 'asset', fileName: `engine/${name}`, source: readFileSync(engineFile(name)!) });
      for (const name of ['404', ...PAGES]) this.emitFile({ type: 'asset', fileName: `${name}.html`, source: asset('index.html').source });
      this.emitFile({ type: 'asset', fileName: 'preview.png', source: readFileSync('docs/preview.png') });
      asset(LICENCES).source += moreLicences();
    },
  },
};

export default defineConfig(({ mode }) => ({
  plugins: [react(), ...(mode === 'demo' ? [demo] : [])],
  // The network runtime stays out of the bundle: the local server hands it out next to Stockfish.
  resolve: { conditions: ['onnxruntime-web-use-extern-wasm', ...defaultClientConditions] },
  css: { postcss: { plugins: [pointing] } },
  worker: { format: 'es' },
  build: { target: 'es2024', chunkSizeWarningLimit: 1500, ...(mode === 'demo' ? { outDir: 'dist-demo', license: { fileName: LICENCES } } : {}) },
  ...(mode === 'demo' ? { base: new URL(SITE).pathname } : {}),
}));
