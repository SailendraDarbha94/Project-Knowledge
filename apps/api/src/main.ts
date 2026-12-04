import { NestFactory } from '@nestjs/core';
import {
  FastifyAdapter,
  type NestFastifyApplication,
} from '@nestjs/platform-fastify';
import { AppModule } from './app.module.js';
import { configureApp } from './app.setup.js';
import { loadEnv, loadEnvFile } from './config.js';

async function bootstrap() {
  loadEnvFile();
  const env = loadEnv();
  const app = await NestFactory.create<NestFastifyApplication>(
    AppModule,
    // Behind a CDN or load balancer the client address arrives in X-Forwarded-For.
    new FastifyAdapter({ trustProxy: true }),
  );
  configureApp(app, env);
  await app.listen(env.PORT, env.HOST);
}
await bootstrap();
