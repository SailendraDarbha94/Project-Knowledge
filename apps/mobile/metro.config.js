/*
 * How the app is bundled: Expo's own settings, with one correction.
 *
 * three.js is an ES module. What it still hands to `require('three')` is a
 * small file (`build/three.cjs`) that first warns through Node's
 * `process.emitWarning` and then passes on the ES module. A phone has no such
 * function, so the app stopped right there, before it drew anything:
 * "[runtime not ready]: TypeError: undefined is not a function".
 *
 * React Three Fiber's build for phones asks for three that way. So every
 * request for `three`, however it is written, is answered with the ES module
 * itself. That is the copy the rest of the app already uses, so there is still
 * one three.js in the bundle.
 */
const path = require('node:path');
const { getDefaultConfig } = require('expo/metro-config');

const config = getDefaultConfig(__dirname);

// `require.resolve` finds the file meant for `require`; the ES module lies beside it.
const threeModule = path.join(path.dirname(require.resolve('three')), 'three.module.js');

const resolveBefore = config.resolver.resolveRequest;
config.resolver.resolveRequest = (context, moduleName, platform) => {
  if (moduleName === 'three') return { type: 'sourceFile', filePath: threeModule };
  return (resolveBefore ?? context.resolveRequest)(context, moduleName, platform);
};

module.exports = config;
