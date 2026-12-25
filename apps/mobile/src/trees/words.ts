import { formatCount } from '../format';

/* Counts, in words. A number stays on one line with what it counts. */
export const storylinesWord = (count: number) =>
  `${count}\u00a0${count === 1 ? 'storyline' : 'storylines'}`;

export const entriesWord = (count: number) => `${count}\u00a0${count === 1 ? 'entry' : 'entries'}`;

export const peopleWord = (count: number) => `${count}\u00a0${count === 1 ? 'person' : 'people'}`;

export const likesWord = (count: number) =>
  `${formatCount(count)}\u00a0${count === 1 ? 'like' : 'likes'}`;

export const commentsWord = (count: number) =>
  `${formatCount(count)}\u00a0${count === 1 ? 'comment' : 'comments'}`;
