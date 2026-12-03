import { z } from 'zod';

const envSchema = z.object({
  NODE_ENV: z.string().default('development'),
  PORT: z.coerce.number().int().positive().default(4000),
  HOST: z.string().default('0.0.0.0'),
  /**
   * Postgres connection string. Left unset in development, the API runs on an
   * embedded in-memory Postgres (PGlite) seeded with demo data.
   */
  DATABASE_URL: z
    .string()
    .optional()
    .transform((value) => value || undefined),
  DB_POOL_MAX: z.coerce.number().int().positive().default(10),
  /** Comma-separated browser origins allowed to call the API. */
  WEB_ORIGINS: z
    .string()
    .default('http://localhost:3000')
    .transform((value) =>
      value
        .split(',')
        .map((origin) => origin.trim())
        .filter(Boolean),
    ),
});

export type Env = z.infer<typeof envSchema>;

export function loadEnv(source: NodeJS.ProcessEnv = process.env): Env {
  return envSchema.parse(source);
}
