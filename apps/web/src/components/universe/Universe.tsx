'use client';

import type { TreeSnapshot } from '@yggdrasil/shared';
import dynamic from 'next/dynamic';

// three.js is the heaviest thing on the page. Loading it apart from the page
// shell lets the HTML paint first; the CSS backdrop holds the frame meanwhile.
const Scene = dynamic(() => import('./Scene'), { ssr: false });

export function Universe({ tree }: { tree: TreeSnapshot }) {
  return (
    <div className="universe">
      <Scene tree={tree} />
    </div>
  );
}
