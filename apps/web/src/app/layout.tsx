import type { Metadata, Viewport } from 'next';
import { Cinzel, Geist, Newsreader } from 'next/font/google';
import Link from 'next/link';
import { Universe } from '@/components/universe/Universe';
import { getTree } from '@/lib/api';
import './globals.css';

const geist = Geist({ variable: '--font-geist', subsets: ['latin'] });
const newsreader = Newsreader({ variable: '--font-newsreader', subsets: ['latin'] });
const cinzel = Cinzel({
  variable: '--font-cinzel',
  subsets: ['latin'],
  weight: ['600'],
});

export const metadata: Metadata = {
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
 * change underneath it. Pages render only the panels that float over it.
 */
export default async function RootLayout({ children }: LayoutProps<'/'>) {
  const tree = await getTree();

  return (
    <html
      lang="en"
      className={`${geist.variable} ${newsreader.variable} ${cinzel.variable} antialiased`}
    >
      <body>
        <Universe tree={tree} />
        <header className="hud">
          <Link href="/" className="wordmark">
            Yggdrasil
            <span>the tree of what’s happening</span>
          </Link>
          <span className="demo-badge">
            Demo data<span> · illustrative, not verified</span>
          </span>
        </header>
        <main>{children}</main>
      </body>
    </html>
  );
}
