import { StyleSheet, Text, View } from 'react-native';
import { colors } from './theme';

export interface DateFieldProps {
  label: string;
  /** A day such as `2026-12-25`, or empty while none has been chosen. */
  value: string;
  onChange: (day: string) => void;
  /** The first and the last day that can be chosen. */
  min?: string;
  max?: string;
  /** The day the calendar opens on while none has been chosen. Today, unless told otherwise. */
  openOn?: string;
}

/**
 * A day, chosen from a calendar. This is the browser preview's, which leaves
 * it to the browser; the phones have their own in `DateField.native.tsx`.
 */
export function DateField({ label, value, onChange, min, max }: DateFieldProps) {
  return (
    <View style={styles.field}>
      <Text style={styles.label}>{label}</Text>
      <input
        type="date"
        aria-label={label}
        value={value}
        min={min}
        max={max}
        onChange={(event) => onChange(event.target.value)}
        style={{
          boxSizing: 'border-box',
          minHeight: 46,
          padding: '10px 12px',
          border: `1px solid ${colors.line}`,
          borderRadius: 10,
          background: colors.glass,
          color: colors.ink,
          colorScheme: 'dark',
          font: '16px system-ui, sans-serif',
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  field: {
    gap: 6,
    alignItems: 'flex-start',
  },
  label: {
    fontSize: 11,
    fontWeight: '600',
    letterSpacing: 1.2,
    textTransform: 'uppercase',
    color: colors.mute,
  },
});
