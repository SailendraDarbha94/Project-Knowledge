import type { ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors } from './theme';

/*
 * Along the foot of the whole of a personal tree: what it is, whose it is,
 * and what the reader may do with it.
 */

export function Foot({
  onHeight,
  children,
}: {
  /** Told how much it covers, so that the tree is framed above it. */
  onHeight: (height: number) => void;
  children: ReactNode;
}) {
  const insets = useSafeAreaInsets();
  return (
    <View
      style={[styles.foot, { bottom: insets.bottom + 14 }]}
      pointerEvents="box-none"
      onLayout={(event) => onHeight(Math.round(event.nativeEvent.layout.height))}
    >
      {children}
    </View>
  );
}

export function FootText({ children }: { children: ReactNode }) {
  return <Text style={styles.text}>{children}</Text>;
}

export function FootTitle({ children }: { children: ReactNode }) {
  return <Text style={styles.title}>{children}</Text>;
}

export function FootButtons({ children }: { children: ReactNode }) {
  return <View style={styles.buttons}>{children}</View>;
}

export function FootButton({
  label,
  accessibilityLabel,
  on,
  disabled,
  onPress,
}: {
  label: string;
  accessibilityLabel?: string;
  /** Marks something already done, such as a tree that is liked. */
  on?: boolean;
  disabled?: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ selected: on, disabled: Boolean(disabled) }}
      hitSlop={4}
      style={[styles.button, on && styles.buttonOn]}
    >
      <Text style={styles.buttonText}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  foot: {
    position: 'absolute',
    left: 24,
    right: 24,
    alignItems: 'center',
    gap: 10,
  },
  text: {
    fontSize: 12,
    lineHeight: 17,
    textAlign: 'center',
    color: colors.mute,
  },
  title: {
    color: colors.ink,
  },
  buttons: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: 8,
  },
  button: {
    minHeight: 34,
    justifyContent: 'center',
    paddingHorizontal: 14,
    borderWidth: 1,
    borderColor: 'rgba(255, 207, 122, 0.45)',
    borderRadius: 999,
    backgroundColor: 'rgba(2, 3, 10, 0.6)',
  },
  buttonOn: {
    backgroundColor: 'rgba(70, 52, 22, 0.85)',
  },
  buttonText: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.gold,
  },
});
