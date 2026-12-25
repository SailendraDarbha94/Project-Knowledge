import {
  ConflictException,
  ForbiddenException,
  HttpException,
  HttpStatus,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import {
  NODE_LIMITS,
  type NewInfo,
  type NodeEdit,
  type Proposal,
  type ProposalChange,
} from '@yggdrasil/shared';
import { v7 as uuidv7 } from 'uuid';
import type { Account } from '../accounts/account-store.js';
import type { Located } from '../db/content-index.js';
import { ContentService } from '../db/content.service.js';
import { ProposalStore, type StoredProposal } from './proposal-store.js';

/**
 * How many proposals one account may have waiting at once. A stand-in for
 * real rate limits, which are not built: it bounds what one account can pile
 * onto reviewers. Counting and then writing is not one step, so two requests
 * sent together can both get in; that only lets a person go one or two over.
 */
export const MAX_OPEN_PROPOSALS = 5;

/** Calendar dates are the reader's own, so "today" somewhere may already be tomorrow here. */
function latestAllowedDay(now: Date): string {
  return new Date(now.getTime() + 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

const pointsWord = (n: number) => `${n} more ${n === 1 ? 'point' : 'points'}`;

@Injectable()
export class ProposalsService {
  constructor(
    private readonly content: ContentService,
    private readonly store: ProposalStore,
  ) {}

  /**
   * Records new information about a storyline as an open proposal. It is
   * reviewed like any other change; nothing on the site changes until then.
   */
  async submitNewInfo(account: Account, nodeId: string, change: NewInfo): Promise<Proposal> {
    const located = this.locate(account, nodeId);
    const { storyline, node } = located;

    if (storyline.status !== 'active') {
      throw new UnprocessableEntityException(
        'This storyline is over, so it takes no new information',
      );
    }
    if (storyline.nodes.at(-1)!.id !== node.id) {
      throw new ConflictException(
        'Only the newest entry takes new information. Open where things stand and add it there',
      );
    }

    const lastDay = latestAllowedDay(new Date());
    if (change.points.some((point) => point.date > lastDay)) {
      throw new UnprocessableEntityException('A point is dated in the future');
    }
    if (change.kind === 'new_node') {
      if (change.occurredOn > lastDay) {
        throw new UnprocessableEntityException('The new development is dated in the future');
      }
      if (change.occurredOn < node.occurredOn) {
        throw new UnprocessableEntityException(
          'A new development cannot be older than where things stand now',
        );
      }
    } else {
      const room = NODE_LIMITS.points - node.points.length;
      if (change.points.length > room) {
        throw new UnprocessableEntityException(
          room === 0
            ? 'This entry is full. Propose it as a new development instead'
            : `This entry has room for ${pointsWord(room)}. Propose the rest as a new development`,
        );
      }
    }

    return this.record(account, located, change);
  }

  /**
   * Records corrections to an entry as an open proposal: points changed in
   * place, or added where the entry has room. Any entry may be corrected,
   * including those of storylines that are over.
   */
  async submitEdit(account: Account, nodeId: string, change: NodeEdit): Promise<Proposal> {
    const located = this.locate(account, nodeId);
    const { node } = located;

    const changed = new Set<number>();
    for (const edit of change.edits) {
      if (edit.op !== 'change') continue;
      const current = node.points[edit.index];
      if (!current) {
        throw new UnprocessableEntityException(`This entry has no point ${edit.index + 1}`);
      }
      if (changed.has(edit.index)) {
        throw new UnprocessableEntityException(`Point ${edit.index + 1} is changed twice`);
      }
      changed.add(edit.index);
      if (
        current.date === edit.point.date &&
        current.text === edit.point.text &&
        current.sourceUrl === edit.point.sourceUrl
      ) {
        throw new UnprocessableEntityException(`Point ${edit.index + 1} is unchanged`);
      }
    }

    const added = change.edits.filter((edit) => edit.op === 'add').length;
    const room = NODE_LIMITS.points - node.points.length;
    if (added > room) {
      throw new UnprocessableEntityException(
        room === 0 ? 'This entry is full, so no point can be added' : `This entry has room for ${pointsWord(room)}`,
      );
    }

    const lastDay = latestAllowedDay(new Date());
    if (change.edits.some((edit) => edit.point.date > lastDay)) {
      throw new UnprocessableEntityException('A point is dated in the future');
    }

    return this.record(account, located, change);
  }

  /** The node a proposal is about, once the account may propose at all. */
  private locate(account: Account, nodeId: string): Located {
    if (!account.emailVerified) {
      throw new ForbiddenException('Confirm your email address before proposing changes');
    }
    const located = this.content.current().locate(nodeId);
    if (!located) throw new NotFoundException('No such entry');
    return located;
  }

  private async record(
    account: Account,
    { storyline, node }: Located,
    change: ProposalChange,
  ): Promise<Proposal> {
    if ((await this.store.countOpenBy(account.id)) >= MAX_OPEN_PROPOSALS) {
      throw new HttpException(
        `You have ${MAX_OPEN_PROPOSALS} proposals waiting for review. Add more once some are reviewed`,
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    const proposal: StoredProposal = {
      id: uuidv7(),
      status: 'open',
      authorId: account.id,
      authorHandle: account.handle,
      storylineSlug: storyline.slug,
      baseNodeId: node.id,
      baseUpdatedAt: node.updatedAt,
      change,
      createdAt: new Date().toISOString(),
    };
    await this.store.create(proposal);

    return {
      id: proposal.id,
      status: proposal.status,
      authorHandle: proposal.authorHandle,
      branch: {
        id: storyline.id,
        slug: storyline.slug,
        title: storyline.title,
        color: storyline.color,
        realm: this.content.current().realmOf(storyline),
        written: false,
      },
      baseNodeId: proposal.baseNodeId,
      baseUpdatedAt: proposal.baseUpdatedAt,
      change: proposal.change,
      createdAt: proposal.createdAt,
    };
  }
}
