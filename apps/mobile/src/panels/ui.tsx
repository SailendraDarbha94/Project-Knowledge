import { useEffect, useRef, type ReactNode } from 'react';
import {
  ActivityIndicator,
  Animated,
  Easing,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  type StyleProp,
  type TextStyle,
  type ViewStyle,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { UnreachableError } from '../api';
import { formatCount } from '../format';
import type { Resource } from '../useResource';
import { colors } from '../theme';

/**
 * A panel that slides up over the lower part of the scene. The tree stays in
 * view above it; the camera is told how much the panel covers and frames its
 * subject in what is left.
 */
export function Sheet({
  height,
  accent = colors.gold,
  children,
}: {
  height: number;
  /** The colour of the storyline the panel is about. */
  accent?: string;
  children: ReactNode;
}) {
  const insets = useSafeAreaInsets();
  const risen = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    Animated.timing(risen, {
      toValue: 1,
      duration: 240,
      easing: Easing.out(Easing.cubic),
      // The browser preview has no native driver to hand the animation to.
      useNativeDriver: Platform.OS !== 'web',
    }).start();
  }, [risen]);

  return (
    <Animated.View
      style={[
        styles.sheet,
        {
          height,
          paddingBottom: insets.bottom,
          borderTopColor: accent,
          transform: [
            { translateY: risen.interpolate({ inputRange: [0, 1], outputRange: [height, 0] }) },
          ],
        },
      ]}
    >
      {children}
    </Animated.View>
  );
}

/** The scrolling part of a sheet. */
export function SheetBody({ children }: { children: ReactNode }) {
  return (
    <ScrollView
      style={styles.body}
      contentContainerStyle={styles.bodyContent}
      showsVerticalScrollIndicator={false}
    >
      {children}
    </ScrollView>
  );
}

/** The row at the top of a sheet: where "back" leads on the left, close on the right. */
export function SheetBar({
  backLabel,
  onBack,
  onClose,
}: {
  backLabel: string;
  onBack: () => void;
  onClose?: () => void;
}) {
  return (
    <View style={styles.bar}>
      <Pressable onPress={onBack} hitSlop={10} accessibilityRole="button">
        <Text style={styles.back} numberOfLines={1}>
          ← {backLabel}
        </Text>
      </Pressable>
      {onClose && (
        <Pressable
          onPress={onClose}
          hitSlop={12}
          accessibilityRole="button"
          accessibilityLabel="Close"
          style={styles.close}
        >
          <Text style={styles.closeMark}>×</Text>
        </Pressable>
      )}
    </View>
  );
}

export function Eyebrow({
  children,
  color = colors.gold,
  style,
}: {
  children: ReactNode;
  color?: string;
  style?: StyleProp<TextStyle>;
}) {
  return <Text style={[styles.eyebrow, { color }, style]}>{children}</Text>;
}

export function Chip({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} hitSlop={4} accessibilityRole="button" style={styles.chip}>
      <Text style={styles.chipText}>{label}</Text>
    </Pressable>
  );
}

export function Chips({ children }: { children: ReactNode }) {
  return <View style={styles.chips}>{children}</View>;
}

/** What the reader can do with what the panel shows. `on` marks something already done. */
export function SheetButton({
  label,
  on,
  onPress,
  style,
}: {
  label: string;
  on?: boolean;
  onPress: () => void;
  style?: StyleProp<ViewStyle>;
}) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      hitSlop={6}
      style={[styles.button, on && styles.buttonOn, style]}
    >
      <Text style={styles.buttonText}>{label}</Text>
    </Pressable>
  );
}

/** The three numbers every storyline carries. */
export function Stats({
  entries,
  following,
  updates,
  style,
}: {
  entries: number;
  /** How many people follow it. */
  following: number;
  updates: number;
  style?: StyleProp<ViewStyle>;
}) {
  return (
    <View style={[styles.stats, style]}>
      {(
        [
          ['Entries', String(entries)],
          ['Following', formatCount(following)],
          ['Updates / wk', String(updates)],
        ] as const
      ).map(([label, value]) => (
        <View key={label}>
          <Text style={styles.statLabel}>{label}</Text>
          <Text style={styles.statValue}>{value}</Text>
        </View>
      ))}
    </View>
  );
}

/**
 * What to show in place of something that has not arrived: a spinner while
 * it loads, what went wrong and a way to try again when it failed, or that it
 * does not exist. Renders nothing once there is data.
 */
export function Pending({
  resource,
  missing,
}: {
  resource: Resource<unknown>;
  /** Said when the API answers that there is no such thing. */
  missing: string;
}) {
  if (resource.data !== undefined && resource.data !== null) return null;
  if (resource.loading) {
    return (
      <View style={styles.pending}>
        <ActivityIndicator color={colors.gold} />
      </View>
    );
  }
  if (resource.error) {
    return (
      <View style={styles.pending}>
        <Text style={styles.pendingText}>{describeError(resource.error)}</Text>
        <Pressable onPress={resource.retry} accessibilityRole="button" style={styles.retry}>
          <Text style={styles.retryText}>Try again</Text>
        </Pressable>
      </View>
    );
  }
  return (
    <View style={styles.pending}>
      <Text style={styles.pendingText}>{missing}</Text>
    </View>
  );
}

export function describeError(error: Error): string {
  if (error instanceof UnreachableError) {
    return `Could not reach Yggdrasil at ${error.url}. Check that the API is running and that this device is on the same network.`;
  }
  return `Something went wrong reading from Yggdrasil. ${error.message}`;
}

const styles = StyleSheet.create({
  sheet: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    borderTopWidth: 2,
    backgroundColor: colors.panel,
    overflow: 'hidden',
  },
  body: {
    flex: 1,
  },
  bodyContent: {
    paddingHorizontal: 20,
    paddingBottom: 28,
  },
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingTop: 14,
    paddingBottom: 8,
  },
  back: {
    maxWidth: 260,
    fontSize: 13,
    letterSpacing: 0.3,
    color: colors.mute,
  },
  close: {
    width: 30,
    height: 30,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 15,
    backgroundColor: colors.glass,
  },
  closeMark: {
    fontSize: 20,
    lineHeight: 22,
    color: colors.ink,
  },
  eyebrow: {
    fontSize: 11,
    fontWeight: '600',
    letterSpacing: 1.6,
    textTransform: 'uppercase',
  },
  chips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 7,
  },
  chip: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.line,
    borderRadius: 999,
    backgroundColor: colors.glass,
  },
  chipText: {
    fontSize: 12,
    color: colors.mute,
  },
  button: {
    alignSelf: 'flex-start',
    minHeight: 32,
    justifyContent: 'center',
    paddingHorizontal: 13,
    borderWidth: 1,
    borderColor: 'rgba(255, 207, 122, 0.45)',
    borderRadius: 999,
  },
  buttonOn: {
    backgroundColor: 'rgba(255, 207, 122, 0.14)',
  },
  buttonText: {
    fontSize: 12.5,
    fontWeight: '600',
    color: colors.gold,
  },
  stats: {
    flexDirection: 'row',
    gap: 26,
  },
  statLabel: {
    fontSize: 10,
    letterSpacing: 1,
    textTransform: 'uppercase',
    color: colors.mute,
  },
  statValue: {
    marginTop: 2,
    fontSize: 17,
    fontWeight: '600',
    color: colors.ink,
  },
  pending: {
    paddingHorizontal: 24,
    paddingVertical: 28,
    alignItems: 'center',
    gap: 14,
  },
  pendingText: {
    fontSize: 14,
    lineHeight: 20,
    textAlign: 'center',
    color: colors.mute,
  },
  retry: {
    paddingHorizontal: 18,
    paddingVertical: 9,
    borderWidth: 1,
    borderColor: colors.gold,
    borderRadius: 999,
  },
  retryText: {
    fontSize: 14,
    fontWeight: '600',
    color: colors.gold,
  },
});
