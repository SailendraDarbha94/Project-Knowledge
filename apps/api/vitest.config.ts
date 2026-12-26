import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    globals: true,
    root: './',
    include: ['test/**/*.spec.ts', 'src/**/*.spec.ts'],
    // The tests assert on the invented fixture; one spec opts into the real drafts.
    // They also ask for more in a second than a person would; one spec turns the limits on.
    // And no test may write a recap with a key for the Claude API that happens to be on the machine.
    env: { CONTENT_SET: 'demo', RATE_LIMITS: 'off', RECAPS: 'off' },
  },
});
