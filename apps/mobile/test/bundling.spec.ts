import { describe, expect, it } from 'vitest';
import config from '../metro.config.js';

interface Resolution {
  type: string;
  filePath?: string;
}
type Resolve = (context: { resolveRequest: Resolve }, name: string, platform: string) => Resolution;

const resolveRequest = config.resolver.resolveRequest as unknown as Resolve;

/** Stands in for Metro's own way of finding a file. */
const metroItself = { resolveRequest: (): Resolution => ({ type: 'sourceFile', filePath: 'metro' }) };

describe('which three.js goes into the app', () => {
  // three's file for `require` (`build/three.cjs`) calls Node's
  // `process.emitWarning`. A phone has no such function, so with that file in
  // the bundle the app stops as it starts, in Expo Go and in a store build alike.
  it.each(['ios', 'android', 'web'])('is the ES module on %s, however it is asked for', (platform) => {
    const found = resolveRequest(metroItself, 'three', platform);
    expect(found.type).toBe('sourceFile');
    expect(found.filePath).toMatch(/[\\/]three[\\/]build[\\/]three\.module\.js$/);
  });

  it('leaves every other request to Metro', () => {
    expect(resolveRequest(metroItself, 'react', 'ios').filePath).toBe('metro');
    expect(resolveRequest(metroItself, 'three/addons', 'ios').filePath).toBe('metro');
  });
});
