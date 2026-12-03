import type { NextConfig } from 'next';

/** Where this server reaches the API. Read at build time for the rewrite below. */
const API_URL = process.env.API_URL ?? 'http://127.0.0.1:4000';

const nextConfig: NextConfig = {
  // Pages are prerendered into a static shell that a CDN can serve from the
  // edge; data with a cache lifetime (`"use cache"`) is baked into that shell.
  cacheComponents: true,
  partialPrefetching: true,
  // The browser calls the API as `/api/v1/...` on this site's own origin, so
  // there are no cross-origin preflight round trips. A CDN or load balancer
  // can later route `/api/*` straight to the API without the pages changing.
  async rewrites() {
    return [{ source: '/api/:path*', destination: `${API_URL}/:path*` }];
  },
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
