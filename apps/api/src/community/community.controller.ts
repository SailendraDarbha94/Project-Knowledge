import { Controller, Get, Header, Param, Query } from '@nestjs/common';
import {
  communityQuerySchema,
  type BranchDetail,
  type CommentPage,
  type CommunityPage,
  type CommunityQuery,
  type CommunityTree,
  type NodeDetail,
} from '@yggdrasil/shared';
import { z } from 'zod';
import { CommunityService } from './community.service.js';

/**
 * The same for every visitor, so a CDN may answer for a while. For less long
 * than it does for the site's own content, and never with an old copy while
 * it fetches a new one: what a moderator takes down must be gone in half a minute.
 */
const PUBLIC_READ = 'public, max-age=0, s-maxage=30';

const id = { schema: z.uuid() };
const cursorSchema = z.object({ cursor: z.string().max(200).optional() });

/** The community tab, for anybody to read. What a signed-in person does there is under `/me`. */
@Controller('community')
export class CommunityController {
  constructor(private readonly community: CommunityService) {}

  @Get()
  @Header('Cache-Control', PUBLIC_READ)
  list(@Query({ schema: communityQuerySchema }) query: CommunityQuery): Promise<CommunityPage> {
    return this.community.list(query);
  }

  @Get(':id')
  @Header('Cache-Control', PUBLIC_READ)
  get(@Param('id', id) treeId: string): Promise<CommunityTree> {
    return this.community.get(treeId);
  }

  @Get(':id/storylines/:storylineId')
  @Header('Cache-Control', PUBLIC_READ)
  getStoryline(
    @Param('id', id) treeId: string,
    @Param('storylineId', id) storylineId: string,
  ): Promise<BranchDetail> {
    return this.community.getStoryline(treeId, storylineId);
  }

  @Get(':id/nodes/:nodeId')
  @Header('Cache-Control', PUBLIC_READ)
  getEntry(
    @Param('id', id) treeId: string,
    @Param('nodeId', id) nodeId: string,
  ): Promise<NodeDetail> {
    return this.community.getEntry(treeId, nodeId);
  }

  @Get(':id/comments')
  @Header('Cache-Control', PUBLIC_READ)
  comments(
    @Param('id', id) treeId: string,
    @Query({ schema: cursorSchema }) query: z.infer<typeof cursorSchema>,
  ): Promise<CommentPage> {
    return this.community.comments(treeId, query.cursor);
  }
}
