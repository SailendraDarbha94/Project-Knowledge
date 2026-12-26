import { Canvas, useThree } from '@react-three/fiber';
import type { NodeOrder, TreeSnapshot } from '@yggdrasil/shared';
import {
  FOV,
  growthOn,
  grownTree,
  layoutTree,
  lighting,
  shapeOf,
  type ByHand,
  type Focus,
  type TreeLayout,
} from '@yggdrasil/tree';
import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type ComponentRef,
  type RefObject,
} from 'react';
import {
  AppState,
  PanResponder,
  Platform,
  StyleSheet,
  useWindowDimensions,
  View,
} from 'react-native';
import type { Group } from 'three';
import { useReducedMotion } from '../motion';
import { Backdrop } from './Backdrop';
import { CameraRig, type Covered } from './CameraRig';
import { createControls, type SceneControls } from './controls';
import { LabelProjector, Labels, type LabelRegistry } from './Labels';
import { pick, type Hit } from './picking';
import { projector } from './project';
import { Tree } from './Tree';

/** What the line of explanation at the foot of the whole tree takes, in points. */
const HINT_ROOM = 64;

/** A touch that moves less than this, and lifts sooner than `TAP_MS`, is a tap and not a drag. */
const TAP_SLOP = 10;
const TAP_MS = 500;

/**
 * In the browser preview, two fingers would otherwise zoom the page itself.
 * A phone has no page to zoom, and does not know the style.
 */
const WEB_ONLY = Platform.OS === 'web' ? ({ touchAction: 'none' } as object) : null;

/** Runs inside the canvas: lets the touch layer ask what lies under a point. */
function Picker({
  layout,
  controls,
  tree,
}: {
  layout: TreeLayout;
  controls: SceneControls;
  tree: RefObject<Group | null>;
}) {
  const get = useThree((state) => state.get);
  useEffect(() => {
    const project = projector(get, tree);
    controls.pick = (x, y) => pick(layout, x, y, project);
    return () => {
      controls.pick = null;
    };
  }, [layout, controls, tree, get]);
  return null;
}

/** Whether the app is the one on screen. */
function useAppActive(): boolean {
  const [active, setActive] = useState(AppState.currentState !== 'background');
  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) =>
      setActive(state !== 'background'),
    );
    return () => subscription.remove();
  }, []);
  return active;
}

/**
 * The 3D world. It fills the screen behind everything else and stays mounted
 * while panels come and go over it: opening something is a camera move, as on
 * the website.
 *
 * Touches are read here, outside the canvas, by one layer over all of it. One
 * finger turns the tree, two zoom, and a tap opens whatever is nearest.
 */
export function TreeScene({
  tree,
  order,
  focus,
  day,
  covered,
  byHand = null,
  footRoom = HINT_ROOM,
  onOpen,
}: {
  tree: TreeSnapshot;
  /** Which way time runs along each thread: the signed-in reader's choice, or the default. */
  order: NodeOrder;
  focus: Focus;
  /** The day of the tree's replay to show (`replay.ts` in `packages/tree`). Null shows the tree as it stands. */
  day: string | null;
  /** How much of the screen the header and the open panel take. */
  covered: Covered;
  /** How a shared link says the tree was turned and zoomed, while what it opened is open. */
  byHand?: ByHand | null;
  /** What stands along the foot of the whole tree takes this much, in points. Names keep out of it. */
  footRoom?: number;
  onOpen: (hit: Hit) => void;
}) {
  // The screen's own shape, not what a panel leaves of it: the neighbouring
  // trees must not move when a panel comes up.
  const screen = useWindowDimensions();
  const shape = shapeOf(screen.width, screen.height);
  const layout = useMemo(() => layoutTree(tree, order, shape), [tree, order, shape]);
  const light = useMemo(() => lighting(layout, focus), [layout, focus]);
  // The tree is drawn whole and told what to show; names and touches go by what there was that day.
  const growth = useMemo(() => (day ? growthOn(layout, day) : null), [layout, day]);
  const shown = useMemo(() => (growth ? grownTree(layout, growth) : layout), [layout, growth]);
  const controls = useMemo(createControls, []);
  const labels = useMemo<LabelRegistry>(() => new Map(), []);
  const group = useRef<Group>(null);
  const reducedMotion = useReducedMotion();
  const active = useAppActive();

  // On the whole tree there is no panel, but a line of explanation along the foot.
  const clear = useMemo(
    () => ({ top: covered.top, bottom: Math.max(covered.bottom, footRoom) }),
    [covered.top, covered.bottom, footRoom],
  );

  const surface = useRef<ComponentRef<typeof View>>(null);
  /** Where the canvas starts on screen; touches are reported from the screen's corner. */
  const origin = useRef({ x: 0, y: 0 });
  const open = useRef(onOpen);
  open.current = onOpen;

  const responder = useMemo(() => {
    const touch = { startedAt: 0, moved: 0, several: false, dx: 0, dy: 0, spread: null as number | null };
    return PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderTerminationRequest: () => true,
      onPanResponderGrant: () => {
        controls.touching = true;
        touch.startedAt = Date.now();
        touch.moved = 0;
        touch.several = false;
        touch.dx = touch.dy = 0;
        touch.spread = null;
      },
      onPanResponderMove: (event, gesture) => {
        const fingers = event.nativeEvent.touches;
        if (fingers.length >= 2) {
          const spread = Math.hypot(
            fingers[0].pageX - fingers[1].pageX,
            fingers[0].pageY - fingers[1].pageY,
          );
          if (touch.spread !== null && touch.spread > 0) controls.zoom *= spread / touch.spread;
          touch.spread = spread;
          touch.several = true;
        } else if (touch.spread !== null) {
          // One of two fingers has lifted. Where the other is now is where turning starts from.
          touch.spread = null;
        } else {
          controls.rotate.x += gesture.dx - touch.dx;
          controls.rotate.y += gesture.dy - touch.dy;
        }
        touch.dx = gesture.dx;
        touch.dy = gesture.dy;
        touch.moved = Math.max(touch.moved, Math.hypot(gesture.dx, gesture.dy));
      },
      onPanResponderRelease: (event) => {
        controls.touching = false;
        const tapped =
          !touch.several && touch.moved < TAP_SLOP && Date.now() - touch.startedAt < TAP_MS;
        if (!tapped) return;
        const hit = controls.pick?.(
          event.nativeEvent.pageX - origin.current.x,
          event.nativeEvent.pageY - origin.current.y,
        );
        if (hit) open.current(hit);
      },
      onPanResponderTerminate: () => {
        controls.touching = false;
      },
    });
  }, [controls]);

  return (
    <View
      ref={surface}
      style={[StyleSheet.absoluteFill, WEB_ONLY]}
      onLayout={() =>
        surface.current?.measureInWindow((x, y) => {
          origin.current = { x, y };
        })
      }
      {...responder.panHandlers}
    >
      {/* The canvas would otherwise take the touches for itself. */}
      <View style={StyleSheet.absoluteFill} pointerEvents="none">
        <Canvas
          flat
          // Without a bloom pass to soften them, thin threads need their edges smoothed.
          gl={{ antialias: true }}
          // Nothing is drawn while the app is in the background.
          frameloop={active ? 'always' : 'never'}
          camera={{ fov: FOV, near: 0.1, far: 400, position: [0, 1.5, 26] }}
        >
          <Backdrop />
          <Tree
            layout={layout}
            growth={growth}
            focus={focus}
            light={light}
            reducedMotion={reducedMotion}
            groupRef={group}
          />
          <CameraRig
            layout={layout}
            focus={focus}
            covered={covered}
            controls={controls}
            reducedMotion={reducedMotion}
            byHand={byHand}
          />
          <Picker layout={shown} controls={controls} tree={group} />
          <LabelProjector registry={labels} tree={group} clear={clear} />
        </Canvas>
      </View>
      <Labels
        layout={shown}
        focus={focus}
        light={light}
        replaying={growth !== null}
        registry={labels}
      />
    </View>
  );
}
