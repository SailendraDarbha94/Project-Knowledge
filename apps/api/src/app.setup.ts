import { StandardSchemaValidationPipe, VersioningType } from '@nestjs/common';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import type { Env } from './config.js';

/** Everything the HTTP app needs beyond its modules; shared by `main.ts` and the tests. */
export function configureApp(
  app: NestFastifyApplication,
  env: Pick<Env, 'WEB_ORIGINS'>,
): void {
  // Every route lives under /v1 so shipped native apps keep working when v2 arrives.
  app.enableVersioning({ type: VersioningType.URI, defaultVersion: '1' });
  app.useGlobalPipes(new StandardSchemaValidationPipe());
  app.enableCors({ origin: env.WEB_ORIGINS, credentials: true });
  app.enableShutdownHooks();
}
