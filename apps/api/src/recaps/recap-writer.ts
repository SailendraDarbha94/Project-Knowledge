import type { BranchStatus } from '@yggdrasil/shared';

/** What a recap is written from: a storyline's newest entries, and nothing else. */
export interface RecapBrief {
  title: string;
  status: BranchStatus;
  /** How many older entries are left out, because the storyline is longer than a recap reads. */
  earlier: number;
  /** Oldest first. */
  entries: {
    /** The entry's place in the storyline, from 1. */
    seq: number;
    headline: string;
    occurredOn: string;
    occurredUntil: string | null;
    /** Named by entry and place, both from 1: the second point of entry 3 is `3.2`. */
    points: { date: string | null; text: string }[];
  }[];
}

/** One or two sentences as the writer hands them back, with the names of the points they rest on. */
export interface DraftStatement {
  text: string;
  points: string[];
}

/** A recap before anybody has checked that what it cites exists. */
export interface RecapDraft {
  now: DraftStatement;
  story: DraftStatement[];
}

/** Thrown when the writer answered, but with nothing that can be used: it declined, or was cut short. */
export class RecapNotWritten extends Error {}

/** Thrown when the writer could not be asked at all. Whoever throws it has logged why. */
export class RecapWriterUnavailable extends Error {}

/**
 * Writes recaps. A class rather than a call to a library so that the tests
 * can stand in for it, and so that changing who writes them touches one file.
 */
export abstract class RecapWriter {
  /** False when this server has nothing to write recaps with. */
  abstract readonly on: boolean;

  /**
   * Resolves to the draft and the name of the model that wrote it. Throws
   * `RecapNotWritten` or `RecapWriterUnavailable`.
   */
  abstract write(brief: RecapBrief): Promise<{ draft: RecapDraft; model: string }>;
}
