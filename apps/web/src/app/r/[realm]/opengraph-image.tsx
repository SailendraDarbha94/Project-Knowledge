import { realmSlugSchema } from '@yggdrasil/shared';
import { getRealmTree, getTree } from '@/lib/api';
import { card, CARD_SIZE, CARD_TYPE } from '@/lib/share/card';

export const alt = 'One realm’s storylines, drawn as threads of one tree';
export const size = CARD_SIZE;
export const contentType = CARD_TYPE;

/** What a chat shows beside a link to a realm's tree. */
export default async function Image({ params }: { params: Promise<{ realm: string }> }) {
  const realm = realmSlugSchema.safeParse((await params).realm);
  const tree = (realm.success ? await getRealmTree(realm.data) : null) ?? (await getTree());
  return card(tree, { kind: 'tree' });
}
