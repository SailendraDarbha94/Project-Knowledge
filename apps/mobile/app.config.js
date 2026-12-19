/*
 * Adds the Firebase sign-in settings to what `app.json` says about the app.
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

module.exports = ({ config }) => {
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
