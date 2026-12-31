import { afterEach, describe, expect, it, vi } from 'vitest';
import appConfig from '../app.config.js';
import manifest from '../package.json';

const { storeBuildProblems } = appConfig;

/** Everything a published app needs to be told, as it would be set for a store build. */
const complete = {
  EXPO_PUBLIC_API_URL: 'https://api.example.com',
  EXPO_PUBLIC_SITE_URL: 'https://example.com',
  EXPO_PUBLIC_FIREBASE_API_KEY: 'key',
  EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN: 'example.firebaseapp.com',
  EXPO_PUBLIC_FIREBASE_PROJECT_ID: 'example',
  EXPO_PUBLIC_FIREBASE_APP_ID: 'app',
};

describe('what a build for a store still lacks', () => {
  it('is nothing when it knows its servers and its sign-in', () => {
    expect(storeBuildProblems(complete)).toEqual([]);
  });

  // Without these the app falls back to the computer it was developed on,
  // which the phone of somebody who installed it from a store cannot reach.
  it('names every value that is not set', () => {
    const problems = storeBuildProblems({});
    for (const name of Object.keys(complete)) {
      expect(problems.some((problem) => problem.startsWith(`${name} is not set`))).toBe(true);
    }
    expect(problems).toHaveLength(Object.keys(complete).length);
  });

  it.each([
    ['plain http, which an iPhone refuses', 'http://api.example.com'],
    ['this computer', 'https://localhost:4000'],
    ['an address on the home network', 'https://192.168.1.20:4000'],
    ['no address at all', 'api.example.com'],
  ])('turns down %s as the place of the API', (_why, address) => {
    const problems = storeBuildProblems({ ...complete, EXPO_PUBLIC_API_URL: address });
    expect(problems).toHaveLength(1);
    expect(problems[0]).toMatch(/^EXPO_PUBLIC_API_URL /);
  });

  it('turns down the sign-in emulator, which switches sign-in off on a phone', () => {
    const problems = storeBuildProblems({
      ...complete,
      EXPO_PUBLIC_FIREBASE_AUTH_EMULATOR_URL: 'http://127.0.0.1:9099',
    });
    expect(problems).toHaveLength(1);
    expect(problems[0]).toMatch(/^EXPO_PUBLIC_FIREBASE_AUTH_EMULATOR_URL /);
  });
});

describe('the app config', () => {
  afterEach(() => vi.unstubAllEnvs());

  /** Sets the build up as EAS does for the profile, with these values and no others. */
  function building(profile: string | undefined, values: Record<string, string>) {
    for (const name of [...Object.keys(complete), 'EXPO_PUBLIC_FIREBASE_AUTH_EMULATOR_URL']) {
      vi.stubEnv(name, values[name] ?? '');
    }
    vi.stubEnv('EAS_BUILD_PROFILE', profile ?? '');
    return () => appConfig({ config: { name: 'Yggdrasil', slug: 'yggdrasil' } });
  }

  it('stops a build for a store that would not find its servers, and says what to set', () => {
    const build = building('production', { ...complete, EXPO_PUBLIC_API_URL: '' });
    expect(build).toThrow(/EXPO_PUBLIC_API_URL is not set/);
    expect(build).toThrow(/eas\.json/);
  });

  it('lets a build for a store through when it has everything, with its own sign-in settings', () => {
    const config = building('production', complete)();
    expect(config.extra.firebase).toMatchObject({ projectId: 'example', appId: 'app', authEmulatorUrl: '' });
  });

  it('asks for none of it while the app is being developed', () => {
    expect(building(undefined, {})).not.toThrow();
  });
});

describe('the step that runs on the build machine before the app is bundled', () => {
  // The app imports the built output of the other packages in this repository.
  // A fresh checkout on the build machine has none, so the bundle would fail.
  it('builds every package of this repository that the app depends on', () => {
    const hook = manifest.scripts['eas-build-post-install'];
    const ours = Object.entries(manifest.dependencies)
      .filter(([, version]) => version.startsWith('workspace:'))
      .map(([name]) => name);
    expect(ours.length).toBeGreaterThan(0);
    for (const name of ours) expect(hook).toContain(`--filter ${name}`);
  });
});
