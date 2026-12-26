import type { SharedView } from '@yggdrasil/tree';
import Constants from 'expo-constants';
import { useEffect, useRef } from 'react';
import { Linking } from 'react-native';
import { getBranch, getNode } from '../api';
import { asksNothing, sharedFrom, siteUrlFrom } from './links';

/**
 * Where the website is: `EXPO_PUBLIC_SITE_URL` when set, which a published
 * app must. The links the app hands out open there.
 */
export function siteUrl(): string {
  return siteUrlFrom(process.env.EXPO_PUBLIC_SITE_URL, Constants.expoConfig?.hostUri);
}

/**
 * A link to a public storyline or entry need not say which tree it stands
 * on: that is its own realm's, which the API knows.
 */
async function withItsTree(view: SharedView): Promise<SharedView> {
  const { focus } = view;
  if (view.tree || (focus.kind !== 'branch' && focus.kind !== 'node')) return view;
  const realm =
    focus.kind === 'branch'
      ? (await getBranch(focus.slug, 1))?.realm
      : (await getNode(focus.id))?.branch.realm;
  return realm ? { ...view, tree: { kind: 'realm', realm } } : view;
}

/**
 * Hears the links the app is opened with, at its start and while it runs, and
 * hands `open` what each asks for. One whose tree could not be found out
 * comes without a tree.
 */
export function useSharedLinks(open: (view: SharedView) => void): void {
  const latest = useRef(open);
  latest.current = open;

  useEffect(() => {
    let mounted = true;
    const take = (link: string | null | undefined) => {
      const view = link ? sharedFrom(link) : null;
      if (!view || asksNothing(view)) return;
      void withItsTree(view)
        // Unreachable, or gone: what is open says so itself once it is opened.
        .catch(() => view)
        .then((found) => {
          if (mounted) latest.current(found);
        });
    };
    void Linking.getInitialURL().then(take, () => undefined);
    const subscription = Linking.addEventListener('url', ({ url }) => take(url));
    return () => {
      mounted = false;
      subscription.remove();
    };
  }, []);
}
