import { StandardSchemaValidationPipe, VersioningType } from '@nestjs/common';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import type { Env } from './config.js';
import { TooManyRequestsFilter } from './limits/limits.js';

/** A dev server may land on any free port, so development allows them all. */
const ANY_LOCALHOST = /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/;

/** Everything the HTTP app needs beyond its modules; shared by `main.ts` and the tests. */
export function configureApp(
  app: NestFastifyApplication,
  env: Pick<Env, 'WEB_ORIGINS' | 'NODE_ENV'>,
): void {
  // Every route lives under /v1 so shipped native apps keep working when v2 arrives.
  app.enableVersioning({ type: VersioningType.URI, defaultVersion: '1' });
  app.useGlobalPipes(new StandardSchemaValidationPipe());
  app.useGlobalFilters(new TooManyRequestsFilter());
  app.enableCors({
    origin:
      env.WEB_ORIGINS.length > 0
        ? env.WEB_ORIGINS
        : env.NODE_ENV === 'production'
          ? false
          : ANY_LOCALHOST,
    // The adapter's own default stops at GET, HEAD and POST.
    methods: ['GET', 'HEAD', 'POST', 'PATCH', 'PUT', 'DELETE'],
    credentials: true,
  });
  app.enableShutdownHooks();
}
