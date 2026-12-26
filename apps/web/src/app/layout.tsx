import type { Metadata, Viewport } from 'next';
import { Cinzel, Geist, Newsreader } from 'next/font/google';
import Link from 'next/link';
import { Suspense } from 'react';
import { AccountButton } from '@/components/account/AccountButton';
import { AccountProvider } from '@/components/account/AccountProvider';
import { FollowsProvider } from '@/components/follows/FollowsProvider';
import { GrowthNotice } from '@/components/follows/GrowthNotice';
import { SearchButton } from '@/components/search/Search';
import { ShareViewButton } from '@/components/share/ShareView';
import { TreeBehind } from '@/components/share/TreeBehind';
import { ShareNotice } from '@/components/trees/ShareNotice';
import { TreesProvider } from '@/components/trees/TreesProvider';
import { RealmNav } from '@/components/universe/RealmNav';
import { TreeProvider } from '@/components/universe/TreeProvider';
import { Universe } from '@/components/universe/Universe';
import { getTree } from '@/lib/api';
import './globals.css';
import './search.css';

const geist = Geist({ variable: '--font-geist', subsets: ['latin'] });
const newsreader = Newsreader({ variable: '--font-newsreader', subsets: ['latin'] });
const cinzel = Cinzel({
  variable: '--font-cinzel',
  subsets: ['latin'],
  weight: ['600'],
});

/** The site's own address, when it is set and reads as one. */
function siteUrl(): URL | undefined {
  const address = process.env.SITE_URL;
  if (!address) return undefined;
  return URL.canParse(address) ? new URL(address) : undefined;
}

export const metadata: Metadata = {
  // Where the site is, for the addresses of the pictures beside its links (`opengraph-image`).
  metadataBase: siteUrl(),
  title: {
    default: 'Yggdrasil — the tree of what’s happening',
    template: '%s · Yggdrasil',
  },
  description:
    'A living tree of world events: follow any storyline back through the moments and causes that shaped it.',
};

export const viewport: Viewport = {
  themeColor: '#02030a',
  colorScheme: 'dark',
};

/**
 * The 3D world lives here, above every route, so it stays mounted while pages
 * change underneath it. Pages render only the panels that float over it, and
 * name the tree that belongs behind them (`TreeAnchor`).
 */
export default async function RootLayout({ children }: LayoutProps<'/'>) {
  const tree = await getTree();
  // Readers are told what they are looking at for as long as any of it is unchecked.
  const notice = tree.provenance.includes('demo')
    ? { label: 'Demo data', detail: 'illustrative, not verified' }
    : tree.provenance.includes('ai_draft')
      ? tree.provenance.includes('reviewed')
        ? { label: 'Partly reviewed', detail: 'entries not marked reviewed are AI-drafted' }
        : { label: 'AI-drafted', detail: 'not yet reviewed by people' }
      : null;

  return (
    <html
      lang="en"
      className={`${geist.variable} ${newsreader.variable} ${cinzel.variable} antialiased`}
    >
      <body>
        {/* Who is signed in is found out in the browser, so this HTML stays the same for everyone and cacheable. */}
        <AccountProvider>
          {/* The reader's own trees, fetched in the browser like the account itself. */}
          <TreesProvider>
            {/* The storylines they follow, fetched the same way. */}
            <FollowsProvider>
            <TreeProvider>
              {/* Inside the account provider: the tree is drawn the way the signed-in reader prefers. */}
              <Universe />
              <header className="hud">
                <Link href="/" className="wordmark">
                  Yggdrasil
                  <span>the tree of what’s happening</span>
                </Link>
                <RealmNav realms={tree.realms} />
                <div className="hud__side">
                  {notice && (
                    <span className="demo-badge">
                      {notice.label}
                      <span> · {notice.detail}</span>
                    </span>
                  )}
                  {/* The buttons keep one line on a phone, where the rest of this column stacks. */}
                  <div className="hud__buttons">
                    <SearchButton />
                    {/* Like the notice below, it asks which page is open. */}
                    <Suspense fallback={null}>
                      <ShareViewButton />
                    </Suspense>
                    <AccountButton />
                  </div>
                </div>
              </header>
              {/* It asks which page is open, which is not known while a page is prerendered. */}
              <Suspense fallback={null}>
                <ShareNotice />
                <GrowthNotice />
                {/* The tree a shared link asks to see behind the page. */}
                <TreeBehind />
              </Suspense>
              <main>{children}</main>
            </TreeProvider>
            </FollowsProvider>
          </TreesProvider>
        </AccountProvider>
      </body>
    </html>
  );
}
