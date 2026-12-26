import { Global, Logger, Module } from '@nestjs/common';
import { AccountStore } from '../accounts/account-store.js';
import { CommunityStore } from '../community/community-store.js';
import { loadEnv } from '../config.js';
import { FollowStore } from '../follows/follow-store.js';
import { FollowerCounts } from '../follows/follower-counts.js';
import { LimitStore } from '../limits/limit-store.js';
import { ReportStore } from '../moderation/report-store.js';
import { ProposalStore } from '../proposals/proposal-store.js';
import { RecapStore } from '../recaps/recap-store.js';
import { TreeStore } from '../trees/tree-store.js';
import { ContentStore } from './content-store.js';
import { ContentService } from './content.service.js';
import { openStores, type Stores } from './stores.js';

const STORES = Symbol('STORES');

/** Where the data lives. Features ask for `ContentService`, `AccountStore`, `ProposalStore`, `TreeStore`, `CommunityStore`, `FollowStore`, `ReportStore`, `LimitStore` or `RecapStore`, never for Firestore itself. */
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
    { provide: TreeStore, useFactory: (stores: Stores) => stores.trees, inject: [STORES] },
    { provide: ReportStore, useFactory: (stores: Stores) => stores.reports, inject: [STORES] },
    { provide: CommunityStore, useFactory: (stores: Stores) => stores.community, inject: [STORES] },
    { provide: FollowStore, useFactory: (stores: Stores) => stores.follows, inject: [STORES] },
    { provide: LimitStore, useFactory: (stores: Stores) => stores.limits, inject: [STORES] },
    { provide: RecapStore, useFactory: (stores: Stores) => stores.recaps, inject: [STORES] },
    ContentService,
    FollowerCounts,
  ],
  exports: [
    ContentService,
    FollowerCounts,
    FollowStore,
    AccountStore,
    ProposalStore,
    TreeStore,
    CommunityStore,
    ReportStore,
    LimitStore,
    RecapStore,
  ],
})
export class DbModule {}
