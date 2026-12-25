import { NODE_LIMITS } from '@yggdrasil/shared';
import type { ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useAccount } from '../account/AccountProvider';
import { ConfirmEmail, SignInForm } from '../account/AccountScreen';
import { DateField } from '../DateField';
import { today } from '../days';
import { Actions, Field, GroupLabel, Lead, PlainButton, PrimaryButton, Screen } from '../forms';
import { colors, fonts } from '../theme';
import type { PointDraft } from './drafts';

/*
 * What "Add new info" and "Suggest edit" share: the screen that signs a person
 * in first, the fields of one sourced point, and the thank-you once it is sent.
 */

/** The fields of one point: when, what, and where it says so. */
export function PointFields({
  legend,
  point,
  onChange,
  onRemove,
  removeLabel = 'Remove this point',
  openOn,
}: {
  legend: string;
  point: PointDraft;
  onChange: (point: PointDraft) => void;
  onRemove: (() => void) | null;
  removeLabel?: string;
  /** The day the calendar opens on while the point has none. */
  openOn?: string;
}) {
  return (
    <View style={styles.point}>
      <GroupLabel>{legend}</GroupLabel>
      <DateField
        label="Date"
        value={point.date}
        max={today()}
        openOn={openOn}
        onChange={(date) => onChange({ ...point, date })}
      />
      <Field
        label="What happened"
        value={point.text}
        onChangeText={(text) => onChange({ ...point, text })}
        multiline
        maxLength={NODE_LIMITS.pointChars}
        hint={`${point.text.length} / ${NODE_LIMITS.pointChars}`}
      />
      <Field
        label="Source"
        value={point.sourceUrl}
        onChangeText={(sourceUrl) => onChange({ ...point, sourceUrl })}
        placeholder="https://"
        keyboardType="url"
        autoCapitalize="none"
        autoCorrect={false}
        hint="A page that says this. A news report or an official statement is best."
      />
      {onRemove && (
        <Actions>
          <PlainButton quiet label={removeLabel} onPress={onRemove} />
        </Actions>
      )}
    </View>
  );
}

export function SentForReview({ onDone }: { onDone: () => void }) {
  return (
    <>
      <Text style={styles.sent} accessibilityRole="header">
        Sent for review
      </Text>
      <Lead>
        Thank you. Your proposal is waiting for review and will appear on the storyline once it is
        accepted. Nothing on the tree changes until then.
      </Lead>
      <PrimaryButton label="Done" onPress={onDone} />
    </>
  );
}

/**
 * A screen for one proposal form. Asks the person to sign in, or to confirm
 * their email address, before the form itself is shown.
 */
export function ProposalScreen({
  title,
  onClose,
  children,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
}) {
  const { account } = useAccount();

  return (
    <Screen title={title} onClose={onClose}>
      {account.status === 'signedIn' ? (
        account.emailVerified ? (
          children
        ) : (
          <>
            <Lead>Confirm your email address first. Then you can propose changes.</Lead>
            <ConfirmEmail email={account.email} />
          </>
        )
      ) : account.status === 'loading' ? (
        <Lead>Loading…</Lead>
      ) : account.status === 'unconfigured' ? (
        <Lead>This copy of the app has no sign-in set up, so nobody can propose changes from it.</Lead>
      ) : (
        <SignInForm lead="Sign in to propose changes." />
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  point: {
    gap: 14,
    padding: 14,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: 12,
  },
  sent: {
    fontFamily: fonts.serif,
    fontSize: 20,
    color: colors.ink,
  },
});
