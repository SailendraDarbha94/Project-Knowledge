import { Platform } from 'react-native';

/** The website's palette (see `globals.css` in the web app), so the two feel like one product. */
export const colors = {
  void: '#02030a',
  ink: '#e9edf7',
  mute: '#97a2bb',
  gold: '#ffcf7a',
  line: 'rgba(255, 255, 255, 0.09)',
  glass: 'rgba(255, 255, 255, 0.045)',
  /** Behind a panel: the scene shows through a little, as it does on the website. */
  panel: 'rgba(7, 9, 20, 0.93)',
  /** Behind a screen that covers the tree altogether. */
  night: '#070914',
  /** Something went wrong, or an action that removes something. */
  danger: '#ff9b8f',
  /** Something went right. */
  ok: '#8fe0b4',
} as const;

/** Headlines are set in a serif, as on the website. These are the faces each phone ships with. */
export const fonts = {
  serif: Platform.select({ ios: 'Georgia', android: 'serif', default: 'Georgia, serif' }),
} as const;
