import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    globals: true,
    root: './',
    include: ['test/**/*.spec.ts', 'src/**/*.spec.ts'],
    // The tests assert on the invented fixture; one spec opts into the real drafts.
    env: { CONTENT_SET: 'demo' },
  },
});
