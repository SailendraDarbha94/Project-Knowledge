import { getCommunityTree, getTree } from '@/lib/api';
import { card, CARD_SIZE, CARD_TYPE } from '@/lib/share/card';

export const alt = 'A tree somebody put together and published, with its storylines as threads';
export const size = CARD_SIZE;
export const contentType = CARD_TYPE;

/**
 * What a chat shows beside a link to a published tree, or to anything written
 * on it. A tree that was taken back shows the Now tree, as its page does.
 */
export default async function Image({ params }: { params: Promise<{ treeId: string }> }) {
  const { treeId } = await params;
  const published = await getCommunityTree(treeId).catch(() => null);
  return card(published?.tree ?? (await getTree()), { kind: 'tree' });
}
