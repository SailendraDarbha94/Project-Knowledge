import type { ByHand } from '@yggdrasil/tree';

/**
 * Where the Share button asks how the reader has turned and zoomed the tree.
 * The camera answers from inside the canvas (`scene/CameraRig`), which the
 * button is not part of. There is one scene, so one place to ask.
 */
export const camera: { byHand: (() => ByHand | null) | null } = { byHand: null };
