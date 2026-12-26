import { getTree } from '@/lib/api';
import { card, CARD_SIZE, CARD_TYPE } from '@/lib/share/card';

export const alt = 'The storylines under one tag, lit up on the tree';
export const size = CARD_SIZE;
export const contentType = CARD_TYPE;

/** What a chat shows beside a link to a tag: the storylines it lights up on the Now tree. */
export default async function Image({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  return card(await getTree(), { kind: 'tag', slug });
}
