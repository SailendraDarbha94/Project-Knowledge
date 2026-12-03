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
  /**
   * What an empty database is filled with. `drafts`: the AI-drafted storylines
   * under `apps/api/content`. `demo`: the invented fixture the tests run against.
   */
  CONTENT_SET: z.enum(['drafts', 'demo']).default('drafts'),
  /**
   * Comma-separated browser origins allowed to call the API directly. Empty
   * allows any localhost port in development and nothing in production; the
   * website reaches the API through its own server, which needs no entry.
   */
  WEB_ORIGINS: z
    .string()
    .default('')
    .transform((value) =>
      value
        .split(',')
        .map((origin) => origin.trim())
        .filter(Boolean),
    ),
  /** The Firebase project whose sign-in tokens are accepted. Unset turns sign-in off. */
  FIREBASE_PROJECT_ID: z
    .string()
    .optional()
    .transform((value) => value || undefined),
  /**
   * Address of a local Firebase Auth emulator, such as `127.0.0.1:9099`. The
   * Firebase SDK reads this variable itself and then accepts unsigned tokens.
   */
  FIREBASE_AUTH_EMULATOR_HOST: z
    .string()
    .optional()
    .transform((value) => value || undefined),
});

export type Env = z.infer<typeof envSchema>;

export function loadEnv(source: NodeJS.ProcessEnv = process.env): Env {
  const env = envSchema.parse(source);
  if (env.NODE_ENV === 'production' && env.FIREBASE_AUTH_EMULATOR_HOST) {
    throw new Error(
      'FIREBASE_AUTH_EMULATOR_HOST must not be set in production: with it, anyone can forge a sign-in token.',
    );
  }
  return env;
}
