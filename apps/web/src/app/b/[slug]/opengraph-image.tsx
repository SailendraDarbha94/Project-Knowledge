import { getBranch, getTree, getTreeOf } from '@/lib/api';
import { card, CARD_SIZE, CARD_TYPE } from '@/lib/share/card';

export const alt = 'A storyline and its entries, drawn as one thread of the tree';
export const size = CARD_SIZE;
export const contentType = CARD_TYPE;

/** What a chat shows beside a link to a storyline: its thread on its realm's tree. */
export default async function Image({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const branch = await getBranch(slug);
  if (!branch) return card(await getTree(), { kind: 'tree' });
  return card(await getTreeOf(branch.realm), { kind: 'branch', slug: branch.slug }, branch.title);
}
