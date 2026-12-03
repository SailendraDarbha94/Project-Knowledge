import { defineConfig } from 'drizzle-kit';

export default defineConfig({
  dialect: 'postgresql',
  schema: './src/db/schema.ts',
  out: './drizzle',
  dbCredentials: {
    // Only `drizzle-kit migrate` connects; `generate` works from the schema alone.
    url: process.env.DATABASE_URL ?? '',
  },
});
