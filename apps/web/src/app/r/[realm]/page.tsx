import { REALMS, realmSlugSchema } from '@yggdrasil/shared';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { Suspense } from 'react';
import { TreeIndex } from '@/components/TreeIndex';
import { TreeAnchor } from '@/components/universe/TreeProvider';
import { getRealmTree } from '@/lib/api';

type Props = PageProps<'/r/[realm]'>;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const realm = realmSlugSchema.safeParse((await params).realm);
  return realm.success
    ? { title: REALMS[realm.data].name, description: REALMS[realm.data].about }
    : {};
}

/** One realm's own tree. */
export default function RealmPage({ params }: Props) {
  return (
    <Suspense fallback={null}>
      <RealmTree params={params} />
    </Suspense>
  );
}

async function RealmTree({ params }: Pick<Props, 'params'>) {
  const realm = realmSlugSchema.safeParse((await params).realm);
  const tree = realm.success ? await getRealmTree(realm.data) : null;
  if (!realm.success || !tree) notFound();
  const { name, about } = REALMS[realm.data];

  return (
    <>
      <TreeAnchor tree={tree} />
      <p className="hint">
        <strong>{name}</strong> · {about}
        {tree.crossLinks.length > 0
          ? ' · a thread that leaves the tree leads to a linked event in another realm'
          : tree.crossings.length > 0 && ' · a ring marks a link into another realm'}
      </p>
      <TreeIndex tree={tree} heading={`${name} — ${about}`} />
    </>
  );
}
