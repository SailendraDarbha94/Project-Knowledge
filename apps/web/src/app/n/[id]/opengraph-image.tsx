import { getNode, getTree, getTreeOf } from '@/lib/api';
import { card, CARD_SIZE, CARD_TYPE } from '@/lib/share/card';

export const alt = 'An entry, marked on the thread of its storyline';
export const size = CARD_SIZE;
export const contentType = CARD_TYPE;

/** What a chat shows beside a link to an entry: its place on its storyline's thread. */
export default async function Image({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const node = await getNode(id);
  if (!node) return card(await getTree(), { kind: 'tree' });
  return card(
    await getTreeOf(node.branch.realm),
    { kind: 'node', id: node.id, slug: node.branch.slug },
    node.headline,
  );
}
