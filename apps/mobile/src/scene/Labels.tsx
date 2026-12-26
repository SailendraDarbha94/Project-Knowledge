import { useFrame, useThree } from '@react-three/fiber';
import { REALMS } from '@yggdrasil/shared';
import {
  ROOT_REST_LEVEL,
  showsBranchLabel,
  type Focus,
  type Lighting,
  type TreeLayout,
} from '@yggdrasil/tree';
import { useEffect, useMemo, useRef, type ReactNode, type RefObject } from 'react';
import { Animated, Platform, StyleSheet, Text, View } from 'react-native';
import { Color, type Group, type Vector3 } from 'three';
import { colors } from '../theme';
import { projector } from './project';

/**
 * Names are ordinary text laid over the canvas, so they are as sharp as the
 * rest of the app. Each registers the point of the tree it is pinned to; the
 * projector, inside the canvas, moves it there every frame.
 */
/** Where a name sits relative to the point it is pinned to. */
type Anchor = 'centre' | 'above' | 'below' | 'left' | 'right';

interface Label {
  position: Vector3;
  anchor: Anchor;
  /** The name's size on screen, once it has been laid out. */
  size: { width: number; height: number } | null;
  /** Hidden for now because a name that matters more is in the way. */
  crowded: boolean;
  place: (x: number, y: number, visible: boolean) => void;
}

/** Names in order of importance: when two would overlap, the earlier one stays. */
export type LabelRegistry = Map<string, Label>;

/** Kept clear between a name and its point, and between a name and the screen's edge. */
const GAP = 6;
/** A hidden name needs this much clearance before it comes back, so it does not flicker at the limit. */
const RETURN_GAP = 10;

interface Box {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/** The corner a name is drawn from, given where its point is. It is slid sideways to stay on screen. */
function cornerOf(label: Label, x: number, y: number, screenWidth: number): { x: number; y: number } {
  const { width, height } = label.size ?? { width: 0, height: 0 };
  const left =
    label.anchor === 'left' ? x - GAP - width : label.anchor === 'right' ? x + GAP : x - width / 2;
  const top =
    label.anchor === 'below' ? y + GAP : label.anchor === 'above' ? y - GAP - height : y - height / 2;
  return {
    x: Math.max(GAP, Math.min(left, screenWidth - GAP - width)),
    y: top,
  };
}

function overlaps(a: Box, b: Box, margin: number): boolean {
  return (
    a.left < b.right + margin &&
    a.right > b.left - margin &&
    a.top < b.bottom + margin &&
    a.bottom > b.top - margin
  );
}

/**
 * Runs inside the canvas: pins every registered name to its point on screen.
 *
 * A phone is narrow and a tree can carry a dozen storylines, so names would
 * pile up. As on a map, a name that would overlap a more important one waits
 * out of sight, and appears when the reader zooms in or turns the tree and
 * there is room for it.
 */
export function LabelProjector({
  registry,
  tree,
  clear,
}: {
  registry: LabelRegistry;
  tree: RefObject<Group | null>;
  /** Strips at the top and foot of the canvas that names keep out of: the header, a panel, the hint. */
  clear: { top: number; bottom: number };
}) {
  const get = useThree((state) => state.get);
  const project = useMemo(() => projector(get, tree), [get, tree]);
  const taken = useMemo<Box[]>(() => [], []);

  useFrame(({ size }) => {
    taken.length = 0;
    for (const label of registry.values()) {
      const at = label.size ? project(label.position) : null;
      if (!at || !label.size) {
        label.place(0, 0, false);
        continue;
      }
      const corner = cornerOf(label, at.x, at.y, size.width);
      const box = {
        left: corner.x,
        top: corner.y,
        right: corner.x + label.size.width,
        bottom: corner.y + label.size.height,
      };
      const margin = label.crowded ? RETURN_GAP : 0;
      label.crowded =
        box.top < clear.top + margin ||
        box.bottom > size.height - clear.bottom - margin ||
        taken.some((other) => overlaps(box, other, margin));
      if (label.crowded) {
        label.place(0, 0, false);
      } else {
        taken.push(box);
        label.place(corner.x, corner.y, true);
      }
    }
  });
  return null;
}

function Pinned({
  id,
  position,
  anchor,
  registry,
  children,
}: {
  id: string;
  position: Vector3;
  anchor: Anchor;
  registry: LabelRegistry;
  children: ReactNode;
}) {
  const at = useRef(new Animated.ValueXY()).current;
  // Hidden until it has been placed once, so it never flashes in a corner.
  const shown = useRef(new Animated.Value(0)).current;
  const label = useRef<Label | null>(null);

  useEffect(() => {
    // Not yet known to be either: a name that was showing on the last tree
    // and has no room on this one must still be told to go.
    const last = { x: NaN, y: NaN, visible: null as boolean | null };
    const entry: Label = {
      position,
      anchor,
      size: label.current?.size ?? null,
      crowded: false,
      place(x, y, visible) {
        if (visible !== last.visible) {
          last.visible = visible;
          Animated.timing(shown, {
            toValue: visible ? 1 : 0,
            duration: visible ? 260 : 120,
            useNativeDriver: Platform.OS !== 'web',
          }).start();
        }
        // A name that has not moved costs nothing.
        if (visible && !(Math.abs(x - last.x) < 0.3 && Math.abs(y - last.y) < 0.3)) {
          last.x = x;
          last.y = y;
          at.setValue({ x, y });
        }
      },
    };
    label.current = entry;
    registry.set(id, entry);
    return () => {
      registry.delete(id);
    };
  }, [id, position, anchor, registry, at, shown]);

  return (
    <Animated.View
      style={[
        styles.pin,
        { opacity: shown, transform: [{ translateX: at.x }, { translateY: at.y }] },
      ]}
      onLayout={(event) => {
        const { width, height } = event.nativeEvent.layout;
        if (label.current) label.current.size = { width, height };
      }}
    >
      {children}
    </Animated.View>
  );
}

/** A storyline's colour, lightened so its name reads on the dark sky. */
export function tint(color: string): string {
  return `#${new Color(color).lerp(new Color('#ffffff'), 0.38).getHexString()}`;
}

/**
 * The names on the tree. A phone has no pointer to hover with, so where the
 * website waits for one, the app shows the names of the whole tree's
 * storylines and tags outright, and clears them away once something is open
 * and a panel has taken half the screen.
 */
export function Labels({
  layout,
  focus,
  light,
  replaying = false,
  registry,
}: {
  layout: TreeLayout;
  focus: Focus;
  light: Lighting;
  /** The tree is shown as it was on an earlier day, which `layout` is then cut down to. */
  replaying?: boolean;
  registry: LabelRegistry;
}) {
  const overview = focus.kind === 'tree' || focus.kind === 'tag';

  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      {/* The neighbouring realms come first: nothing else says what the small trees are. */}
      {overview &&
        layout.neighbours.map(({ realm, color, labelAt, labelSide, linkCount }) => (
          <Pinned
            key={`realm:${realm}`}
            id={`realm:${realm}`}
            position={labelAt}
            anchor={labelSide}
            registry={registry}
          >
            <View style={styles.branch}>
              <Text style={[styles.branchTitle, { color: tint(color) }]} numberOfLines={2}>
                {REALMS[realm].name}
              </Text>
              <Text style={styles.branchCount}>
                {linkCount} {linkCount === 1 ? 'link' : 'links'} from here
              </Text>
            </View>
          </Pinned>
        ))}

      {overview &&
        layout.branches
          .filter((placed) => showsBranchLabel(placed, focus, light, undefined))
          .map((placed) => {
            const { slug, title, color, nodeCount } = placed.branch;
            return (
              <Pinned
                key={`branch:${slug}`}
                id={`branch:${slug}`}
                position={placed.labelAt}
                anchor="centre"
                registry={registry}
              >
                <View style={styles.branch}>
                  <Text style={[styles.branchTitle, { color: tint(color) }]} numberOfLines={2}>
                    {title}
                  </Text>
                  {/* How many it has today, which is not how many it had on a day being replayed. */}
                  {!replaying && (
                    <Text style={styles.branchCount}>
                      {nodeCount} {nodeCount === 1 ? 'entry' : 'entries'}
                    </Text>
                  )}
                </View>
              </Pinned>
            );
          })}

      {overview &&
        layout.roots.map((placed) => {
          const slug = placed.tag.slug;
          const level = light.root.get(slug) ?? ROOT_REST_LEVEL;
          const lit = level > 1;
          // While one tag is open, the others step back.
          if (focus.kind === 'tag' && !lit) return null;
          // Roots that run straight down carry their name underneath; the rest, beside the tip.
          const side = Math.abs(placed.tip.x) < 0.6 ? 'below' : placed.side < 0 ? 'left' : 'right';
          return (
            <Pinned
              key={`tag:${slug}`}
              id={`tag:${slug}`}
              position={placed.labelAt}
              anchor={side}
              registry={registry}
            >
              <Text style={[styles.tag, lit && styles.tagLit]} numberOfLines={1}>
                #{slug}
              </Text>
            </Pinned>
          );
        })}
    </View>
  );
}

const styles = StyleSheet.create({
  pin: {
    position: 'absolute',
    left: 0,
    top: 0,
  },
  branch: {
    maxWidth: 124,
    alignItems: 'center',
  },
  branchTitle: {
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 1.1,
    lineHeight: 13,
    textAlign: 'center',
    textTransform: 'uppercase',
    textShadowColor: 'rgba(0, 0, 0, 0.9)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 4,
  },
  branchCount: {
    marginTop: 1,
    fontSize: 9,
    letterSpacing: 0.5,
    color: colors.mute,
    textShadowColor: 'rgba(0, 0, 0, 0.9)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 3,
  },
  tag: {
    overflow: 'hidden',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(217, 166, 83, 0.45)',
    borderRadius: 999,
    backgroundColor: 'rgba(14, 10, 4, 0.6)',
    fontSize: 11,
    letterSpacing: 0.3,
    color: '#e6c78d',
  },
  tagLit: {
    borderColor: colors.gold,
    color: '#fff3d6',
  },
});
