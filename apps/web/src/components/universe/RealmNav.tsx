'use client';

import type { Realm } from '@yggdrasil/shared';
import Link from 'next/link';
import type { CSSProperties } from 'react';
import { SharedTreesButton } from '@/components/trees/SharedTrees';
import { MyTreesButton } from '@/components/trees/TreesDialog';
import { personalTreeHref, treeHref } from '@/lib/links';
import { useTree } from './TreeProvider';

/**
 * Moves between trees: "Now", which draws on every realm, one tree per
 * realm, the reader's own, and the ones shared with them. Marks the tree on screen, which is not always
 * the one the address names: a storyline opened from the Now tree stays on
 * the Now tree.
 */
export function RealmNav({ realms }: { realms: Realm[] }) {
  const tree = useTree();
  if (realms.length === 0) return null;

  return (
    <nav className="realm-nav" aria-label="Trees">
      <Link
        href="/"
        aria-current={tree && tree.realm === null && !tree.personal ? 'true' : undefined}
      >
        Now
      </Link>
      {realms.map((realm) => (
        <Link
          key={realm.slug}
          href={treeHref(realm.slug)}
          title={realm.about}
          aria-current={tree?.realm === realm.slug ? 'true' : undefined}
          style={{ '--realm': realm.color } as CSSProperties}
        >
          {realm.name}
        </Link>
      ))}
      <MyTreesButton current={tree?.personal?.sharedBy === null} />
      <SharedTreesButton current={typeof tree?.personal?.sharedBy === 'string'} />
    </nav>
  );
}

/** Back to the tree on screen, by name. */
export function TreeBackLink() {
  const tree = useTree();
  if (tree?.personal) {
    return (
      <Link href={personalTreeHref(tree.personal.id)} className="back">
        ← {tree.personal.title}
      </Link>
    );
  }
  const realm = tree?.realms.find((entry) => entry.slug === tree.realm);
  return (
    <Link href={treeHref(realm?.slug ?? null)} className="back">
      ← {realm ? realm.name : 'World tree'}
    </Link>
  );
}
