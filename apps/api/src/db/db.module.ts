import { Global, Logger, Module } from '@nestjs/common';
import { AccountStore } from '../accounts/account-store.js';
import { loadEnv } from '../config.js';
import { ProposalStore } from '../proposals/proposal-store.js';
import { ContentStore } from './content-store.js';
import { ContentService } from './content.service.js';
import { openStores, type Stores } from './stores.js';

const STORES = Symbol('STORES');

/** Where the data lives. Features ask for `ContentService`, `AccountStore` or `ProposalStore`, never for Firestore itself. */
@Global()
@Module({
  providers: [
    {
      provide: STORES,
      useFactory: async (): Promise<Stores> => {
        const stores = await openStores(loadEnv());
        new Logger('Database').log(`Keeping data in ${stores.description}`);
        return stores;
      },
    },
    { provide: ContentStore, useFactory: (stores: Stores) => stores.content, inject: [STORES] },
    { provide: AccountStore, useFactory: (stores: Stores) => stores.accounts, inject: [STORES] },
    { provide: ProposalStore, useFactory: (stores: Stores) => stores.proposals, inject: [STORES] },
    ContentService,
  ],
  exports: [ContentService, AccountStore, ProposalStore],
})
export class DbModule {}
