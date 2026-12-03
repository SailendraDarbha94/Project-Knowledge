import {
  Global,
  Inject,
  Logger,
  Module,
  type OnApplicationShutdown,
} from '@nestjs/common';
import { loadEnv } from '../config.js';
import { openDatabase, type DatabaseHandle } from './database.js';

/** Injection token for the Drizzle database: `@Inject(DB) db: Database`. */
export const DB = Symbol('DB');
const DB_HANDLE = Symbol('DB_HANDLE');

@Global()
@Module({
  providers: [
    {
      provide: DB_HANDLE,
      useFactory: async (): Promise<DatabaseHandle> => {
        const handle = await openDatabase(loadEnv());
        new Logger('Database').log(
          handle.embedded
            ? `Using the embedded in-memory Postgres with ${
                handle.content === 'ai_draft' ? 'the AI-drafted storylines' : 'demo data'
              } (set DATABASE_URL for a real one)`
            : 'Connected to Postgres',
        );
        return handle;
      },
    },
    {
      provide: DB,
      useFactory: (handle: DatabaseHandle) => handle.db,
      inject: [DB_HANDLE],
    },
  ],
  exports: [DB],
})
export class DbModule implements OnApplicationShutdown {
  constructor(@Inject(DB_HANDLE) private readonly handle: DatabaseHandle) {}

  async onApplicationShutdown(): Promise<void> {
    await this.handle.close();
  }
}
