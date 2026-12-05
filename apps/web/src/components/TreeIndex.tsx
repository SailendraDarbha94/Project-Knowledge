import type { TreeSnapshot } from '@yggdrasil/shared';
import Link from 'next/link';
import { tagHref } from '@/lib/links';

/** One tree as plain links, for screen readers, keyboards and crawlers. */
export function TreeIndex({ tree, heading }: { tree: TreeSnapshot; heading: string }) {
  // Merged threads hang off a storyline; everything else rises from the trunk.
  const storylines = tree.branches.filter((branch) => branch.attachToNodeId === null);

  return (
    <nav className="sr-only" aria-label="Storylines and tags">
      <h1>{heading}</h1>
      <ul>
        {storylines.map((branch) => (
          <li key={branch.id}>
            <Link href={`/b/${branch.slug}`}>{branch.title}</Link>
          </li>
        ))}
      </ul>
      <ul>
        {tree.tags.map((tag) => (
          <li key={tag.slug}>
            <Link href={tagHref(tag.slug, tree.realm)}>#{tag.slug}</Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
