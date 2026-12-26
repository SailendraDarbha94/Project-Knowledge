import type { ByHand } from '@yggdrasil/tree';

/**
 * What the 3D scene lets the rest of the page ask of it, for sharing a view.
 * The scene is drawn inside a canvas with a world of its own, and the button
 * that shares it stands in the header, so the two meet here. There is one
 * scene on the page.
 */
interface Asked {
  /** How far the reader has moved the camera by hand from where it stands by itself. */
  byHand(): ByHand | null;
  /**
   * Draws a frame and returns the canvas it is on. The picture stays on the
   * canvas only until the browser next paints, so it must be copied at once.
   */
  frame(): HTMLCanvasElement | null;
}

const answers: Partial<Asked> = {};

/** Called by the scene, with the way to answer. Returns the way to take it back. */
export function answer<Name extends keyof Asked>(name: Name, how: Asked[Name]): () => void {
  answers[name] = how;
  return () => {
    if (answers[name] === how) delete answers[name];
  };
}

/** Null from either while no scene is on the page. */
export const scene: Asked = {
  byHand: () => answers.byHand?.() ?? null,
  frame: () => answers.frame?.() ?? null,
};
