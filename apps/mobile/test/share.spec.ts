import { describe, expect, it } from 'vitest';
import { asksNothing, pathOf, shareContent, sharedFrom, siteUrlFrom } from '../src/share/links';

describe('where the app sends people', () => {
  it('uses the address it was given, without a slash at its end', () => {
    expect(siteUrlFrom('https://example.com/', '192.168.1.5:8081')).toBe('https://example.com');
  });

  it('otherwise looks beside the code it was loaded from, as it does for the API', () => {
    expect(siteUrlFrom(undefined, '192.168.1.5:8081')).toBe('http://192.168.1.5:3000');
    expect(siteUrlFrom('', undefined)).toBe('http://localhost:3000');
  });
});

describe('a link the app is opened with', () => {
  it('is read the same in each form it can arrive in', () => {
    const asked = { pathname: '/b/energy-transition', search: 'on=now&turn=24' };
    expect(pathOf('https://example.com/b/energy-transition?on=now&turn=24')).toEqual(asked);
    expect(pathOf('yggdrasil://b/energy-transition?on=now&turn=24')).toEqual(asked);
    expect(pathOf('yggdrasil:///b/energy-transition?on=now&turn=24#top')).toEqual(asked);
    expect(pathOf('exp://192.168.1.5:8081/--/b/energy-transition?on=now&turn=24')).toEqual(asked);
  });

  it('names the tree itself when it carries no more than where the app is', () => {
    expect(pathOf('exp://192.168.1.5:8081')).toEqual({ pathname: '/', search: '' });
    expect(pathOf('http://localhost:8081')).toEqual({ pathname: '/', search: '' });
    expect(pathOf('yggdrasil://')).toEqual({ pathname: '/', search: '' });
  });

  it('is left alone when it is some other kind of link', () => {
    expect(pathOf('mailto:somebody@example.com')).toBeNull();
    expect(pathOf('tel://123')).toBeNull();
    expect(pathOf('not a link')).toBeNull();
  });

  it('says what to open, on which tree, and how it was turned', () => {
    expect(sharedFrom('yggdrasil://b/energy-transition?on=now&turn=24&zoom=160')).toEqual({
      focus: { kind: 'branch', slug: 'energy-transition' },
      tree: { kind: 'now' },
      byHand: { turn: 24, tilt: 0, zoom: 160 },
    });
    expect(sharedFrom('https://example.com/r/war?tilt=-8')).toEqual({
      focus: { kind: 'tree' },
      tree: { kind: 'realm', realm: 'war' },
      byHand: { turn: 0, tilt: -8, zoom: 100 },
    });
  });

  it('leaves the tree of a public storyline or entry to be found out', () => {
    expect(sharedFrom('https://example.com/n/abc123')).toEqual({
      focus: { kind: 'node', id: 'abc123' },
      tree: null,
      byHand: null,
    });
  });

  it('reads what is written on a personal tree through that tree', () => {
    expect(sharedFrom('https://example.com/y/tree1/b/story1/n/entry1')).toEqual({
      focus: { kind: 'node', id: 'entry1', slug: 'story1', treeId: 'tree1' },
      tree: { kind: 'personal', id: 'tree1', published: false },
      byHand: null,
    });
    expect(sharedFrom('https://example.com/c/tree1')?.tree).toEqual({
      kind: 'personal',
      id: 'tree1',
      published: true,
    });
  });

  it('is not a view of a tree when it goes to a list or a form', () => {
    expect(sharedFrom('https://example.com/c')).toBeNull();
    expect(sharedFrom('https://example.com/account')).toBeNull();
    expect(sharedFrom('https://example.com/b/energy-transition/history')).toBeNull();
  });

  it('asks nothing when it only opens the app', () => {
    expect(asksNothing(sharedFrom('exp://192.168.1.5:8081')!)).toBe(true);
    expect(asksNothing(sharedFrom('http://localhost:8081/?zoom=150')!)).toBe(false);
    expect(asksNothing(sharedFrom('yggdrasil://r/war')!)).toBe(false);
    expect(asksNothing(sharedFrom('yggdrasil://b/energy-transition')!)).toBe(false);
  });
});

describe('what the share sheet is handed', () => {
  const words = { title: 'The energy transition', detail: 'Storyline on the Now tree' };
  const link = 'https://example.com/b/energy-transition?on=now';

  it('gives an iPhone the link by itself', () => {
    expect(shareContent(words, link, 'ios')).toEqual({
      message: 'The energy transition · Yggdrasil',
      url: link,
      title: 'The energy transition · Yggdrasil',
    });
  });

  it('puts the link in the message on Android, which takes nothing else', () => {
    expect(shareContent(words, link, 'android').message).toBe(
      `The energy transition · Yggdrasil\n${link}`,
    );
    expect(shareContent(words, link, 'android').url).toBeUndefined();
  });
});
