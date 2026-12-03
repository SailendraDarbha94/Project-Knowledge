import Link from 'next/link';
import { getTree } from '@/lib/api';

export default async function HomePage() {
  const tree = await getTree();
  // Merged threads hang off a storyline; everything else rises from the trunk.
  const storylines = tree.branches.filter((branch) => branch.attachToNodeId === null);

  return (
    <>
      <p className="hint">
        Every thread is a story unfolding · every light a moment · every root a tag
        <span className="hint__hover"> · point at one to see its name</span>
        <span className="hint__touch"> · tap one to open it</span>
      </p>
      {/* The same tree as plain links, for screen readers, keyboards and crawlers. */}
      <nav className="sr-only" aria-label="Storylines and tags">
        <h1>Yggdrasil — the tree of what’s happening</h1>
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
              <Link href={`/t/${tag.slug}`}>#{tag.slug}</Link>
            </li>
          ))}
        </ul>
      </nav>
    </>
  );
}
