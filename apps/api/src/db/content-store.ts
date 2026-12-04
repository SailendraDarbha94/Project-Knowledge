import { revisionOf, versionOf, type Content } from './content.js';

/** Content as read from a store, with what is needed to tell later whether it changed. */
export interface Loaded {
  content: Content;
  /** Each storyline's revision, by slug. */
  revisions: ReadonlyMap<string, string>;
  /** Changes whenever anything in the content does. */
  version: string;
}

export interface ReplaceReport {
  written: string[];
  unchanged: string[];
  removed: string[];
}

/**
 * Where the content is kept. The API reads all of it into memory and answers
 * from there, so a store only has to load, say what changed, and save.
 */
export abstract class ContentStore {
  /**
   * Everything stored. Given what was loaded before, reads again only the
   * storylines whose revision changed and hands back the same objects for the
   * rest; resolves to `previous` itself when nothing changed at all.
   */
  abstract load(previous?: Loaded): Promise<Loaded>;

  /**
   * Makes the store hold exactly this content: writes storylines that are new
   * or different, leaves identical ones alone and removes the rest.
   */
  abstract replace(content: Content): Promise<ReplaceReport>;
}

/** Works out the revisions and version of content that is about to be stored. */
export function stamp(content: Content): Pick<Loaded, 'revisions' | 'version'> {
  const revisions = new Map(
    content.storylines.map((storyline) => [storyline.slug, revisionOf(storyline)]),
  );
  return { revisions, version: versionOf(revisions, content) };
}

/** Keeps the content in this process. It is gone on restart. */
export class MemoryContentStore extends ContentStore {
  private loaded: Loaded;

  constructor(content: Content) {
    super();
    this.loaded = { content, ...stamp(content) };
  }

  async load(): Promise<Loaded> {
    return this.loaded;
  }

  async replace(content: Content): Promise<ReplaceReport> {
    const before = this.loaded;
    const next = stamp(content);
    const kept = new Map(before.content.storylines.map((s) => [s.slug, s]));
    const report: ReplaceReport = { written: [], unchanged: [], removed: [] };

    const storylines = content.storylines.map((storyline) => {
      const same = before.revisions.get(storyline.slug) === next.revisions.get(storyline.slug);
      (same ? report.unchanged : report.written).push(storyline.slug);
      return same ? kept.get(storyline.slug)! : storyline;
    });
    report.removed = [...kept.keys()].filter((slug) => !next.revisions.has(slug));

    if (next.version !== before.version) {
      this.loaded = { content: { ...content, storylines }, ...next };
    }
    return report;
  }
}
