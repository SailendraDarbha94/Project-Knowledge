import { connection } from 'next/server';
import { getTree } from '@/lib/api';
import { card, CARD_SIZE, CARD_TYPE } from '@/lib/share/card';

export const alt = 'The Now tree: the storylines that moved most recently, drawn as threads of one tree';
export const size = CARD_SIZE;
export const contentType = CARD_TYPE;

/**
 * What a chat shows beside a link to the site. Pages with a tree, a storyline,
 * an entry or a tag of their own draw their own; every other page has this one.
 */
export default async function Image() {
  // Drawn when it is asked for, like the cards of the other pages, and not once when the site is
  // built: the Now tree moves on, and a card this size does not come through a build in one piece.
  await connection();
  return card(await getTree(), { kind: 'tree' });
}
