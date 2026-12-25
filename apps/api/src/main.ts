import { NestFactory } from '@nestjs/core';
import {
  FastifyAdapter,
  type NestFastifyApplication,
} from '@nestjs/platform-fastify';
import { AppModule } from './app.module.js';
import { configureApp } from './app.setup.js';
import { loadEnv, loadEnvFile } from './config.js';
import { trustedNetworks } from './limits/addresses.js';

async function bootstrap() {
  loadEnvFile();
  const env = loadEnv();
  const app = await NestFactory.create<NestFastifyApplication>(
    AppModule,
    // Behind a load balancer the visitor's address arrives in X-Forwarded-For.
    // Anybody can send that header, so it is believed only from our own machines.
    new FastifyAdapter({ trustProxy: trustedNetworks(env.TRUSTED_PROXIES) }),
  );
  configureApp(app, env);
  await app.listen(env.PORT, env.HOST);
}
await bootstrap();
