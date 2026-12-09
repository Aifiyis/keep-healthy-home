import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';
import { plannerRelay } from './server/planner-relay.ts';
import { syncRelay } from './server/sync-relay.ts';

export default defineConfig({
  // Relative asset paths let the build be served from any sub-path (e.g. GitHub Pages).
  base: './',
  build: { chunkSizeWarningLimit: 700 },
  plugins: [react(), plannerRelay(), syncRelay()],
  test: {
    environment: 'node',
    include: ['tests/**/*.test.ts'],
  },
});
