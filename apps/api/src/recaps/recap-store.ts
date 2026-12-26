import type { BranchRecap } from '@yggdrasil/shared';

/** A recap as it is kept: what readers are shown, and what it was written from. */
export interface StoredRecap {
  /** The storyline it is of. One is kept for each. */
  slug: string;
  /**
   * A fingerprint of everything the recap was written from. A recap is shown
   * only while its storyline still has this fingerprint, so a storyline that
   * gained an entry or had a point corrected gets a new one.
   */
  fingerprint: string;
  /** The model that wrote it, for looking into a bad one later. */
  model: string;
  recap: BranchRecap;
}

/**
 * Where recaps are kept. Writing one costs money, so it is written once for
 * each state of a storyline and kept for everybody who asks after that.
 */
export abstract class RecapStore {
  abstract get(slug: string): Promise<StoredRecap | null>;

  /** Keeps this recap in place of the one kept for its storyline before. */
  abstract put(recap: StoredRecap): Promise<void>;
}

/** Keeps recaps in this process. They are gone on restart, and written again when next asked for. */
export class MemoryRecapStore extends RecapStore {
  private readonly bySlug = new Map<string, StoredRecap>();

  async get(slug: string): Promise<StoredRecap | null> {
    const stored = this.bySlug.get(slug);
    return stored ? structuredClone(stored) : null;
  }

  async put(recap: StoredRecap): Promise<void> {
    this.bySlug.set(recap.slug, structuredClone(recap));
  }
}
