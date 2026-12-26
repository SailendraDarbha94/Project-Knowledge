import { z } from 'zod';

/** A comma-separated list. */
const listSchema = (fallback: string) =>
  z
    .string()
    .default(fallback)
    .transform((value) =>
      value
        .split(',')
        .map((entry) => entry.trim())
        .filter(Boolean),
    );

const envSchema = z.object({
  NODE_ENV: z.string().default('development'),
  PORT: z.coerce.number().int().positive().default(4000),
  HOST: z.string().default('0.0.0.0'),
  /**
   * Where content and accounts are kept. `memory`: in this process, filled
   * from the files in the repository and gone on restart. `firestore`: in the
   * Firebase project's Firestore.
   */
  DATABASE: z.enum(['memory', 'firestore']).default('memory'),
  /**
   * What the in-memory store holds, and what `db:seed` writes to Firestore.
   * `drafts`: the AI-drafted storylines under `apps/api/content`. `demo`: the
   * invented fixture the tests run against.
   */
  CONTENT_SET: z.enum(['drafts', 'demo']).default('drafts'),
  /**
   * Comma-separated browser origins allowed to call the API directly. Empty
   * allows any localhost port in development and nothing in production; the
   * website reaches the API through its own server, which needs no entry.
   */
  WEB_ORIGINS: listSchema(''),
  /**
   * Where the website is, such as `https://example.com`: put in front of a
   * tree's address in the messages that lead people to it.
   */
  SITE_URL: z
    .string()
    .optional()
    .transform((value) => value?.replace(/\/+$/, '') || undefined)
    .pipe(z.url({ protocol: /^https?$/ }).optional()),
  /**
   * The mail server that invitations go out through, as one address with the
   * name and password in it: `smtps://name:password@smtp.example.com:465`.
   * Unset, no email is sent, and a tree's owner is offered to write it themselves.
   */
  SMTP_URL: z
    .string()
    .optional()
    .transform((value) => value || undefined)
    .pipe(z.url({ protocol: /^smtps?$/ }).optional()),
  /** Who that email comes from, such as `Yggdrasil <hello@example.com>`. */
  MAIL_FROM: z
    .string()
    .optional()
    .transform((value) => value || undefined),
  /**
   * The machines between a visitor and this server, whose word is taken for
   * the address a request came from: load balancers, and the website's own
   * server. Addresses, networks (`203.0.113.0/24`), or `loopback`,
   * `linklocal` and `uniquelocal` for private networks. Requests these
   * machines make themselves are not counted against a limit for an address.
   */
  TRUSTED_PROXIES: listSchema('loopback,linklocal,uniquelocal'),
  /** `off` lifts every limit on how often something may be done, for tests and measurements. */
  RATE_LIMITS: z.enum(['on', 'off']).default('on'),
  /**
   * Who decides about reports: the Firebase user ids of the moderators, as
   * the Firebase console lists them. Not handles, which can change hands.
   */
  MODERATORS: listSchema(''),
  /**
   * Where somebody writes who thinks a moderator decided wrongly. Whoever is
   * suspended, or had something taken down, is shown it beside the reason.
   * Unset, they are told the reason and not where to object.
   */
  MODERATION_EMAIL: z
    .string()
    .optional()
    .transform((value) => value?.trim() || undefined)
    .pipe(z.email().optional()),
  /**
   * "Catch me up" recaps, which Claude writes through the Claude API. Left
   * unset, they are on when this machine has a key for that API in
   * `ANTHROPIC_API_KEY` (or a token in `ANTHROPIC_AUTH_TOKEN`), and off
   * otherwise. `on` is for a machine signed in with `ant auth login`, which
   * leaves no variable to go by; `off` keeps a key that is there for
   * something else from being used.
   */
  RECAPS: z
    .enum(['on', 'off'])
    .optional()
    .or(z.literal('').transform(() => undefined)),
  /** The Claude model that writes them. A cheaper one costs less for each recap. */
  RECAP_MODEL: z
    .string()
    .optional()
    .transform((value) => value?.trim() || 'claude-opus-5-6'),
  /** Read by the Anthropic SDK itself. Here only to tell whether recaps can be written. */
  ANTHROPIC_API_KEY: z.string().optional(),
  ANTHROPIC_AUTH_TOKEN: z.string().optional(),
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
  /**
   * Address of a local Firestore emulator, such as `127.0.0.1:8080`. The
   * Firebase SDK reads this variable itself and then needs no credentials.
   */
  FIRESTORE_EMULATOR_HOST: z
    .string()
    .optional()
    .transform((value) => value || undefined),
});

type Parsed = z.infer<typeof envSchema>;

/** The settings as the rest of the code reads them. No key leaves this file. */
export type Env = Omit<Parsed, 'RECAPS' | 'ANTHROPIC_API_KEY' | 'ANTHROPIC_AUTH_TOKEN'> & {
  RECAPS: 'on' | 'off';
};

export function loadEnv(source: NodeJS.ProcessEnv = process.env): Env {
  const { ANTHROPIC_API_KEY, ANTHROPIC_AUTH_TOKEN, ...parsed } = envSchema.parse(source);
  const env: Env = {
    ...parsed,
    RECAPS: parsed.RECAPS ?? (ANTHROPIC_API_KEY || ANTHROPIC_AUTH_TOKEN ? 'on' : 'off'),
  };
  if (env.NODE_ENV === 'production' && env.FIREBASE_AUTH_EMULATOR_HOST) {
    throw new Error(
      'FIREBASE_AUTH_EMULATOR_HOST must not be set in production: with it, anyone can forge a sign-in token.',
    );
  }
  if (env.NODE_ENV === 'production' && env.FIRESTORE_EMULATOR_HOST) {
    throw new Error(
      'FIRESTORE_EMULATOR_HOST must not be set in production: data would go to an emulator and be lost.',
    );
  }
  if (env.NODE_ENV === 'production' && env.RATE_LIMITS === 'off') {
    throw new Error('RATE_LIMITS=off must not be set in production: nothing would hold back a flood.');
  }
  if (env.DATABASE === 'firestore' && !env.FIREBASE_PROJECT_ID) {
    throw new Error('DATABASE=firestore needs FIREBASE_PROJECT_ID: the project whose Firestore to use.');
  }
  if (env.SMTP_URL && !(env.MAIL_FROM && env.SITE_URL)) {
    throw new Error(
      'SMTP_URL needs MAIL_FROM, the address email comes from, and SITE_URL, the website it links to.',
    );
  }
  return env;
}

/** Reads `apps/api/.env` when there is one; real deployments set variables directly. */
export function loadEnvFile(): void {
  try {
    process.loadEnvFile();
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
  }
}
