import { REALMS, type TreeSnapshot } from '@yggdrasil/shared';
import Link from 'next/link';
import { entryHref, tagHref } from '@/lib/links';

/** One tree as plain links, for screen readers, keyboards and crawlers. */
export function TreeIndex({ tree, heading }: { tree: TreeSnapshot; heading: string }) {
  // Merged threads hang off a storyline; everything else rises from the trunk.
  const storylines = tree.branches.filter((branch) => branch.attachToNodeId === null);
  const headlines = new Map(
    tree.branches.flatMap((branch) => branch.nodes.map((node) => [node.id, node.headline])),
  );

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
      {/* What the threads that leave the tree say, in words. */}
      {tree.crossLinks.length > 0 && (
        <>
          <h2>Linked events in other realms</h2>
          <ul>
            {tree.crossLinks.map((link) => (
              <li key={link.id}>
                {headlines.get(link.nodeId)}{' '}
                {link.direction === 'out' ? 'went on to shape' : 'was shaped by'}{' '}
                <Link href={entryHref(link.node.id, link.branch)}>{link.node.headline}</Link> (
                {link.branch.title}, {REALMS[link.realm].name})
                {link.summary && `: ${link.summary}`}
              </li>
            ))}
          </ul>
        </>
      )}
    </nav>
  );
}
