/**
 * The world tree, apart from any screen: how a snapshot becomes 3D geometry,
 * where the camera stands for each thing a reader can focus on, how brightly
 * each thread burns, and what the threads are made of.
 *
 * The website and the mobile app both draw from this, so a storyline sits in
 * the same place and looks the same in each. Nothing here touches a browser
 * or a phone: it needs three.js and nothing else.
 */
export * from './layout.js';
export * from './focus.js';
export * from './lighting.js';
export * from './frameRate.js';
export * from './materials.js';
