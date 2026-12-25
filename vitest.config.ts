import { defineConfig } from 'vitest/config';

// Several files run Stockfish at the same time, so a quick test can have to wait for its turn.
export default defineConfig({ test: { include: ['tests/**/*.test.ts'], testTimeout: 20_000 } });
