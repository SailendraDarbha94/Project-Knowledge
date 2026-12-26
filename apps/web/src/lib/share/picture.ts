/**
 * A picture of the tree as it stands on screen: the 3D scene, the names and
 * captions laid over it, and a line that says what it shows and where to find
 * it. Drawn in the browser, from what is on the page, so it is the view the
 * reader has and not an imitation of it.
 */
import type { ViewWords } from '@yggdrasil/tree';

export interface PictureOf {
  words: ViewWords;
  /** The address printed on the picture, without `https://`. */
  address: string;
}

const INK = '#e9edf7';
const MUTE = '#97a2bb';
const VOID = '#02030a';

interface Faces {
  serif: string;
  display: string;
  sans: string;
}

/** The site's typefaces, as the page loaded them (see `layout.tsx`). */
function faces(): Faces {
  const style = getComputedStyle(document.documentElement);
  const face = (name: string, fallback: string) => {
    const loaded = style.getPropertyValue(name).trim();
    return loaded ? `${loaded}, ${fallback}` : fallback;
  };
  return {
    serif: face('--font-newsreader', 'Georgia, serif'),
    display: face('--font-cinzel', 'Georgia, serif'),
    sans: face('--font-geist', 'system-ui, sans-serif'),
  };
}

/** The part of the canvas that goes into the picture, in CSS pixels from the canvas's corner. */
interface Crop {
  x: number;
  y: number;
  width: number;
  height: number;
}

function cropOf(box: DOMRect): Crop {
  let left = 0;
  // On a wide screen a storyline's panel stands beside the scene, and the
  // camera keeps the thread clear of it. Nothing is behind the panel to show.
  for (const panel of document.querySelectorAll('.branch-panel')) {
    const rect = panel.getBoundingClientRect();
    const beside = rect.height > box.height * 0.5 && rect.right < box.left + box.width * 0.5;
    if (rect.width > 0 && beside) left = Math.max(left, rect.right - box.left + 14);
  }
  return { x: left, y: 0, width: box.width - left, height: box.height };
}

function roundedRect(
  ctx: CanvasRenderingContext2D,
  { left, top, width, height }: DOMRect,
  radii: number | [number, number, number, number],
) {
  ctx.beginPath();
  ctx.roundRect(left, top, width, height, radii);
}

/** What stands behind a label's words: a caption's shaded box, a tag's pill. */
function drawBox(ctx: CanvasRenderingContext2D, label: HTMLElement, rect: DOMRect) {
  const style = getComputedStyle(label);
  if (label.classList.contains('node-label')) {
    const right = label.classList.contains('node-label--right');
    const shade = ctx.createLinearGradient(rect.left, 0, rect.right, 0);
    shade.addColorStop(right ? 0 : 1, 'rgba(4, 6, 16, 0.82)');
    shade.addColorStop(right ? 1 : 0, 'rgba(4, 6, 16, 0.4)');
    ctx.fillStyle = shade;
    roundedRect(ctx, rect, right ? [0, 9, 9, 0] : [9, 0, 0, 9]);
    ctx.fill();
    // The edge toward the node is in the storyline's colour.
    ctx.fillStyle = right ? style.borderLeftColor : style.borderRightColor;
    ctx.fillRect(right ? rect.left : rect.right - 2, rect.top, 2, rect.height);
  } else if (label.classList.contains('tag-label')) {
    roundedRect(ctx, rect, rect.height / 2);
    ctx.fillStyle = style.backgroundColor;
    ctx.fill();
    ctx.strokeStyle = style.borderTopColor;
    ctx.lineWidth = 1;
    ctx.stroke();
  }
}

/**
 * Draws a label's words where the browser put them, a word at a time. Asking
 * the browser where each word stands keeps line breaks and alignment as they
 * are on the page, with nothing worked out twice.
 */
function drawWords(ctx: CanvasRenderingContext2D, label: HTMLElement, scale: number) {
  const walker = document.createTreeWalker(label, NodeFilter.SHOW_TEXT);
  const range = document.createRange();
  // A storyline's name has no box behind it, only a shadow to stand out from the threads.
  const bare = label.classList.contains('branch-label');
  ctx.shadowColor = bare ? 'rgba(0, 0, 0, 0.9)' : 'transparent';
  ctx.shadowBlur = bare ? 4 * scale : 0;
  ctx.textBaseline = 'alphabetic';
  ctx.textAlign = 'left';

  while (walker.nextNode()) {
    const text = walker.currentNode as Text;
    const parent = text.parentElement;
    if (!parent) continue;
    const style = getComputedStyle(parent);
    ctx.font = `${style.fontStyle} ${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
    ctx.fillStyle = style.color;
    ctx.letterSpacing = style.letterSpacing === 'normal' ? '0px' : style.letterSpacing;
    const upper = style.textTransform === 'uppercase';
    // A line of text is as tall as its typeface, with the letters standing this far below its top.
    const { fontBoundingBoxAscent: ascent } = ctx.measureText('Hg');
    for (const word of text.data.matchAll(/\S+/g)) {
      range.setStart(text, word.index);
      range.setEnd(text, word.index + word[0].length);
      const [place] = range.getClientRects();
      if (!place) continue;
      ctx.fillText(upper ? word[0].toUpperCase() : word[0], place.left, place.top + ascent);
    }
  }
  ctx.shadowColor = 'transparent';
  ctx.shadowBlur = 0;
  ctx.letterSpacing = '0px';
}

/** The names and captions over the scene, as they stand now. `ctx` draws in page coordinates. */
function drawLabels(ctx: CanvasRenderingContext2D, scale: number) {
  const labels = document.querySelectorAll<HTMLElement>(
    '.universe .label-layer :is(.node-label, .branch-label, .tag-label, .realm-label)',
  );
  for (const label of labels) {
    const style = getComputedStyle(label);
    // On the page a name waits out of sight until its thread or root is
    // pointed at. Nobody can point at a picture, so there the names are out:
    // all but those of what has stepped back behind what is open, and the
    // captions of events on neighbouring trees, which would crowd each other.
    const waiting =
      label.matches('[data-hidden]') &&
      !label.matches(
        '.branch-label[data-faint], .tag-label[data-state="faint"], .far-label, .realm-label',
      );
    const opacity = waiting ? 1 : Number(style.opacity);
    if (style.visibility === 'hidden' || !(opacity > 0.05)) continue;
    const rect = label.getBoundingClientRect();
    if (rect.width === 0) continue;
    ctx.globalAlpha = opacity;
    drawBox(ctx, label, rect);
    drawWords(ctx, label, scale);
  }
  ctx.globalAlpha = 1;
}

/** `text` cut short with an ellipsis, if it must be, to fit `width`. */
function fitted(ctx: CanvasRenderingContext2D, text: string, width: number): string {
  if (ctx.measureText(text).width <= width) return text;
  let cut = text;
  while (cut.length > 1 && ctx.measureText(`${cut}…`).width > width) {
    cut = cut.slice(0, -1).trimEnd();
  }
  return `${cut}…`;
}

/** `text` broken into at most `most` lines of `width`, the last cut short if there is more. */
function wrapped(
  ctx: CanvasRenderingContext2D,
  text: string,
  width: number,
  most: number,
): string[] {
  const lines: string[] = [];
  let line = '';
  const words = text.split(/\s+/).filter(Boolean);
  for (let i = 0; i < words.length; i++) {
    const longer = line ? `${line} ${words[i]}` : words[i];
    if (!line || ctx.measureText(longer).width <= width) {
      line = longer;
      continue;
    }
    if (lines.length === most - 1) {
      return [...lines, fitted(ctx, [line, ...words.slice(i)].join(' '), width)];
    }
    lines.push(line);
    line = words[i];
  }
  return [...lines, fitted(ctx, line, width)];
}

/** What the line under the scene says, measured and ready to draw. */
interface Caption {
  height: number;
  draw(ctx: CanvasRenderingContext2D, top: number): void;
}

/** Under the scene: what the picture shows, and where to find it. */
function captionFor(
  measure: CanvasRenderingContext2D,
  width: number,
  { words, address }: PictureOf,
  face: Faces,
): Caption {
  const narrow = width < 620;
  const pad = narrow ? 16 : 24;
  const titleSize = narrow ? 20 : 26;
  const titleLine = Math.round(titleSize * 1.2);
  const titleFont = `500 ${titleSize}px ${face.serif}`;
  // On a wide picture the name of the site stands to the right of the words.
  const markRoom = narrow ? 0 : 250;
  const spacing = narrow ? 3.9 : 4.5;

  measure.font = titleFont;
  const title = wrapped(measure, words.title, width - 2 * pad - markRoom, 2);
  const height = pad + 12 + title.length * titleLine + (narrow ? 32 : 4) + pad;

  return {
    height,
    draw(ctx, top) {
      ctx.fillStyle = '#05070f';
      ctx.fillRect(0, top, width, height);
      ctx.fillStyle = 'rgba(255, 255, 255, 0.09)';
      ctx.fillRect(0, top, width, 1);

      ctx.textBaseline = 'alphabetic';
      ctx.textAlign = 'left';
      let y = top + pad + 10;
      ctx.font = `500 11px ${face.sans}`;
      ctx.letterSpacing = '1.3px';
      ctx.fillStyle = MUTE;
      ctx.fillText(fitted(ctx, words.detail.toUpperCase(), width - 2 * pad - markRoom), pad, y);
      ctx.letterSpacing = '0px';

      ctx.font = titleFont;
      ctx.fillStyle = INK;
      for (const line of title) {
        y += titleLine;
        ctx.fillText(line, pad, y);
      }

      // The name of the site and the address: under the words on a narrow
      // picture, to their right on a wide one.
      const markY = narrow ? y + 28 : top + height - pad - 19;
      ctx.font = `600 ${narrow ? 13 : 15}px ${face.display}`;
      ctx.letterSpacing = `${spacing}px`;
      const name = 'YGGDRASIL';
      // The spacing leaves a gap after the last letter too, which is no part of the word.
      const nameWidth = ctx.measureText(name).width - spacing;
      ctx.fillStyle = '#ffe7b8';
      ctx.shadowColor = 'rgba(255, 207, 122, 0.55)';
      ctx.shadowBlur = 14;
      ctx.fillText(name, narrow ? pad : width - pad - nameWidth, markY);
      ctx.shadowColor = 'transparent';
      ctx.shadowBlur = 0;
      ctx.letterSpacing = '0px';

      ctx.font = `400 11px ${face.sans}`;
      ctx.fillStyle = MUTE;
      if (narrow) {
        const left = pad + nameWidth + 14;
        ctx.fillText(fitted(ctx, address, width - pad - left), left, markY);
      } else {
        ctx.textAlign = 'right';
        ctx.fillText(fitted(ctx, address, markRoom - 10), width - pad, markY + 18);
        ctx.textAlign = 'left';
      }
    },
  };
}

/**
 * The picture, on a canvas of its own: the scene with its names, and the
 * caption under it. `frame` must have been drawn on in this same turn of the
 * browser: see `Snapshot`.
 */
function compose(frame: HTMLCanvasElement, of: PictureOf, face: Faces): HTMLCanvasElement | null {
  const box = frame.getBoundingClientRect();
  if (box.width === 0 || box.height === 0) return null;
  const scale = frame.width / box.width;
  const crop = cropOf(box);
  const picture = document.createElement('canvas');
  const ctx = picture.getContext('2d');
  if (!ctx) return null;
  const caption = captionFor(ctx, crop.width, of, face);
  // Sizing a canvas clears it, and what was set on it: nothing is drawn before this.
  picture.width = Math.round(crop.width * scale);
  picture.height = Math.round((crop.height + caption.height) * scale);

  ctx.fillStyle = VOID;
  ctx.fillRect(0, 0, picture.width, picture.height);
  ctx.drawImage(
    frame,
    crop.x * scale,
    crop.y * scale,
    crop.width * scale,
    crop.height * scale,
    0,
    0,
    Math.round(crop.width * scale),
    Math.round(crop.height * scale),
  );

  // From here on in CSS pixels, so everything is the size it is on the page.
  ctx.scale(scale, scale);
  ctx.save();
  // A name that runs past the foot of the scene must not run into the caption.
  ctx.beginPath();
  ctx.rect(0, 0, crop.width, crop.height);
  ctx.clip();
  ctx.translate(-(box.left + crop.x), -(box.top + crop.y));
  drawLabels(ctx, scale);
  ctx.restore();
  caption.draw(ctx, crop.height);
  return picture;
}

/**
 * Takes the picture. `draw` has the scene draw a frame and returns its
 * canvas. Resolves to null when there is no scene to take one of, or the
 * browser will not hand the picture over.
 */
export async function takePicture(
  draw: () => HTMLCanvasElement | null,
  of: PictureOf,
): Promise<Blob | null> {
  const face = faces();
  // A typeface the page has not used yet is only fetched when asked for.
  const words = `${of.words.title} ${of.words.detail} YGGDRASIL`;
  await Promise.all(
    [`500 26px ${face.serif}`, `600 15px ${face.display}`, `500 11px ${face.sans}`].map((font) =>
      document.fonts.load(font, words).catch(() => []),
    ),
  );
  // No waiting between the frame being drawn and its being copied.
  const frame = draw();
  const picture = frame && compose(frame, of, face);
  if (!picture) return null;
  return new Promise((resolve) => picture.toBlob(resolve, 'image/png'));
}

/** A file name for the picture, from what it shows. */
export function pictureName(title: string): string {
  const slug = title
    .normalize('NFKD')
    .replace(/[^\w\s-]/g, '')
    .trim()
    .toLowerCase()
    .replace(/[\s_]+/g, '-')
    .slice(0, 60)
    .replace(/-+$/, '');
  return `yggdrasil${slug ? `-${slug}` : ''}.png`;
}
