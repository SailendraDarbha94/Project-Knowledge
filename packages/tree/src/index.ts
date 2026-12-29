/**
 * The world tree, apart from any screen: how a snapshot becomes 3D geometry,
 * where the camera stands for each thing a reader can focus on, how brightly
 * each thread burns, and the threads and nodes themselves, ready to draw.
 *
 * The website and the mobile app both draw from this, so a storyline sits in
 * the same place and looks the same in each. Nothing here touches a browser
 * or a phone: it needs three.js and nothing else.
 */
export * from './basics.js';
export * from './layout.js';
export * from './neighbours.js';
export * from './focus.js';
export * from './lighting.js';
export * from './frameRate.js';
export * from './halo.js';
export * from './model.js';
export * from './replay.js';
export * from './share.js';
