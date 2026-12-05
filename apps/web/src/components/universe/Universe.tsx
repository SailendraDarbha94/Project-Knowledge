'use client';

import dynamic from 'next/dynamic';
import { useTree } from './TreeProvider';

// three.js is the heaviest thing on the page. Loading it apart from the page
// shell lets the HTML paint first; the CSS backdrop holds the frame meanwhile.
const Scene = dynamic(() => import('./Scene'), { ssr: false });

/** The 3D world, drawing whichever tree the page on screen has named. */
export function Universe() {
  const tree = useTree();
  return <div className="universe">{tree && <Scene tree={tree} />}</div>;
}
