import { Logger } from '@nestjs/common';
import {
  FieldValue,
  type CollectionReference,
  type DocumentReference,
  type Firestore,
  type Transaction,
  type WriteBatch,
} from 'firebase-admin/firestore';
import { z } from 'zod';
import {
  influenceSchema,
  storylineSchema,
  tagNameSchema,
  versionOf,
  type Content,
  type Storyline,
} from './content.js';
import {
  ContentStore,
  stamp,
  type Loaded,
  type ReplaceReport,
} from './content-store.js';

/*
 * How the content is laid out in Firestore:
 *
 *   meta/content                    what exists: every storyline's revision,
 *                                   plus the tags and the links between storylines
 *   storylines/{slug}               one storyline's own fields
 *   storylines/{slug}/nodes/{0001}  one node each, numbered by position
 *
 * `meta/content` is the only document a reader has to look at to learn
 * whether anything changed, so staying up to date costs one read.
 */

const metaSchema = z.object({
  version: z.string(),
  revisions: z.record(z.string(), z.string()),
  tags: z.array(tagNameSchema),
  influences: z.array(influenceSchema),
  authors: z.array(z.string()),
});

/** Writes per batch. Firestore's own limit is on request size; this keeps well inside it. */
const BATCH_SIZE = 200;
/** Storylines read at the same time while loading. */
const READ_CONCURRENCY = 16;

const nodeKey = (seq: number) => String(seq).padStart(4, '0');

type Write = (batch: WriteBatch) => void;

async function inChunks<T>(items: T[], size: number, work: (chunk: T[]) => Promise<void>) {
  for (let start = 0; start < items.length; start += size) {
    await work(items.slice(start, start + size));
  }
}

export class FirestoreContentStore extends ContentStore {
  private readonly logger = new Logger('Content');
  private readonly meta: DocumentReference;
  private readonly storylines: CollectionReference;

  constructor(private readonly db: Firestore) {
    super();
    this.meta = db.collection('meta').doc('content');
    this.storylines = db.collection('storylines');
  }

  async load(previous?: Loaded): Promise<Loaded> {
    // A read-only transaction sees one moment in time, so a storyline is never
    // read half-way through being written.
    return this.db.runTransaction(
      async (tx) => {
        const snapshot = await tx.get(this.meta);
        const meta = snapshot.exists
          ? metaSchema.parse(snapshot.data())
          : { version: '', revisions: {}, tags: [], influences: [], authors: [] };
        if (previous && previous.version === meta.version) return previous;

        const kept = new Map(previous?.content.storylines.map((s) => [s.slug, s]));
        const wanted = Object.entries(meta.revisions).sort(([a], [b]) => (a < b ? -1 : 1));
        const storylines: Storyline[] = [];
        const revisions = new Map<string, string>();
        let complete = true;

        await inChunks(wanted, READ_CONCURRENCY, async (chunk) => {
          const read = await Promise.all(
            chunk.map(async ([slug, revision]) => {
              const cached = kept.get(slug);
              if (cached && previous?.revisions.get(slug) === revision) {
                return { slug, revision, storyline: cached };
              }
              try {
                return { slug, revision, storyline: await this.read(tx, slug) };
              } catch (error) {
                // One bad storyline must not take the others down. Serve the
                // copy from before, if there is one, and try again next time.
                this.logger.error(`Cannot load storyline "${slug}": ${(error as Error).message}`);
                complete = false;
                const stale = previous?.revisions.get(slug);
                return cached && stale ? { slug, revision: stale, storyline: cached } : null;
              }
            }),
          );
          for (const entry of read) {
            if (!entry) continue;
            storylines.push(entry.storyline);
            revisions.set(entry.slug, entry.revision);
          }
        });

        const content: Content = {
          tags: meta.tags,
          influences: meta.influences,
          authors: meta.authors,
          storylines,
        };
        // An incomplete load keeps a version of its own, so the next check tries again.
        return {
          content,
          revisions,
          version: complete ? meta.version : `${versionOf(revisions, content)}-incomplete`,
        };
      },
      { readOnly: true },
    );
  }

  async replace(content: Content): Promise<ReplaceReport> {
    const next = stamp(content);
    const snapshot = await this.meta.get();
    const stored = snapshot.exists ? metaSchema.safeParse(snapshot.data()) : null;
    const storedRevisions = stored?.success ? stored.data.revisions : {};
    // Includes storylines a failed earlier run left behind without recording them.
    const existing = new Set((await this.storylines.listDocuments()).map((ref) => ref.id));
    const report: ReplaceReport = { written: [], unchanged: [], removed: [] };

    for (const storyline of content.storylines) {
      const revision = next.revisions.get(storyline.slug)!;
      if (existing.has(storyline.slug) && storedRevisions[storyline.slug] === revision) {
        report.unchanged.push(storyline.slug);
        continue;
      }
      await this.write(storyline, revision);
      report.written.push(storyline.slug);
    }

    // Readers learn about the new content from this document, so it goes last
    // among the writes, and removals wait until nothing points at them.
    await this.meta.set({
      version: next.version,
      revisions: Object.fromEntries(next.revisions),
      tags: content.tags,
      influences: content.influences,
      authors: content.authors,
      writtenAt: FieldValue.serverTimestamp(),
    });

    for (const slug of existing) {
      if (next.revisions.has(slug)) continue;
      await this.remove(slug);
      report.removed.push(slug);
    }
    return report;
  }

  private async read(tx: Transaction, slug: string): Promise<Storyline> {
    const ref = this.storylines.doc(slug);
    const [doc, nodes] = await Promise.all([
      tx.get(ref),
      tx.get(ref.collection('nodes').orderBy('seq')),
    ]);
    if (!doc.exists) throw new Error('its document is missing');

    const parsed = storylineSchema.safeParse({
      ...doc.data(),
      nodes: nodes.docs.map((node) => node.data()),
    });
    if (!parsed.success) {
      const [issue] = parsed.error.issues;
      throw new Error(`"${issue.path.join('.')}" is not valid: ${issue.message}`);
    }
    const storyline = parsed.data;
    if (storyline.slug !== slug) throw new Error(`its document says it is "${storyline.slug}"`);
    storyline.nodes.forEach((node, index) => {
      if (node.seq !== index + 1) throw new Error(`node ${index + 1} is missing or misnumbered`);
    });
    return storyline;
  }

  private async write(storyline: Storyline, revision: string): Promise<void> {
    const ref = this.storylines.doc(storyline.slug);
    const { nodes, ...fields } = storyline;
    const keys = new Set(nodes.map((node) => nodeKey(node.seq)));
    const surplus = (await ref.collection('nodes').listDocuments()).filter(
      (node) => !keys.has(node.id),
    );

    await this.commit([
      (batch) =>
        batch.set(ref, { ...fields, revision, writtenAt: FieldValue.serverTimestamp() }),
      ...nodes.map(
        (node): Write =>
          (batch) =>
            batch.set(ref.collection('nodes').doc(nodeKey(node.seq)), node),
      ),
      ...surplus.map((node): Write => (batch) => batch.delete(node)),
    ]);
  }

  private async remove(slug: string): Promise<void> {
    const ref = this.storylines.doc(slug);
    const nodes = await ref.collection('nodes').listDocuments();
    await this.commit([
      ...nodes.map((node): Write => (batch) => batch.delete(node)),
      (batch) => batch.delete(ref),
    ]);
  }

  private async commit(writes: Write[]): Promise<void> {
    await inChunks(writes, BATCH_SIZE, async (chunk) => {
      const batch = this.db.batch();
      for (const write of chunk) write(batch);
      await batch.commit();
    });
  }
}
