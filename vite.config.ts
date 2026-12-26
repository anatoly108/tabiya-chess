import react from '@vitejs/plugin-react';
import { AtRule, type Plugin, type Rule } from 'postcss';
import { defaultClientConditions, defineConfig } from 'vite';

/** What `:hover` shows is only for a mouse. After a finger it would stay on what was touched last. */
const pointing: Plugin = {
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

export default defineConfig({
  plugins: [react()],
  // The network runtime stays out of the bundle: the local server hands it out next to Stockfish.
  resolve: { conditions: ['onnxruntime-web-use-extern-wasm', ...defaultClientConditions] },
  css: { postcss: { plugins: [pointing] } },
  worker: { format: 'es' },
  build: { target: 'es2024', chunkSizeWarningLimit: 1500 },
});
