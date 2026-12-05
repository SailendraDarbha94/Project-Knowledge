import {
  ConflictException,
  ForbiddenException,
  HttpException,
  HttpStatus,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { NODE_LIMITS, type NewInfo, type Proposal } from '@yggdrasil/shared';
import { v7 as uuidv7 } from 'uuid';
import type { Account } from '../accounts/account-store.js';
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
    if (!account.emailVerified) {
      throw new ForbiddenException('Confirm your email address before adding information');
    }

    const located = this.content.current().locate(nodeId);
    if (!located) throw new NotFoundException('No such entry');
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
            : `This entry has room for ${room} more ${room === 1 ? 'point' : 'points'}. Propose the rest as a new development`,
        );
      }
    }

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
      },
      baseNodeId: proposal.baseNodeId,
      baseUpdatedAt: proposal.baseUpdatedAt,
      change: proposal.change,
      createdAt: proposal.createdAt,
    };
  }
}
