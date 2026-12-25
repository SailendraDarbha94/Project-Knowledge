import DateTimePicker, { DateTimePickerAndroid } from '@react-native-community/datetimepicker';
import { useState } from 'react';
import { Keyboard, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import type { DateFieldProps } from './DateField';
import { fromDay, toDay, today } from './days';
import { formatDay } from './format';
import { PlainButton } from './forms';
import { colors } from './theme';

/**
 * A day, chosen from the phone's own calendar. Android shows it as a dialog;
 * on an iPhone it unfolds under the field and folds away with another tap.
 */
export function DateField({
  label,
  value,
  onChange,
  min,
  max,
  openOn,
  optional,
}: DateFieldProps) {
  const [unfolded, setUnfolded] = useState(false);

  const calendar = {
    value: fromDay(value || openOn || today()),
    minimumDate: min ? fromDay(min) : undefined,
    maximumDate: max ? fromDay(max) : undefined,
    onValueChange: (_event: unknown, date: Date) => onChange(toDay(date)),
  };

  const press = () => {
    Keyboard.dismiss();
    if (Platform.OS === 'android') {
      DateTimePickerAndroid.open({ ...calendar, mode: 'date' });
      return;
    }
    // The calendar opens with a day already marked, and tapping that one
    // reports nothing. So the marked day counts as chosen from the start.
    if (!unfolded && !value) onChange(toDay(calendar.value));
    setUnfolded(!unfolded);
  };

  return (
    <View style={styles.field}>
      <Text style={styles.label}>{label}</Text>
      <Pressable
        onPress={press}
        accessibilityRole="button"
        accessibilityLabel={`${label}: ${value ? formatDay(value) : 'not chosen'}`}
        accessibilityState={Platform.OS === 'ios' ? { expanded: unfolded } : undefined}
        style={[styles.box, unfolded && styles.boxOn]}
      >
        <Text style={[styles.value, !value && styles.empty]}>
          {value ? formatDay(value) : 'Choose a date'}
        </Text>
      </Pressable>
      {unfolded && (
        <DateTimePicker
          {...calendar}
          mode="date"
          display="inline"
          themeVariant="dark"
          accentColor={colors.gold}
        />
      )}
      {optional && value !== '' && (
        <PlainButton
          quiet
          label="Clear the date"
          onPress={() => {
            setUnfolded(false);
            onChange('');
          }}
          style={styles.clear}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  field: {
    gap: 6,
  },
  label: {
    fontSize: 11,
    fontWeight: '600',
    letterSpacing: 1.2,
    textTransform: 'uppercase',
    color: colors.mute,
  },
  box: {
    alignSelf: 'flex-start',
    minWidth: 150,
    minHeight: 46,
    justifyContent: 'center',
    paddingHorizontal: 12,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: 10,
    backgroundColor: colors.glass,
  },
  boxOn: {
    borderColor: colors.gold,
  },
  value: {
    fontSize: 16,
    color: colors.ink,
  },
  empty: {
    color: colors.mute,
  },
  clear: {
    alignSelf: 'flex-start',
  },
});
