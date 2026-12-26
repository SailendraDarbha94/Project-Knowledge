import { useState, type ReactNode } from 'react';
import {
  Keyboard,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  type StyleProp,
  type TextInputProps,
  type ViewStyle,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, fonts } from './theme';

/*
 * What the app's forms are made of: a screen that slides up over the tree, a
 * labelled field, the buttons, and the line that says how the last action went.
 */

/** What a form last told the person: a problem, or a plain confirmation. */
export type Message = { kind: 'error' | 'info'; text: string } | null;

/**
 * Runs one action at a time for a form: marks it busy meanwhile and reports
 * the outcome in words: `done`, or what the work itself has to say.
 */
export function useTask() {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<Message>(null);

  const run = async (work: () => Promise<string | void>, done?: string) => {
    setBusy(true);
    setMessage(null);
    try {
      const text = (await work()) ?? done;
      if (text) setMessage({ kind: 'info', text });
    } catch (error) {
      setMessage({
        kind: 'error',
        text: error instanceof Error ? error.message : 'Something went wrong. Try again.',
      });
    } finally {
      setBusy(false);
    }
  };

  return { busy, message, run, clear: () => setMessage(null) };
}

export function Note({
  message,
  children,
}: {
  message: Message;
  /** More of the same sentence, such as a link at its end. */
  children?: ReactNode;
}) {
  if (!message) return null;
  return (
    <Text
      style={[styles.note, message.kind === 'error' && styles.noteError]}
      accessibilityRole={message.kind === 'error' ? 'alert' : undefined}
      accessibilityLiveRegion="polite"
    >
      {message.text}
      {children}
    </Text>
  );
}

/**
 * A screen of its own over the tree, for things that are typed into: it takes
 * the whole phone, so the keyboard has room. The phone's back button closes it.
 */
export function Screen({
  title,
  unsaved,
  onClose,
  children,
}: {
  title: string;
  /** Something has been typed that closing would lose, so closing asks first. */
  unsaved?: boolean;
  onClose: () => void;
  children: ReactNode;
}) {
  const insets = useSafeAreaInsets();
  const [asking, setAsking] = useState(false);
  const close = () => {
    if (!unsaved) return onClose();
    Keyboard.dismiss();
    setAsking(true);
  };
  return (
    <Modal visible animationType="slide" onRequestClose={close} statusBarTranslucent>
      {/*
        The keyboard must not hide the field being typed in. An iPhone's list makes room for it and
        scrolls to the field by itself (`automaticallyAdjustKeyboardInsets`). Android draws the app
        under the keyboard, so there the screen gives up that much height, and the list follows.
      */}
      <KeyboardAvoidingView
        style={styles.screen}
        behavior="padding"
        enabled={Platform.OS === 'android'}
      >
        <View style={[styles.screenBar, { paddingTop: insets.top + 10 }]}>
          <Text style={styles.screenTitle} accessibilityRole="header">
            {title}
          </Text>
          <Pressable
            onPress={close}
            hitSlop={12}
            accessibilityRole="button"
            accessibilityLabel="Close"
            style={styles.close}
          >
            <Text style={styles.closeMark}>×</Text>
          </Pressable>
        </View>
        {asking && unsaved && (
          <View style={styles.ask} accessibilityRole="alert">
            <Text style={styles.askText}>Close this? What you typed is not saved.</Text>
            <Actions>
              <PlainButton danger label="Close it" onPress={onClose} />
              <PlainButton label="Keep writing" onPress={() => setAsking(false)} />
            </Actions>
          </View>
        )}
        <ScrollView
          // A screen that turns into another one starts again from its top.
          key={title}
          style={styles.screenBody}
          contentContainerStyle={[styles.screenContent, { paddingBottom: insets.bottom + 32 }]}
          // A tap on a button while the keyboard is up presses the button, not just the keyboard away.
          keyboardShouldPersistTaps="handled"
          automaticallyAdjustKeyboardInsets
        >
          {children}
        </ScrollView>
      </KeyboardAvoidingView>
    </Modal>
  );
}

export function Lead({ children }: { children: ReactNode }) {
  return <Text style={styles.lead}>{children}</Text>;
}

export function Field({
  label,
  hint,
  prefix,
  ...input
}: TextInputProps & {
  label: string;
  /** A line under the field, such as what it accepts. */
  hint?: string;
  /** Shown before what is typed, such as the `@` of a handle. */
  prefix?: string;
}) {
  return (
    <View style={styles.field}>
      <Text style={styles.label}>{label}</Text>
      <View style={styles.inputRow}>
        {prefix && <Text style={styles.prefix}>{prefix}</Text>}
        <TextInput
          accessibilityLabel={label}
          placeholderTextColor={colors.mute}
          selectionColor={colors.gold}
          {...input}
          style={[styles.input, input.multiline && styles.inputTall]}
        />
      </View>
      {hint && <Text style={styles.hint}>{hint}</Text>}
    </View>
  );
}

export function PrimaryButton({
  label,
  onPress,
  disabled,
  style,
}: {
  label: string;
  onPress: () => void;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityState={{ disabled: Boolean(disabled) }}
      style={[styles.primary, disabled && styles.disabled, style]}
    >
      <Text style={styles.primaryText}>{label}</Text>
    </Pressable>
  );
}

/** A lesser action: outlined, or `quiet` for one that is only words. */
export function PlainButton({
  label,
  accessibilityLabel,
  onPress,
  disabled,
  quiet,
  danger,
  style,
}: {
  label: string;
  /** Said by a screen reader instead of the label, where the label needs what is around it. */
  accessibilityLabel?: string;
  onPress: () => void;
  disabled?: boolean;
  quiet?: boolean;
  /** For an action that removes something. */
  danger?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      hitSlop={quiet ? 8 : 2}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ disabled: Boolean(disabled) }}
      style={[quiet ? styles.quiet : styles.plain, disabled && styles.disabled, style]}
    >
      <Text
        style={[quiet ? styles.quietText : styles.plainText, danger && { color: colors.danger }]}
      >
        {label}
      </Text>
    </Pressable>
  );
}

/** A row that is ticked or not, such as a storyline that is or is not on a tree. */
export function CheckRow({
  title,
  detail,
  checked,
  onChange,
  disabled,
  color = colors.gold,
}: {
  title: string;
  detail?: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  disabled?: boolean;
  /** The colour of the tick, such as the storyline's own. */
  color?: string;
}) {
  return (
    <Pressable
      onPress={() => onChange(!checked)}
      disabled={disabled}
      accessibilityRole="checkbox"
      accessibilityLabel={title}
      accessibilityState={{ checked, disabled: Boolean(disabled) }}
      style={[styles.checkRow, disabled && styles.disabled]}
    >
      <View style={[styles.box, checked && { borderColor: color, backgroundColor: color }]}>
        {checked && <Text style={styles.tick}>✓</Text>}
      </View>
      <View style={styles.checkText}>
        <Text style={styles.checkTitle}>{title}</Text>
        {detail ? <Text style={styles.hint}>{detail}</Text> : null}
      </View>
    </Pressable>
  );
}

/** A row that opens or picks what it names. */
export function PickRow({
  title,
  detail,
  color,
  onPress,
  disabled,
}: {
  title: string;
  detail?: string;
  /** The storyline's own colour, shown as a dot before its title. */
  color?: string;
  onPress: () => void;
  disabled?: boolean;
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityState={{ disabled: Boolean(disabled) }}
      style={[styles.checkRow, disabled && styles.disabled]}
    >
      {color && <View style={[styles.rowDot, { backgroundColor: color }]} />}
      <View style={styles.checkText}>
        <Text style={styles.checkTitle}>{title}</Text>
        {detail ? <Text style={styles.hint}>{detail}</Text> : null}
      </View>
    </Pressable>
  );
}

/** "Delete …", then the question, then the deed. */
export function Delete({
  label,
  question,
  busy,
  onDelete,
}: {
  label: string;
  question: string;
  busy: boolean;
  onDelete: () => void;
}) {
  const [confirming, setConfirming] = useState(false);
  if (!confirming) {
    return (
      <Actions>
        <PlainButton quiet danger label={label} onPress={() => setConfirming(true)} />
      </Actions>
    );
  }
  return (
    <View style={styles.confirm}>
      <Text style={styles.askText}>{question} This cannot be undone.</Text>
      <Actions>
        <PlainButton danger label="Delete it" disabled={busy} onPress={onDelete} />
        <PlainButton label="Keep it" disabled={busy} onPress={() => setConfirming(false)} />
      </Actions>
    </View>
  );
}

/** A heading over a group of rows. */
export function GroupLabel({ children }: { children: ReactNode }) {
  return <Text style={styles.label}>{children}</Text>;
}

/** Rows that belong together, with a line between each. */
export function Group({ children }: { children: ReactNode }) {
  return <View style={styles.group}>{children}</View>;
}

/** Buttons side by side, wrapping when they do not fit. */
export function Actions({ children }: { children: ReactNode }) {
  return <View style={styles.actions}>{children}</View>;
}

/** One of a few choices, all visible at once. */
export function Choice<T extends string>({
  options,
  value,
  onChange,
  disabled,
}: {
  options: readonly { value: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
  disabled?: boolean;
}) {
  return (
    <View style={[styles.choice, disabled && styles.disabled]} accessibilityRole="radiogroup">
      {options.map((option) => {
        const selected = option.value === value;
        return (
          <Pressable
            key={option.value}
            onPress={() => {
              if (!selected) onChange(option.value);
            }}
            disabled={disabled}
            accessibilityRole="radio"
            accessibilityState={{ selected, disabled: Boolean(disabled) }}
            style={[styles.option, selected && styles.optionOn]}
          >
            <Text style={[styles.optionText, selected && styles.optionTextOn]}>{option.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

/** One of several choices of any length, wrapping when they do not fit beside each other. */
export function Pills<T extends string | null>({
  options,
  value,
  onChange,
  disabled,
}: {
  options: readonly { value: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
  disabled?: boolean;
}) {
  return (
    <View style={[styles.pills, disabled && styles.disabled]} accessibilityRole="radiogroup">
      {options.map((option) => {
        const selected = option.value === value;
        return (
          <Pressable
            key={option.value ?? ''}
            onPress={() => {
              if (!selected) onChange(option.value);
            }}
            disabled={disabled}
            hitSlop={4}
            accessibilityRole="radio"
            accessibilityState={{ selected, disabled: Boolean(disabled) }}
            style={[styles.pill, selected && styles.pillOn]}
          >
            <Text style={[styles.optionText, selected && styles.optionTextOn]}>{option.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: colors.night,
  },
  screenBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    paddingHorizontal: 20,
    paddingBottom: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.line,
  },
  screenTitle: {
    flex: 1,
    fontFamily: fonts.serif,
    fontSize: 22,
    color: colors.ink,
  },
  close: {
    width: 34,
    height: 34,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 17,
    backgroundColor: colors.glass,
  },
  closeMark: {
    fontSize: 22,
    lineHeight: 24,
    color: colors.ink,
  },
  ask: {
    gap: 10,
    paddingHorizontal: 20,
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.line,
  },
  askText: {
    fontSize: 14,
    lineHeight: 20,
    color: colors.danger,
  },
  confirm: {
    gap: 8,
  },
  rowDot: {
    width: 9,
    height: 9,
    borderRadius: 5,
  },
  screenBody: {
    flex: 1,
  },
  screenContent: {
    paddingHorizontal: 20,
    paddingTop: 18,
    gap: 16,
  },
  lead: {
    fontSize: 14.5,
    lineHeight: 21,
    color: colors.mute,
  },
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
  inputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: 10,
    backgroundColor: colors.glass,
  },
  prefix: {
    paddingLeft: 12,
    fontSize: 16,
    color: colors.mute,
  },
  input: {
    flex: 1,
    minHeight: 46,
    paddingHorizontal: 12,
    paddingVertical: 10,
    // Smaller than 16 and an iPhone's browser zooms the page when the field is touched.
    fontSize: 16,
    color: colors.ink,
  },
  inputTall: {
    minHeight: 92,
    textAlignVertical: 'top',
  },
  hint: {
    fontSize: 12,
    lineHeight: 17,
    color: colors.mute,
  },
  note: {
    fontSize: 14,
    lineHeight: 20,
    color: colors.ok,
  },
  noteError: {
    color: colors.danger,
  },
  primary: {
    minHeight: 46,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 18,
    borderRadius: 999,
    backgroundColor: colors.gold,
  },
  primaryText: {
    fontSize: 15,
    fontWeight: '600',
    color: colors.void,
  },
  plain: {
    minHeight: 38,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 14,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: 999,
    backgroundColor: colors.glass,
  },
  plainText: {
    fontSize: 14,
    color: colors.ink,
  },
  quiet: {
    paddingVertical: 4,
  },
  quietText: {
    fontSize: 14,
    color: colors.gold,
  },
  disabled: {
    opacity: 0.5,
  },
  actions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 10,
    rowGap: 12,
  },
  group: {
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: 12,
    overflow: 'hidden',
  },
  checkRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    minHeight: 52,
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.line,
  },
  box: {
    width: 22,
    height: 22,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1.5,
    borderColor: colors.mute,
    borderRadius: 6,
  },
  tick: {
    fontSize: 14,
    lineHeight: 17,
    fontWeight: '700',
    color: colors.void,
  },
  checkText: {
    flex: 1,
    gap: 1,
  },
  checkTitle: {
    fontSize: 15.5,
    color: colors.ink,
  },
  choice: {
    flexDirection: 'row',
    padding: 3,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: 12,
    backgroundColor: colors.glass,
  },
  option: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 38,
    paddingHorizontal: 8,
    borderRadius: 9,
  },
  optionOn: {
    backgroundColor: 'rgba(255, 207, 122, 0.16)',
  },
  pills: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  pill: {
    minHeight: 34,
    justifyContent: 'center',
    paddingHorizontal: 13,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: 999,
    backgroundColor: colors.glass,
  },
  pillOn: {
    borderColor: 'rgba(255, 207, 122, 0.45)',
    backgroundColor: 'rgba(255, 207, 122, 0.16)',
  },
  optionText: {
    fontSize: 13.5,
    textAlign: 'center',
    color: colors.mute,
  },
  optionTextOn: {
    fontWeight: '600',
    color: colors.gold,
  },
});
