import { TreeIndex } from '@/components/TreeIndex';
import { TreeAnchor } from '@/components/universe/TreeProvider';
import { getTree } from '@/lib/api';

/** The "Now" tree: the most recently active storylines of every realm. */
export default async function HomePage() {
  const tree = await getTree();

  return (
    <>
      <TreeAnchor tree={tree} />
      <p className="hint">
        Every thread is a story unfolding · every light a moment · every root a tag
        <span className="hint__hover"> · point at one to see its name</span>
        <span className="hint__touch"> · tap one to open it</span>
      </p>
      <TreeIndex tree={tree} heading="Yggdrasil — the tree of what’s happening" />
    </>
  );
}
