// Comes first where somebody starts Tabiya: without its packages, nothing else can even be loaded.
import { existsSync } from 'node:fs';

if (!existsSync(new URL('../node_modules', import.meta.url))) {
  console.error('Tabiya needs its packages first. Run "npm install" in this folder.');
  process.exit(1);
}
