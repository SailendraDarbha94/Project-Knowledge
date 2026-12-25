import { NODE_LIMITS } from '@yggdrasil/shared';
import { describe, expect, it } from 'vitest';
import { ApiError } from '../src/account/messages';
import { draftOf, newInfoFrom, nodeEditFrom, type PointDraft } from '../src/proposals/drafts';
import { explainRefusal } from '../src/proposals/messages';

const point = (change: Partial<PointDraft> = {}): PointDraft => ({
  date: '2026-12-01',
  text: 'A new and sourced development.',
  sourceUrl: 'https://example.org/report',
  ...change,
});

describe('“Add new info”', () => {
  const draft = { kind: 'add_to_head' as const, headline: '', occurredOn: '2026-12-01' };

  it('sends points for the newest entry, tidied', () => {
    expect(
      newInfoFrom({
        ...draft,
        // Left over from having looked at the other kind: not part of this one.
        headline: 'Something else',
        points: [point({ text: '  Trimmed. ', sourceUrl: ' https://example.org/report ' })],
      }),
    ).toEqual({ kind: 'add_to_head', points: [point({ text: 'Trimmed.' })] });
  });

  it('sends a new development with its headline and day', () => {
    expect(
      newInfoFrom({ ...draft, kind: 'new_node', headline: ' Next step ', points: [point()] }),
    ).toEqual({
      kind: 'new_node',
      headline: 'Next step',
      occurredOn: '2026-12-01',
      points: [point()],
    });
  });

  it('says what is missing', () => {
    const send = (points: PointDraft[]) => () => newInfoFrom({ ...draft, points });
    expect(send([point(), point({ text: '  ' })])).toThrow('Every point needs some text.');
    expect(send([point({ date: '' })])).toThrow('Every point needs a date.');
    for (const sourceUrl of ['', 'example.org/report', 'https://', 'ftp://example.org/file']) {
      expect(send([point({ sourceUrl })])).toThrow(/Every point needs a source/);
    }
    expect(() => newInfoFrom({ ...draft, kind: 'new_node', points: [point()] })).toThrow(
      /a headline and a date/,
    );
    expect(send([point({ text: 'x'.repeat(NODE_LIMITS.pointChars + 1) })])).toThrow(
      /not filled in correctly/,
    );
  });
});

describe('“Suggest edit”', () => {
  it('sends corrections in the entry’s order, then what is added', () => {
    const change = nodeEditFrom({
      changes: new Map([
        [2, point({ text: 'Third.' })],
        [0, point({ text: 'First.' })],
      ]),
      added: [point({ text: 'New.' })],
      reason: ' Wrong date ',
    });
    expect(change).toEqual({
      kind: 'edit_node',
      reason: 'Wrong date',
      edits: [
        { op: 'change', index: 0, point: point({ text: 'First.' }) },
        { op: 'change', index: 2, point: point({ text: 'Third.' }) },
        { op: 'add', point: point({ text: 'New.' }) },
      ],
    });
  });

  it('starts a correction from the published point, with gaps where it has none', () => {
    expect(draftOf({ date: null, text: 'Old.', sourceUrl: null })).toEqual({
      date: '',
      text: 'Old.',
      sourceUrl: '',
    });
  });

  it('says what is missing', () => {
    const empty = { changes: new Map<number, PointDraft>(), added: [], reason: 'Because.' };
    expect(() => nodeEditFrom(empty)).toThrow('Change a point or add one first.');
    expect(() => nodeEditFrom({ ...empty, added: [point({ date: '' })] })).toThrow(/a date/);
    expect(() => nodeEditFrom({ ...empty, added: [point()], reason: ' ' })).toThrow(
      'Say briefly what was wrong or missing.',
    );
  });
});

describe('what a person is told when the server refuses', () => {
  it('passes on the server’s own words when they say what to do', () => {
    expect(explainRefusal(new ApiError(422, 'Point 2 is unchanged')).message).toBe(
      'Point 2 is unchanged.',
    );
    expect(explainRefusal(new ApiError(429, 'You have 5 proposals waiting')).message).toMatch(
      /5 proposals/,
    );
  });

  it('uses plain words otherwise', () => {
    expect(explainRefusal(new ApiError(401, 'Unauthorized')).message).toMatch(/Sign in again/);
    expect(explainRefusal(new ApiError(400, 'Validation failed')).message).toMatch(/Check each date/);
    expect(explainRefusal(new ApiError(503, 'Unavailable')).message).toMatch(/Try again/);
    expect(explainRefusal(null).message).toBe('Something went wrong. Try again.');
  });
});
