import { defineConfig } from 'vitest/config';

// Only the parts that need no phone are tested here: where the reader is,
// what a touch lands on, and how dates and counts are written.
export default defineConfig({
  test: {
    root: './',
    include: ['test/**/*.spec.ts'],
  },
});
