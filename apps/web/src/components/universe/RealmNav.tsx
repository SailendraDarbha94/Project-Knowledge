'use client';

import type { Realm } from '@yggdrasil/shared';
import Link from 'next/link';
import { useEffect, useRef, type CSSProperties } from 'react';
import { FollowingLink } from '@/components/follows/FollowingLink';
import { useFollows } from '@/components/follows/FollowsProvider';
import { SharedTreesButton } from '@/components/trees/SharedTrees';
import { MyTreesButton } from '@/components/trees/TreesDialog';
import { communityHref, personalTreeHref, treeHref } from '@/lib/links';
import { useListing, useTree } from './TreeProvider';

/**
 * Moves between trees: "Now", which draws on every realm, one tree per
 * realm, the ones people published, the reader's own, and the ones shared
 * with them. Marks the tree on screen, which is not always the one the
 * address names: a storyline opened from the Now tree stays on the Now tree.
 * Somebody who follows storylines finds the list of them here too.
 */
export function RealmNav({ realms }: { realms: Realm[] }) {
  const listing = useListing();
  const { listing: following, follows } = useFollows();
  // The link to what they follow is only there once the browser knows that they follow something.
  const linked = Boolean(follows?.items.length);
  const onScreen = useTree();
  const nav = useRef<HTMLElement>(null);
  // On a phone the row is wider than the screen; the one that is marked should be in view.
  useEffect(() => {
    const row = nav.current;
    const marked = row?.querySelector<HTMLElement>('[aria-current]');
    if (row && marked) {
      row.scrollLeft = marked.offsetLeft - (row.clientWidth - marked.offsetWidth) / 2;
    }
  }, [listing, following, linked, onScreen]);
  if (realms.length === 0) return null;
  // The list of published trees is about none of them, and neither is what the reader follows.
  const tree = listing || following ? null : onScreen;
  const personal = tree?.personal ?? null;

  return (
    <nav ref={nav} className="realm-nav" aria-label="Trees">
      <Link
        href="/"
        aria-current={tree && tree.realm === null && !personal ? 'true' : undefined}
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
      <Link
        href={communityHref()}
        title="Trees people made and chose to publish"
        aria-current={listing || personal?.published ? 'true' : undefined}
      >
        Community
      </Link>
      <FollowingLink />
      <MyTreesButton current={personal !== null && personal.sharedBy === null} />
      <SharedTreesButton
        current={personal !== null && personal.sharedBy !== null && !personal.published}
      />
    </nav>
  );
}

/** Back to the tree on screen, by name. */
export function TreeBackLink() {
  const tree = useTree();
  if (tree?.personal) {
    return (
      <Link href={personalTreeHref(tree.personal)} className="back">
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
