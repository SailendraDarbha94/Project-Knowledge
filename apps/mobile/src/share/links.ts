/**
 * The links the app hands out and takes in.
 *
 * What it hands out are the website's own addresses (`sharePath` in
 * `packages/tree`), so whoever gets one can open it without the app. What it
 * takes in is the same address in any of the forms it can arrive in: the
 * website's, the app's own (`yggdrasil://b/energy-transition`), or the one
 * Expo Go opens a project with while the app is being developed
 * (`exp://192.168.1.5:8081/--/b/energy-transition`).
 *
 * Nothing here needs a phone, so all of it is tested.
 */
import {
  isTreeView,
  queryOf,
  readShared,
  type SharedView,
  type ViewWords,
} from '@yggdrasil/tree';

/** What the app's own links start with. `app.json` registers it with the phone. */
export const SCHEME = 'yggdrasil';

/** The port the website is on while it is being developed (`pnpm dev`). */
const SITE_PORT = 3000;

/**
 * Where the website is, for the links the app hands out. `configured` wins
 * when set. Without it the app is being developed, and the website runs on
 * the computer the app loaded its code from (`devHost`, as `host:port`).
 */
export function siteUrlFrom(configured: string | undefined, devHost: string | undefined): string {
  if (configured) return configured.replace(/\/+$/, '');
  const host = devHost ? devHost.split(':')[0] : 'localhost';
  return `http://${host}:${SITE_PORT}`;
}

/** The address after the site's own that a link carries, and its query. Null for a link of another kind. */
export function pathOf(link: string): { pathname: string; search: string } | null {
  const match = /^([a-z][a-z0-9+.-]*):\/\/([^?#]*)(?:\?([^#]*))?/i.exec(link.trim());
  if (!match) return null;
  const scheme = match[1].toLowerCase();
  const rest = match[2];
  let pathname: string;
  if (scheme === 'http' || scheme === 'https') {
    const slash = rest.indexOf('/');
    pathname = slash < 0 ? '/' : rest.slice(slash);
  } else if (scheme === 'exp' || scheme === 'exps') {
    // Expo Go keeps the project's own address first, and what to open after `/--/`.
    const marker = rest.indexOf('/--/');
    pathname = marker < 0 ? '/' : rest.slice(marker + 3);
  } else if (scheme === SCHEME) {
    // No site to name: what would be the host is the first part of the address.
    pathname = `/${rest.replace(/^\/+/, '')}`;
  } else {
    return null;
  }
  return { pathname, search: match[3] ?? '' };
}

/** What a link asks the app to show. Null when it is not a link to a view of a tree. */
export function sharedFrom(link: string): SharedView | null {
  const at = pathOf(link);
  if (!at || !isTreeView(at.pathname)) return null;
  return readShared(at.pathname, queryOf(at.search));
}

/**
 * Whether a link asks for no more than the app shows when it opens: the Now
 * tree, as it stands by itself. The address the app itself was started from
 * is such a one.
 */
export function asksNothing(view: SharedView): boolean {
  return view.focus.kind === 'tree' && view.tree?.kind === 'now' && view.byHand === null;
}

/**
 * What to hand to the phone's share sheet. An iPhone takes the link by itself
 * and shows where it goes; Android has only the message to put it in.
 */
export function shareContent(
  words: ViewWords,
  link: string,
  os: string,
): { message: string; url?: string; title?: string } {
  const title = `${words.title} · Yggdrasil`;
  return os === 'android'
    ? { message: `${title}\n${link}`, title }
    : { message: title, url: link, title };
}
