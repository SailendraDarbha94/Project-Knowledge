import { applicationDefault } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { AccountStore, MemoryAccountStore } from '../accounts/account-store.js';
import { FirestoreAccountStore } from '../accounts/firestore-account-store.js';
import { CommunityStore, MemoryCommunityStore } from '../community/community-store.js';
import { FirestoreCommunityStore } from '../community/firestore-community-store.js';
import type { Env } from '../config.js';
import { firebaseApp } from '../firebase.js';
import { ContentStore, MemoryContentStore } from './content-store.js';
import { toContent, type Graph } from './content.js';
import { loadDrafts } from './drafts.js';
import { FirestoreContentStore } from './firestore-content-store.js';
import { FirestoreFollowStore } from '../follows/firestore-follow-store.js';
import { FollowStore, MemoryFollowStore } from '../follows/follow-store.js';
import { demoGraph } from './seed-data.js';
import { FirestoreLimitStore } from '../limits/firestore-limit-store.js';
import { LimitStore, MemoryLimitStore } from '../limits/limit-store.js';
import { FirestoreReportStore } from '../moderation/firestore-report-store.js';
import { MemoryReportStore, ReportStore } from '../moderation/report-store.js';
import { FirestoreProposalStore } from '../proposals/firestore-proposal-store.js';
import { MemoryProposalStore, ProposalStore } from '../proposals/proposal-store.js';
import { FirestoreRecapStore } from '../recaps/firestore-recap-store.js';
import { MemoryRecapStore, RecapStore } from '../recaps/recap-store.js';
import { FirestoreTreeStore } from '../trees/firestore-tree-store.js';
import { MemoryTreeStore, TreeStore } from '../trees/tree-store.js';

export interface Stores {
  content: ContentStore;
  accounts: AccountStore;
  proposals: ProposalStore;
  trees: TreeStore;
  reports: ReportStore;
  community: CommunityStore;
  follows: FollowStore;
  limits: LimitStore;
  recaps: RecapStore;
  /** For the start-up log: where the data lives. */
  description: string;
  /** Lets a one-off command exit. The API itself runs until it is stopped. */
  close(): Promise<void>;
}

/** The drafted storylines, or the demo fixture when asked for or when there are no drafts. */
export function chooseGraph(env: Pick<Env, 'CONTENT_SET'>): Graph {
  return (env.CONTENT_SET === 'drafts' ? loadDrafts() : null) ?? demoGraph;
}

/**
 * Fails early, and in our own words, when Firestore cannot be reached for
 * want of credentials. Left to itself, Google's library reports that from a
 * background task, which ends the process with a message that names no setting.
 */
async function requireCredentials(): Promise<void> {
  try {
    await applicationDefault().getAccessToken();
  } catch (error) {
    throw new Error(
      'Firestore needs credentials. Save a service-account key file and set ' +
        'GOOGLE_APPLICATION_CREDENTIALS to its path (see "Database" in the README). ' +
        `Google's library said: ${(error as Error).message}`,
      { cause: error },
    );
  }
}

/**
 * With `DATABASE=firestore`, content and accounts live in the Firebase
 * project's Firestore. Otherwise both are kept in memory, filled from the
 * files in this repository, so `pnpm dev` needs no infrastructure.
 */
export async function openStores(
  env: Pick<
    Env,
    'DATABASE' | 'NODE_ENV' | 'CONTENT_SET' | 'FIREBASE_PROJECT_ID' | 'FIRESTORE_EMULATOR_HOST'
  >,
): Promise<Stores> {
  if (env.DATABASE === 'firestore') {
    // The emulator takes anyone; the real thing does not.
    if (!env.FIRESTORE_EMULATOR_HOST) await requireCredentials();
    // `loadEnv` has already refused this setting without a project id.
    const db = getFirestore(firebaseApp(env.FIREBASE_PROJECT_ID!));
    return {
      content: new FirestoreContentStore(db),
      accounts: new FirestoreAccountStore(db),
      proposals: new FirestoreProposalStore(db),
      trees: new FirestoreTreeStore(db),
      reports: new FirestoreReportStore(db),
      community: new FirestoreCommunityStore(db),
      follows: new FirestoreFollowStore(db),
      limits: new FirestoreLimitStore(db),
      recaps: new FirestoreRecapStore(db),
      description: env.FIRESTORE_EMULATOR_HOST
        ? `the Firestore emulator at ${env.FIRESTORE_EMULATOR_HOST}`
        : `Firestore in project "${env.FIREBASE_PROJECT_ID}"`,
      close: () => db.terminate(),
    };
  }

  if (env.NODE_ENV === 'production') {
    throw new Error(
      'DATABASE=firestore is required in production: kept in memory, accounts are lost on every restart.',
    );
  }

  const graph = chooseGraph(env);
  const content = toContent(graph);
  const accounts = new MemoryAccountStore();
  await accounts.reserveHandles(content.authors);
  return {
    content: new MemoryContentStore(content),
    accounts,
    proposals: new MemoryProposalStore(),
    trees: new MemoryTreeStore(),
    reports: new MemoryReportStore(),
    community: new MemoryCommunityStore(),
    follows: new MemoryFollowStore(),
    limits: new MemoryLimitStore(),
    recaps: new MemoryRecapStore(),
    description: `memory, with ${
      graph.provenance === 'ai_draft' ? 'the AI-drafted storylines' : 'demo data'
    } (set DATABASE=firestore to keep accounts across restarts)`,
    close: async () => {},
  };
}
