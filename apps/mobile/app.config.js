/*
 * Adds the Firebase sign-in settings to what `app.json` says about the app,
 * and stops a build for a store that does not know where its servers are.
 *
 * While the app is being developed it signs people in to the same Firebase
 * project as the website, so the settings are borrowed from the website's own
 * file, `apps/web/.env.local`, and there is nothing to set up twice. A build
 * that goes to a store has no such file beside it: there, and whenever the app
 * should use other settings than the website's, set the four
 * `EXPO_PUBLIC_FIREBASE_*` variables (see `.env.example`), which win.
 *
 * These values only identify the project to Google and are public by design.
 */
const fs = require('node:fs');
const path = require('node:path');

/** The `NAME=value` lines of an env file. Empty when there is no such file. */
function readEnvFile(file) {
  let text;
  try {
    text = fs.readFileSync(file, 'utf8');
  } catch {
    return {};
  }
  const values = {};
  for (const line of text.split(/\r?\n/)) {
    const match = /^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/.exec(line);
    if (match) values[match[1]] = match[2].replace(/^(['"])(.*)\1$/, '$2');
  }
  return values;
}

/** The build profile in `eas.json` whose builds go to the App Store and Google Play. */
const STORE_PROFILE = 'production';

/** Why an address cannot be where a published app finds a server. Null when it can. */
function addressProblem(value) {
  if (!value) return 'is not set';
  let url;
  try {
    url = new URL(value);
  } catch {
    return `is not an address: ${value}`;
  }
  // An iPhone refuses plain http, and nobody else's phone can reach this computer.
  if (url.protocol !== 'https:') return `must start with https://, and is ${value}`;
  // A name with no dot (`localhost`), or a bare number such as 192.168.1.20.
  if (!url.hostname.includes('.') || /^[\d.]+$/.test(url.hostname)) {
    return `names this computer or its network, which no other phone can reach: ${value}`;
  }
  return null;
}

/**
 * What a build for a store still lacks, one line for each thing, for a person
 * to read. Empty when it has everything.
 *
 * While the app is being developed it finds the API and the website on the
 * computer it loaded its code from, and borrows the website's sign-in
 * settings. A published app has no such computer. Built without these values
 * it would still build, be accepted for upload, and then show every person who
 * installs it that it cannot reach anything. So the build stops here instead.
 */
function storeBuildProblems(env) {
  const problems = [];
  for (const name of ['EXPO_PUBLIC_API_URL', 'EXPO_PUBLIC_SITE_URL']) {
    const problem = addressProblem(env[name]);
    if (problem) problems.push(`${name} ${problem}`);
  }
  for (const part of ['API_KEY', 'AUTH_DOMAIN', 'PROJECT_ID', 'APP_ID']) {
    const name = `EXPO_PUBLIC_FIREBASE_${part}`;
    if (!env[name]) problems.push(`${name} is not set`);
  }
  if (env.EXPO_PUBLIC_FIREBASE_AUTH_EMULATOR_URL) {
    problems.push(
      'EXPO_PUBLIC_FIREBASE_AUTH_EMULATOR_URL is set, and a phone cannot reach the emulator: sign-in would be off',
    );
  }
  return problems;
}

module.exports = ({ config }) => {
  if (process.env.EAS_BUILD_PROFILE === STORE_PROFILE) {
    const problems = storeBuildProblems(process.env);
    if (problems.length > 0) {
      throw new Error(
        [
          'This build is for a store, and the app would not find its servers:',
          ...problems.map((problem) => `  - ${problem}`),
          'Set them under build.production.env in apps/mobile/eas.json. See "A build for the App Store" in the README.',
        ].join('\n'),
      );
    }
  }

  const web = readEnvFile(path.join(__dirname, '..', 'web', '.env.local'));
  const pick = (name) =>
    process.env[`EXPO_PUBLIC_FIREBASE_${name}`] || web[`NEXT_PUBLIC_FIREBASE_${name}`] || '';

  return {
    ...config,
    extra: {
      ...config.extra,
      firebase: {
        apiKey: pick('API_KEY'),
        authDomain: pick('AUTH_DOMAIN'),
        projectId: pick('PROJECT_ID'),
        appId: pick('APP_ID'),
        authEmulatorUrl: pick('AUTH_EMULATOR_URL'),
      },
    },
  };
};

module.exports.storeBuildProblems = storeBuildProblems;
