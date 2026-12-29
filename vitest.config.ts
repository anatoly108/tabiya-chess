import { defineConfig } from 'vitest/config';

// Several files run Stockfish at the same time, so a quick test can have to wait for its turn. The limits are generous,
// also those in the files: they are for a test that hangs, not for a computer that is slow or busy.
export default defineConfig({ test: { include: ['tests/**/*.test.ts'], testTimeout: 60_000 } });
