/**
 * The picture a chat or a social app puts beside a link to the site, so that
 * a link somebody sends shows the tree it leads to before it is opened.
 *
 * It is drawn on the server, which has no 3D scene to take a picture of:
 * the tree is laid out as the scene lays it out (`packages/tree`), looked at
 * from where the scene's camera stands for the same page, and its threads are
 * drawn as flat lines. The same storyline is in the same place as on the
 * page, without the scene's glow and motion.
 */
import type { TreeSnapshot } from '@yggdrasil/shared';
import {
  ambientLevel,
  describeView,
  FOV,
  GOLD,
  layoutTree,
  lighting,
  poseFor,
  ROOT_REST_LEVEL,
  TAN_HALF_FOV,
  type Focus,
  type PlacedNode,
} from '@yggdrasil/tree';
import { ImageResponse } from 'next/og';
import { PerspectiveCamera, Vector3, type Curve } from 'three';
import { formatDay } from '@/lib/format';

/** What link previews are sized for. */
export const CARD_SIZE = { width: 1200, height: 630 };
export const CARD_TYPE = 'image/png';

const { width: WIDTH, height: HEIGHT } = CARD_SIZE;
/** The tree takes this much of the height; the words under it take the rest. */
const SCENE = 492;

const INK = '#e9edf7';
const MUTE = '#97a2bb';
const VOID = '#02030a';

/** World units kept clear around a whole tree and around a storyline, for their names and captions. */
const ROOM = { tree: [3.4, 1.5], branch: [7.4, 0.7] } as const;
const CAPTION_WIDTH = 300;

/** A repeatable random stream (mulberry32): the same stars on every card. */
function random(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

interface Label {
  x: number;
  y: number;
  color: string;
  text: string;
  /** A second, quieter line: an entry's headline under its date. */
  more?: string;
  side: 'left' | 'right' | 'middle';
}

/** The tree as flat lines, and where its names go. */
function sketch(tree: TreeSnapshot, focus: Focus): { svg: string; labels: Label[] } {
  // The tree alone: the small trees of neighbouring realms, which its links into them call in,
  // would take half a card this size and say little on it.
  const layout = layoutTree({ ...tree, crossLinks: [] });
  const light = lighting(layout, focus);
  const ambient = ambientLevel(focus);
  const marked = focus.kind === 'node' ? layout.nodeById.get(focus.id) : undefined;
  // An entry is shown as a place on its storyline, and a tag by the storylines
  // it lights up on the whole tree: from as close as the page's camera goes to
  // either, a still picture would show a dot or a root and little else.
  const subject: Focus =
    focus.kind === 'node'
      ? light.focusSlug
        ? { kind: 'branch', slug: light.focusSlug }
        : { kind: 'tree' }
      : focus.kind === 'tag'
        ? { kind: 'tree' }
        : focus;
  const pose = poseFor(subject, layout, {
    width: WIDTH,
    height: SCENE,
    sidePanel: false,
    room: ROOM,
  });

  const camera = new PerspectiveCamera(FOV, WIDTH / SCENE, 0.1, 400);
  camera.position.copy(pose.position);
  camera.lookAt(pose.target);
  camera.updateMatrixWorld();
  const flat = new Vector3();
  /** Where a point of the tree lands on the card. Null behind the camera. */
  const place = (point: Vector3) => {
    flat.copy(point).project(camera);
    if (flat.z > 1) return null;
    return { x: (flat.x * 0.5 + 0.5) * WIDTH, y: (-flat.y * 0.5 + 0.5) * SCENE };
  };
  /** Pixels per world unit at a point: things further off are drawn smaller. */
  const scaleAt = (point: Vector3) =>
    SCENE / (2 * camera.position.distanceTo(point) * TAN_HALF_FOV);

  const pathOf = (curve: Curve<Vector3>, pieces: number, from = 0): string => {
    let path = '';
    let pen = 'M';
    for (let i = 0; i <= pieces; i++) {
      const at = place(curve.getPointAt(from + ((1 - from) * i) / pieces));
      if (!at) {
        pen = 'M';
        continue;
      }
      path += `${pen}${at.x.toFixed(1)} ${at.y.toFixed(1)}`;
      pen = 'L';
    }
    return path;
  };
  const stroke = (path: string, color: string, width: number, opacity: number) =>
    path
      ? `<path d="${path}" fill="none" stroke="${color}" stroke-width="${width.toFixed(2)}" stroke-opacity="${Math.min(opacity, 1).toFixed(2)}" stroke-linecap="round" stroke-linejoin="round"/>`
      : '';
  const dot = (x: number, y: number, r: number, color: string, opacity: number) =>
    `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${r.toFixed(1)}" fill="${color}" fill-opacity="${Math.min(opacity, 1).toFixed(2)}"/>`;

  /** Soft and wide, under everything: what the scene's glow does. */
  let glow = '';
  let lines = '';
  let dots = '';
  const labels: Label[] = [];

  for (const curve of layout.filaments) {
    lines += stroke(pathOf(curve, 16), GOLD, 1, 0.22 * ambient);
  }
  for (const root of layout.roots) {
    const level = light.root.get(root.tag.slug) ?? ROOT_REST_LEVEL;
    const path = pathOf(root.curve, 20);
    lines += stroke(path, '#d9a653', 1.6, 0.25 + 0.45 * level);
    if (level > 1) {
      glow += stroke(path, GOLD, 9, 0.7);
      const at = place(root.labelAt);
      if (at) {
        labels.push({ ...at, color: '#fff3d6', text: `#${root.tag.slug}`, side: 'middle' });
      }
    }
  }
  for (const link of layout.links) {
    const lit =
      Math.min(light.branch.get(link.fromSlug) ?? 1, light.branch.get(link.toSlug) ?? 1) >= 0.5;
    lines += stroke(pathOf(link.curve, 24), link.color, 1, lit ? 0.6 : 0.08);
  }

  // The dimmest first, so that what is open lies over what stepped back.
  const byLevel = [...layout.branches].sort(
    (a, b) => (light.branch.get(a.branch.slug) ?? 1) - (light.branch.get(b.branch.slug) ?? 1),
  );
  for (const placed of byLevel) {
    const { slug, color } = placed.branch;
    const level = light.branch.get(slug) ?? 1;
    const open = slug === light.focusSlug;
    const path = pathOf(placed.curve, placed.parentSlug ? 20 : 48);
    const width = Math.max(placed.radius * 2 * scaleAt(placed.tip) * 1.5, open ? 3 : 1.6);
    lines += stroke(path, color, width, 0.15 + 0.85 * level);
    if (level >= 0.5) glow += stroke(path, color, width * 4, 0.5 * level);

    for (const node of placed.nodes) {
      const at = place(node.position);
      if (!at) continue;
      const isMarked = node === marked;
      const r = Math.max(0.05 * scaleAt(node.position), open ? 4 : 2.2) * (isMarked ? 1.7 : 1);
      dots += dot(at.x, at.y, r, '#ffffff', 0.2 + 0.8 * level);
      if (level >= 0.5) glow += dot(at.x, at.y, r * (isMarked ? 4 : 2.6), color, 0.9 * level);
      if (isMarked) {
        dots += `<circle cx="${at.x.toFixed(1)}" cy="${at.y.toFixed(1)}" r="${(r * 2.4).toFixed(1)}" fill="none" stroke="${color}" stroke-width="2.5"/>`;
      }
    }

    // Names as the page has them: storylines at their tips on a whole tree,
    // entries beside their nodes on an open storyline.
    if (subject.kind === 'tree' && !placed.parentSlug && level >= 0.5) {
      const at = place(placed.labelAt);
      if (at) labels.push({ ...at, color, text: placed.branch.title, side: 'middle' });
    }
    if (open) {
      const captioned = (node: PlacedNode) => (marked ? node === marked : true);
      for (const node of placed.nodes.filter(captioned)) {
        const at = place(node.position);
        if (!at) continue;
        labels.push({
          ...at,
          color,
          text: `${node.isHead ? 'Now · ' : ''}${formatDay(node.node.occurredOn)}`,
          more: marked ? undefined : node.node.headline,
          side: node.age % 2 === 0 ? 'right' : 'left',
        });
      }
    }
  }

  // The point everything grows from.
  const base = place(new Vector3(0, 0, 0));
  if (base) {
    glow += dot(base.x, base.y, 0.5 * scaleAt(new Vector3(0, 0, 0)), GOLD, 0.45 * ambient);
    dots += dot(base.x, base.y, 4, '#fff3d6', ambient);
  }

  const next = random(20261226);
  let stars = '';
  for (let i = 0; i < 150; i++) {
    stars += dot(next() * WIDTH, next() * SCENE, 0.5 + next() * 1.1, '#ffffff', 0.15 + next() * 0.5);
  }

  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="${WIDTH}" height="${SCENE}" viewBox="0 0 ${WIDTH} ${SCENE}">` +
    '<defs>' +
    '<radialGradient id="gold" cx="50%" cy="82%" r="46%"><stop offset="0" stop-color="#ffcf7a" stop-opacity="0.12"/><stop offset="1" stop-color="#ffcf7a" stop-opacity="0"/></radialGradient>' +
    '<radialGradient id="violet" cx="18%" cy="20%" r="58%"><stop offset="0" stop-color="#4a287a" stop-opacity="0.34"/><stop offset="1" stop-color="#4a287a" stop-opacity="0"/></radialGradient>' +
    '<radialGradient id="teal" cx="82%" cy="30%" r="58%"><stop offset="0" stop-color="#0a5268" stop-opacity="0.28"/><stop offset="1" stop-color="#0a5268" stop-opacity="0"/></radialGradient>' +
    '<filter id="glow" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="9"/></filter>' +
    '</defs>' +
    `<rect width="${WIDTH}" height="${SCENE}" fill="${VOID}"/>` +
    ['gold', 'violet', 'teal']
      .map((id) => `<rect width="${WIDTH}" height="${SCENE}" fill="url(#${id})"/>`)
      .join('') +
    stars +
    `<g filter="url(#glow)">${glow}</g>` +
    lines +
    dots +
    '</svg>';
  return { svg, labels };
}

function Name({ label }: { label: Label }) {
  const { side, more } = label;
  if (!more && side === 'middle') {
    // A storyline's name, or a tag's, centred on its point.
    return (
      <div
        style={{
          position: 'absolute',
          left: label.x - 200,
          top: label.y - 11,
          width: 400,
          display: 'flex',
          justifyContent: 'center',
          fontSize: 15,
          letterSpacing: 2.2,
          // A storyline's name is set in capitals, as on the page; a tag is written as it is typed.
          textTransform: label.text.startsWith('#') ? 'none' : 'uppercase',
          color: label.color,
        }}
      >
        {label.text}
      </div>
    );
  }
  const right = side !== 'left';
  return (
    <div
      style={{
        position: 'absolute',
        left: right ? label.x + 20 : label.x - 20 - CAPTION_WIDTH,
        top: label.y - (more ? 26 : 12),
        width: CAPTION_WIDTH,
        display: 'flex',
        flexDirection: 'column',
        alignItems: right ? 'flex-start' : 'flex-end',
      }}
    >
      <div
        style={{
          display: 'flex',
          flexDirection: 'column',
          alignItems: right ? 'flex-start' : 'flex-end',
          padding: '5px 11px',
          backgroundColor: 'rgba(4, 6, 16, 0.72)',
          ...(right
            ? { borderLeft: `2px solid ${label.color}`, borderRadius: '0 9px 9px 0' }
            : { borderRight: `2px solid ${label.color}`, borderRadius: '9px 0 0 9px' }),
        }}
      >
        <div style={{ fontSize: 12, letterSpacing: 1.2, textTransform: 'uppercase', color: label.color }}>
          {label.text}
        </div>
        {more && (
          <div
            style={{
              display: 'block',
              marginTop: 2,
              fontSize: 15,
              lineHeight: 1.25,
              textAlign: right ? 'left' : 'right',
              color: INK,
              lineClamp: 2,
            }}
          >
            {more}
          </div>
        )}
      </div>
    </div>
  );
}

/**
 * The card for one view: `focus` on `tree`. `fallback` is the title to use
 * for what the tree does not draw.
 */
export function card(tree: TreeSnapshot, focus: Focus, fallback?: string): ImageResponse {
  const { svg, labels } = sketch(tree, focus);
  const words = describeView(tree, focus, fallback);
  const long = words.title.length > 64;

  return new ImageResponse(
    (
      <div
        style={{
          display: 'flex',
          flexDirection: 'column',
          width: WIDTH,
          height: HEIGHT,
          backgroundColor: VOID,
          color: INK,
        }}
      >
        <div style={{ display: 'flex', position: 'relative', width: WIDTH, height: SCENE }}>
          {/* Drawn as an image, so that its glow is blurred as one layer. */}
          {/* eslint-disable-next-line @next/next/no-img-element, jsx-a11y/alt-text */}
          <img
            src={`data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}`}
            width={WIDTH}
            height={SCENE}
          />
          {labels.map((label, index) => (
            <Name key={index} label={label} />
          ))}
        </div>
        <div
          style={{
            display: 'flex',
            flex: 1,
            alignItems: 'center',
            justifyContent: 'space-between',
            padding: '0 44px',
            borderTop: '1px solid rgba(255, 255, 255, 0.09)',
            backgroundColor: '#05070f',
          }}
        >
          <div style={{ display: 'flex', flexDirection: 'column', width: 790 }}>
            <div
              style={{
                display: 'block',
                fontSize: 16,
                letterSpacing: 2,
                textTransform: 'uppercase',
                color: MUTE,
                lineClamp: 1,
              }}
            >
              {words.detail}
            </div>
            <div
              style={{
                display: 'block',
                marginTop: 6,
                fontSize: long ? 29 : 38,
                lineHeight: 1.18,
                lineClamp: 2,
              }}
            >
              {words.title}
            </div>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end' }}>
            <div style={{ fontSize: 27, letterSpacing: 9, color: '#ffe7b8' }}>YGGDRASIL</div>
            <div style={{ marginTop: 6, fontSize: 15, letterSpacing: 1, color: MUTE }}>
              the tree of what’s happening
            </div>
          </div>
        </div>
      </div>
    ),
    CARD_SIZE,
  );
}
