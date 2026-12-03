import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  // Pages are prerendered into a static shell that a CDN can serve from the
  // edge; data with a cache lifetime (`"use cache"`) is baked into that shell.
  cacheComponents: true,
  partialPrefetching: true,
  turbopack: {
    rules: {
      '*.css': {
        loaders: ['@tailwindcss/turbopack'],
        as: '*.css',
      },
    },
  },
};

export default nextConfig;
