import { Controller, Get, Header, Param, Query } from '@nestjs/common';
import {
  branchNodesQuerySchema,
  realmSlugSchema,
  searchQuerySchema,
  slugSchema,
  tagBranchesQuerySchema,
  type BranchDetail,
  type BranchList,
  type BranchNodesQuery,
  type NodeDetail,
  type Realm,
  type RealmSlug,
  type SearchQuery,
  type SearchResults,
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

  /** The "Now" tree: the most recently active storylines of every realm. */
  @Get('tree')
  @Header('Cache-Control', PUBLIC_READ)
  getTree(): Promise<TreeSnapshot> {
    return this.graph.getTree();
  }

  @Get('realms')
  @Header('Cache-Control', PUBLIC_READ)
  listRealms(): Promise<Realm[]> {
    return this.graph.listRealms();
  }

  @Get('realms/:slug/tree')
  @Header('Cache-Control', PUBLIC_READ)
  getRealmTree(
    @Param('slug', { schema: realmSlugSchema }) slug: RealmSlug,
  ): Promise<TreeSnapshot> {
    return this.graph.getTree(slug);
  }

  /** Every storyline that can be pinned to a personal tree, for choosing from. */
  @Get('branches')
  @Header('Cache-Control', PUBLIC_READ)
  listBranches(): Promise<BranchList> {
    return this.graph.listBranches();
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

  /** Storylines, tags and entries that say what was typed. The same for every visitor, like the rest. */
  @Get('search')
  @Header('Cache-Control', PUBLIC_READ)
  search(@Query({ schema: searchQuerySchema }) query: SearchQuery): Promise<SearchResults> {
    return this.graph.search(query.q);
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
