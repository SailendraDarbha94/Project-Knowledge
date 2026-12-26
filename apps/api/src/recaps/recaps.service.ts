import { createHash } from 'node:crypto';
import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import {
  RECAP_LIMITS,
  type BranchRecap,
  type RecapState,
  type RecapStatement,
} from '@yggdrasil/shared';
import type { ContentNode, Storyline } from '../db/content.js';
import { ContentService } from '../db/content.service.js';
import { Limits, TooManyRequests, inWords } from '../limits/limits.js';
import { RecapStore, type StoredRecap } from './recap-store.js';
import {
  RecapNotWritten,
  RecapWriter,
  RecapWriterUnavailable,
  type DraftStatement,
  type RecapBrief,
  type RecapDraft,
} from './recap-writer.js';

/**
 * Part of every fingerprint. Raising it has every recap written again the
 * next time it is asked for: do that when the instructions or the rules
 * below change what a recap says.
 */
const RECAP_VERSION = 1;

/** After a recap could not be written, the same storyline is not tried again for this long. */
const TRY_AGAIN_MS = 60_000;

/** Whom the limit on recaps is counted for: everybody together, because one account pays for them all. */
const EVERYBODY = 'everybody';

const NOT_WRITTEN =
  'A recap of this storyline could not be written. Its entries below tell it in full.';
const NOT_NOW = 'Recaps cannot be written right now. Try again in a while.';

/** The entries a recap is written from: the newest ones, oldest first. */
const read = (storyline: Storyline): readonly ContentNode[] =>
  storyline.nodes.slice(-RECAP_LIMITS.entries);

/** What the writer is given. Only what readers of the storyline see anyway. */
export function briefOf(storyline: Storyline): RecapBrief {
  const entries = read(storyline);
  return {
    title: storyline.title,
    status: storyline.status,
    earlier: storyline.nodes.length - entries.length,
    entries: entries.map((node) => ({
      seq: node.seq,
      headline: node.headline,
      occurredOn: node.occurredOn,
      occurredUntil: node.occurredUntil,
      points: node.points.map(({ date, text }) => ({ date, text })),
    })),
  };
}

/**
 * Differs whenever a recap of the storyline would: when the writer would be
 * given something else, or the entries and sources it leads to are others.
 * Counters and colours change without it changing.
 */
export function fingerprintOf(storyline: Storyline): string {
  const cited = read(storyline).map((node) => [node.id, node.points.map((point) => point.sourceUrl)]);
  return createHash('sha256')
    .update(JSON.stringify([RECAP_VERSION, briefOf(storyline), cited]))
    .digest('hex')
    .slice(0, 20);
}

/**
 * One statement as readers get it: with the entries and sources of the points
 * it names. Null when it names no point that exists, because a statement
 * nobody can check is not shown.
 */
function statementOf(draft: DraftStatement, entries: readonly ContentNode[]): RecapStatement | null {
  const text = draft.text.replace(/\s+/g, ' ').trim();
  if (text.length === 0 || text.length > RECAP_LIMITS.statementChars) return null;

  const bySeq = new Map(entries.map((node) => [node.seq, node]));
  const named = new Map<string, { node: ContentNode; at: number }>();
  for (const name of draft.points) {
    const match = /^\s*(\d+)\.(\d+)\s*$/.exec(name);
    if (!match) continue;
    const node = bySeq.get(Number(match[1]));
    const at = Number(match[2]) - 1;
    if (node?.points[at]) named.set(`${node.seq}.${at}`, { node, at });
  }
  if (named.size === 0) return null;

  // In the storyline's order, whatever order the writer named them in.
  const points = [...named.values()].sort((a, b) => a.node.seq - b.node.seq || a.at - b.at);
  const cited = new Map(points.map(({ node }) => [node.id, node]));
  const sources = points
    .map(({ node, at }) => node.points[at].sourceUrl)
    .filter((url): url is string => url !== null);
  return {
    text,
    entries: [...cited.values()].map(({ id, seq, headline, occurredOn }) => ({
      id,
      seq,
      headline,
      occurredOn,
    })),
    sources: [...new Set(sources)],
  };
}

/** Thrown when a draft holds too little that can be shown. */
class Unusable extends Error {}

/** The recap readers get, from a draft: only the statements that rest on points that exist. */
export function recapOf(draft: RecapDraft, storyline: Storyline, writtenAt: Date): BranchRecap {
  const entries = read(storyline);
  const now = statementOf(draft.now, entries);
  const story = draft.story
    .map((statement) => statementOf(statement, entries))
    .filter((statement) => statement !== null)
    .slice(0, RECAP_LIMITS.steps);
  if (!now) throw new Unusable('"Where things stand" names no point that exists');
  if (story.length === 0) throw new Unusable('No statement of "how it got here" names a point that exists');
  const last = entries.at(-1)!;
  return {
    now,
    story,
    entriesRead: entries.length,
    entriesTotal: storyline.nodes.length,
    through: last.occurredUntil ?? last.occurredOn,
    writtenAt: writtenAt.toISOString(),
  };
}

/**
 * "Catch me up": a recap of a storyline, written once for each state of the
 * storyline and then handed to everybody who asks.
 *
 * Writing takes the model a while, so nobody waits for it on a request. The
 * first to ask is told `writing`, and so is everybody who asks until it is
 * done; then they are all given the same recap.
 */
@Injectable()
export class RecapsService {
  private readonly logger = new Logger('Recaps');
  /** The recaps asked for since this process started, by slug, so that the store is read once for each. */
  private readonly known = new Map<string, StoredRecap>();
  /** The storylines whose recap is being written right now. */
  private readonly writing = new Set<string>();
  private readonly failed = new Map<string, { fingerprint: string; at: number; message: string }>();

  constructor(
    private readonly content: ContentService,
    private readonly store: RecapStore,
    private readonly writer: RecapWriter,
    private readonly limits: Limits,
  ) {}

  /** Whether a recap of this storyline can be asked for. */
  offered(storyline: Storyline): boolean {
    return this.writer.on && storyline.nodes.length >= RECAP_LIMITS.minEntries;
  }

  /** The recap of a storyline as it is now, or word that it is being written or could not be. */
  async ask(slug: string): Promise<RecapState> {
    const storyline = this.content.current().storyline(slug);
    if (!storyline) throw new NotFoundException(`No branch "${slug}"`);
    if (!this.offered(storyline)) {
      throw new NotFoundException(`No recap is offered of the branch "${slug}"`);
    }

    const fingerprint = fingerprintOf(storyline);
    const kept = await this.kept(slug, fingerprint);
    if (kept) return { status: 'ready', recap: kept.recap };
    if (this.writing.has(slug)) return { status: 'writing' };

    const failure = this.failed.get(slug);
    if (
      failure &&
      failure.fingerprint === fingerprint &&
      Date.now() - failure.at < TRY_AGAIN_MS
    ) {
      return { status: 'failed', message: failure.message };
    }

    try {
      await this.limits.take('recap', EVERYBODY);
    } catch (error) {
      if (!(error instanceof TooManyRequests)) throw error;
      return {
        status: 'failed',
        message: `As many recaps as this site may write in a day have been written. Try again in ${inWords(error.retryAfter)}.`,
      };
    }

    this.writing.add(slug);
    // Not waited for: whoever asked is answered now, and asks again.
    void this.write(storyline, fingerprint).finally(() => this.writing.delete(slug));
    return { status: 'writing' };
  }

  /** The recap kept for a storyline, if it is of the storyline as it is now. */
  private async kept(slug: string, fingerprint: string): Promise<StoredRecap | null> {
    const known = this.known.get(slug);
    if (known?.fingerprint === fingerprint) return known;
    // Another server may have written it, or this one before it was restarted.
    const stored = await this.store.get(slug);
    if (stored?.fingerprint !== fingerprint) return null;
    this.known.set(slug, stored);
    return stored;
  }

  /** Never throws: what went wrong is kept for the next who ask, and logged for whoever runs the site. */
  private async write(storyline: Storyline, fingerprint: string): Promise<void> {
    const { slug } = storyline;
    try {
      const { draft, model } = await this.writer.write(briefOf(storyline));
      const stored: StoredRecap = {
        slug,
        fingerprint,
        model,
        recap: recapOf(draft, storyline, new Date()),
      };
      await this.store.put(stored);
      this.known.set(slug, stored);
      this.failed.delete(slug);
      this.logger.log(`Wrote the recap of "${slug}" with ${model}`);
    } catch (error) {
      this.failed.set(slug, { fingerprint, at: Date.now(), message: this.explain(slug, error) });
    }
  }

  /** What a reader can be told. The detail goes to the log, for whoever runs the site. */
  private explain(slug: string, error: unknown): string {
    if (error instanceof Unusable || error instanceof RecapNotWritten) {
      this.logger.warn(`No recap of "${slug}": ${error.message}`);
      return NOT_WRITTEN;
    }
    // The writer has said why in its own words.
    if (!(error instanceof RecapWriterUnavailable)) {
      this.logger.error(
        `No recap of "${slug}": ${error instanceof Error ? error.message : String(error)}`,
      );
    }
    return NOT_NOW;
  }
}
