import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    globals: true,
    root: './',
    include: ['test/**/*.spec.ts', 'src/**/*.spec.ts'],
    // The tests assert on the invented fixture; one spec opts into the real drafts.
    // They also ask for more in a second than a person would; one spec turns the limits on.
    env: { CONTENT_SET: 'demo', RATE_LIMITS: 'off' },
  },
});
