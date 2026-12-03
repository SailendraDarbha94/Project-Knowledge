import { Controller, Get, Header, Param, Query } from '@nestjs/common';
import {
  branchNodesQuerySchema,
  slugSchema,
  tagBranchesQuerySchema,
  type BranchDetail,
  type BranchNodesQuery,
  type NodeDetail,
  type Tag,
  type TagBranches,
  type TagBranchesQuery,
  type TreeSnapshot,
} from '@yggdrasil/shared';
import { z } from 'zod';
import { GraphService } from './graph.service.js';

/**
 * Public reads are identical for every visitor, so a CDN may serve them:
 * fresh for 30s, then stale for up to 5 minutes while it refetches.
 */
const PUBLIC_READ = 'public, max-age=0, s-maxage=30, stale-while-revalidate=300';

@Controller()
export class GraphController {
  constructor(private readonly graph: GraphService) {}

  @Get('tree')
  @Header('Cache-Control', PUBLIC_READ)
  getTree(): Promise<TreeSnapshot> {
    return this.graph.getTree();
  }

  @Get('branches/:slug')
  @Header('Cache-Control', PUBLIC_READ)
  getBranch(
    @Param('slug', { schema: slugSchema }) slug: string,
    @Query({ schema: branchNodesQuerySchema }) query: BranchNodesQuery,
  ): Promise<BranchDetail> {
    return this.graph.getBranch(slug, query);
  }

  @Get('nodes/:id')
  @Header('Cache-Control', PUBLIC_READ)
  getNode(@Param('id', { schema: z.uuid() }) id: string): Promise<NodeDetail> {
    return this.graph.getNode(id);
  }

  @Get('tags')
  @Header('Cache-Control', PUBLIC_READ)
  listTags(): Promise<Tag[]> {
    return this.graph.listTags();
  }

  @Get('tags/:slug/branches')
  @Header('Cache-Control', PUBLIC_READ)
  getTagBranches(
    @Param('slug', { schema: slugSchema }) slug: string,
    @Query({ schema: tagBranchesQuerySchema }) query: TagBranchesQuery,
  ): Promise<TagBranches> {
    return this.graph.getTagBranches(slug, query);
  }
}
