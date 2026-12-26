import {
  handleSchema,
  MAX_BLOCKED,
  NODE_ORDERS,
  type NodeOrder,
  type Restriction,
} from '@yggdrasil/shared';
import { useEffect, useState, type ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { formatDay } from '../format';
import {
  Actions,
  Choice,
  Field,
  Lead,
  Note,
  PlainButton,
  PrimaryButton,
  Screen,
  useTask,
} from '../forms';
import { colors } from '../theme';
import { useTrees } from '../trees/TreesProvider';
import { useAccount, type AccountState } from './AccountProvider';
import { authEmulatorUrl, emulatorOutOfReach } from './config';
import { ObjectTo } from './ObjectTo';

type SignedIn = Extract<AccountState, { status: 'signedIn' }>;

/** Sign in, or create an account. The same accounts as on the website. */
export function SignInForm({ lead }: { lead?: string }) {
  const { signIn, signUp, resetPassword } = useAccount();
  const [mode, setMode] = useState<'signIn' | 'signUp'>('signIn');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const task = useTask();
  const creating = mode === 'signUp';

  const submit = () =>
    void task.run(async () => {
      if (!email.trim()) throw new Error('Type your email address.');
      if (!password) throw new Error('Type your password.');
      if (creating && password.length < 8) throw new Error('Choose a password of at least 8 characters.');
      await (creating ? signUp(email, password) : signIn(email, password));
    });

  const forgot = () => {
    if (!email.trim()) {
      void task.run(async () => {
        throw new Error('Type your email address first, then choose "Forgot password?".');
      });
      return;
    }
    // The same words whether or not the address has an account, so this
    // cannot be used to find out who is registered.
    void task.run(
      () => resetPassword(email),
      'If that address has an account, a reset link is on its way.',
    );
  };

  return (
    <>
      <Lead>
        {lead ?? 'Reading needs no account. You will need one to keep trees of your own and to contribute.'}
      </Lead>
      <Field
        label="Email"
        value={email}
        onChangeText={setEmail}
        keyboardType="email-address"
        autoCapitalize="none"
        autoCorrect={false}
        autoComplete="email"
        textContentType="emailAddress"
        returnKeyType="next"
      />
      <Field
        label="Password"
        value={password}
        onChangeText={setPassword}
        secureTextEntry
        autoCapitalize="none"
        autoCorrect={false}
        autoComplete={creating ? 'new-password' : 'current-password'}
        textContentType={creating ? 'newPassword' : 'password'}
        hint={creating ? 'At least 8 characters.' : undefined}
        returnKeyType="go"
        onSubmitEditing={submit}
      />
      <Note message={task.message} />
      <PrimaryButton
        label={task.busy ? 'One moment…' : creating ? 'Create account' : 'Sign in'}
        onPress={submit}
        disabled={task.busy}
      />
      <Actions>
        <PlainButton
          quiet
          label={creating ? 'Have an account? Sign in' : 'New here? Create an account'}
          onPress={() => {
            setMode(creating ? 'signIn' : 'signUp');
            task.clear();
          }}
        />
        {!creating && (
          <PlainButton quiet label="Forgot password?" onPress={forgot} disabled={task.busy} />
        )}
      </Actions>
    </>
  );
}

/** Shown until the person has opened the link Firebase emailed them. */
export function ConfirmEmail({ email }: { email: string }) {
  const { resendVerification, recheck } = useAccount();
  const task = useTask();

  // Once the address is confirmed this whole section disappears, so only the
  // "not yet" case needs words.
  const check = () =>
    void task.run(async () => {
      if (!(await recheck())) {
        throw new Error('Not confirmed yet. Open the link in the email first.');
      }
    });

  return (
    <View style={styles.confirm}>
      <Text style={styles.confirmTitle}>Confirm your email</Text>
      <Text style={styles.confirmText}>
        We sent a link to <Text style={styles.strong}>{email}</Text>. Open it, then come back here.
      </Text>
      {authEmulatorUrl ? (
        <Text style={styles.confirmText}>
          Local test mode: no email is sent. The link is printed in the emulator’s terminal.
        </Text>
      ) : null}
      <Actions>
        <PlainButton label="I’ve confirmed it" onPress={check} disabled={task.busy} />
        <PlainButton
          quiet
          label="Send the link again"
          disabled={task.busy}
          onPress={() =>
            void task.run(resendVerification, 'Sent. Check your inbox and spam folder.')
          }
        />
      </Actions>
      <Note message={task.message} />
    </View>
  );
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <View style={styles.row}>
      <Text style={styles.rowLabel}>{label}</Text>
      {children}
    </View>
  );
}

function HandleRow({ handle }: { handle: string }) {
  const { rename } = useAccount();
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(handle);
  const task = useTask();

  if (!editing) {
    return (
      <Row label="Handle">
        <View style={styles.rowLine}>
          <Text style={styles.value}>@{handle}</Text>
          <PlainButton
            quiet
            label="Change"
            onPress={() => {
              setDraft(handle);
              task.clear();
              setEditing(true);
            }}
          />
        </View>
      </Row>
    );
  }

  const save = () =>
    void task.run(async () => {
      await rename(draft);
      setEditing(false);
    });

  return (
    <Row label="Handle">
      <Field
        label="New handle"
        prefix="@"
        value={draft}
        onChangeText={(text) => setDraft(text.toLowerCase())}
        autoCapitalize="none"
        autoCorrect={false}
        autoFocus
        maxLength={24}
        hint="3 to 24 lower-case letters, digits or underscores."
        returnKeyType="done"
        onSubmitEditing={save}
      />
      <Actions>
        <PlainButton label="Save" onPress={save} disabled={task.busy} />
        <PlainButton quiet label="Cancel" onPress={() => setEditing(false)} disabled={task.busy} />
      </Actions>
      <Note message={task.message} />
    </Row>
  );
}

const NODE_ORDER_LABELS: Record<NodeOrder, string> = {
  newest_at_trunk: 'Newest at the trunk',
  newest_at_tip: 'Newest at the tip',
};

function NodeOrderRow({ nodeOrder }: { nodeOrder: NodeOrder }) {
  const { setNodeOrder } = useAccount();
  const task = useTask();

  return (
    <Row label="Branches">
      <Choice
        options={NODE_ORDERS.map((order) => ({ value: order, label: NODE_ORDER_LABELS[order] }))}
        value={nodeOrder}
        disabled={task.busy}
        onChange={(next) => void task.run(() => setNodeOrder(next))}
      />
      <Text style={styles.small}>
        {nodeOrder === 'newest_at_tip'
          ? 'Each storyline grows outward: the oldest entry by the trunk, the newest at the end.'
          : 'Where things stand sits by the trunk, and the past runs out to the end.'}
      </Text>
      <Note message={task.message} />
    </Row>
  );
}

/** The people this person blocked, with the way to block somebody and to let them back. */
function BlockedRow() {
  const { blocked: handles, loadBlocked, block, unblock } = useTrees();
  const [failed, setFailed] = useState(false);
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState('');
  const task = useTask();

  useEffect(() => {
    loadBlocked().catch(() => setFailed(true));
  }, [loadBlocked]);

  if (!open || !handles) {
    return (
      <Row label="Blocked">
        <View style={styles.rowLine}>
          <Text style={styles.value}>
            {!handles
              ? failed
                ? 'Could not load'
                : 'Loading…'
              : handles.length === 0
                ? 'Nobody'
                : `${handles.length} ${handles.length === 1 ? 'person' : 'people'}`}
          </Text>
          {handles && (
            <PlainButton
              quiet
              label={handles.length === 0 ? 'Block someone' : 'Change'}
              accessibilityLabel={
                handles.length === 0 ? 'Block someone' : 'Change the people you blocked'
              }
              onPress={() => setOpen(true)}
            />
          )}
        </View>
      </Row>
    );
  }

  const add = () =>
    void task.run(async () => {
      const wanted = handleSchema.safeParse(draft.trim().replace(/^@/, '').toLowerCase());
      if (!wanted.success) {
        throw new Error('A handle is 3 to 24 lower-case letters, digits or underscores.');
      }
      await block(wanted.data);
      setDraft('');
    });

  return (
    <Row label="Blocked">
      {handles.map((handle) => (
        <View key={handle} style={styles.rowLine}>
          <Text style={styles.value}>@{handle}</Text>
          <PlainButton
            quiet
            label="Unblock"
            accessibilityLabel={`Unblock @${handle}`}
            disabled={task.busy}
            onPress={() => void task.run(() => unblock(handle))}
          />
        </View>
      ))}
      {handles.length < MAX_BLOCKED && (
        <Field
          label="Handle of the person to block"
          prefix="@"
          value={draft}
          onChangeText={setDraft}
          autoCapitalize="none"
          autoCorrect={false}
          autoComplete="off"
          returnKeyType="done"
          onSubmitEditing={add}
          hint="You do not see what somebody you block publishes or writes in the community tab, and they cannot like or comment on what you publish. You cannot share trees with each other, and what you shared before stops being shared. They are not told."
        />
      )}
      <Actions>
        {handles.length < MAX_BLOCKED && (
          <PlainButton label="Block" onPress={add} disabled={task.busy} />
        )}
        <PlainButton quiet label="Close" onPress={() => setOpen(false)} disabled={task.busy} />
      </Actions>
      <Note message={task.message} />
    </Row>
  );
}

/** Tells somebody that their account is suspended, why, and what they can still do. */
function Suspended({ suspension }: { suspension: Restriction }) {
  return (
    <Note
      message={{
        kind: 'error',
        text:
          `Your account has been suspended since ${formatDay(suspension.since)}. ` +
          `The reason given: “${suspension.reason}” You can read, and delete what is yours, ` +
          'but not add or change anything. Nobody else sees the trees you shared or published, or your comments.',
      }}
    >
      <ObjectTo />
    </Note>
  );
}

/** What deleting removes, and the password that confirms it. */
function DeleteAccountForm({
  email,
  onDeleted,
  onCancel,
}: {
  email: string;
  onDeleted: () => void;
  onCancel: () => void;
}) {
  const { account, deleteAccount, resetPassword } = useAccount();
  const [password, setPassword] = useState('');
  const task = useTask();
  const suspended = account.status === 'signedIn' && Boolean(account.me?.suspension);

  const submit = () =>
    void task.run(async () => {
      if (!password) throw new Error('Type your password to confirm.');
      await deleteAccount(password);
      onDeleted();
    });

  return (
    <View style={[styles.confirm, styles.delete]}>
      <Text style={styles.confirmTitle}>Delete your account</Text>
      <Text style={styles.confirmText}>
        This removes your handle and settings, your own trees, what you published, your likes and
        comments, the suggestions and reports you have sent, and your email address and password.
        It goes from the website too, happens at once and cannot be undone.
        {suspended &&
          ' The suspension stays: an account made with this email address later starts out suspended.'}
      </Text>
      <Field
        label="Your password, to confirm"
        value={password}
        onChangeText={setPassword}
        secureTextEntry
        autoCapitalize="none"
        autoCorrect={false}
        autoComplete="current-password"
        textContentType="password"
        returnKeyType="done"
      />
      <Note message={task.message} />
      <Actions>
        <PlainButton
          danger
          label={task.busy ? 'Deleting…' : 'Delete my account'}
          onPress={submit}
          disabled={task.busy}
        />
        <PlainButton quiet label="Keep my account" onPress={onCancel} disabled={task.busy} />
        <PlainButton
          quiet
          label="Forgot password?"
          disabled={task.busy}
          onPress={() =>
            void task.run(
              () => resetPassword(email),
              'A reset link is on its way. Sign in with the new password, then come back here.',
            )
          }
        />
      </Actions>
    </View>
  );
}

function AccountView({ account, onDeleted }: { account: SignedIn; onDeleted: () => void }) {
  const { signOut, recheck } = useAccount();
  const [deleting, setDeleting] = useState(false);
  const task = useTask();

  return (
    <>
      {account.me?.suspension && <Suspended suspension={account.me.suspension} />}
      {account.me ? (
        <HandleRow handle={account.me.handle} />
      ) : (
        <Row label="Handle">
          <Text style={styles.value}>{account.meFailed ? 'Could not load' : 'Loading…'}</Text>
        </Row>
      )}
      <Row label="Email">
        <View style={styles.rowLine}>
          <Text style={[styles.value, styles.email]} numberOfLines={1}>
            {account.email}
          </Text>
          <Text style={[styles.tag, account.emailVerified && styles.tagOk]}>
            {account.emailVerified ? 'Confirmed' : 'Not confirmed'}
          </Text>
        </View>
      </Row>
      {account.me && (
        <Row label="Trust">
          <Text style={styles.value}>{account.me.trustPoints} points</Text>
        </Row>
      )}
      {account.me && <NodeOrderRow nodeOrder={account.me.nodeOrder} />}
      {account.me && <BlockedRow />}
      {account.meFailed && (
        <View style={styles.confirm}>
          <Text style={[styles.confirmText, { color: colors.danger }]}>
            You are signed in, but the server could not be reached for your account.
          </Text>
          <Actions>
            <PlainButton
              label="Try again"
              disabled={task.busy}
              onPress={() =>
                void task.run(async () => {
                  await recheck();
                })
              }
            />
          </Actions>
        </View>
      )}
      {!account.emailVerified && <ConfirmEmail email={account.email} />}
      <Note message={task.message} />
      {deleting ? (
        <DeleteAccountForm
          email={account.email}
          onDeleted={onDeleted}
          onCancel={() => setDeleting(false)}
        />
      ) : (
        <Actions>
          <PlainButton
            label="Sign out"
            onPress={() => void task.run(signOut)}
            disabled={task.busy}
          />
          <PlainButton
            quiet
            danger
            label="Delete account"
            onPress={() => setDeleting(true)}
            disabled={task.busy}
          />
        </Actions>
      )}
    </>
  );
}

/** The account, over the tree: sign in, or see and change what the account holds. */
export function AccountScreen({ onClose }: { onClose: () => void }) {
  const { account } = useAccount();
  const [deleted, setDeleted] = useState(false);

  if (account.status === 'unconfigured') {
    return (
      <Screen title="Sign-in is not set up" onClose={onClose}>
        <Lead>
          {emulatorOutOfReach
            ? 'The website on this computer signs people in with a local test emulator, which a phone cannot reach, so the app only reads here. The README explains what to do: “Sign-in in the mobile app”.'
            : 'This copy of the app has no Firebase project connected, so it only reads. The README explains how to connect one: “Sign-in in the mobile app”.'}
        </Lead>
      </Screen>
    );
  }
  if (account.status === 'signedIn') {
    return (
      <Screen title="Your account" onClose={onClose}>
        <AccountView account={account} onDeleted={() => setDeleted(true)} />
      </Screen>
    );
  }
  if (deleted) {
    return (
      <Screen title="Your account is deleted" onClose={onClose}>
        <Lead>
          Your account and everything in it are gone. You can go on reading without one.
        </Lead>
        <PrimaryButton label="Close" onPress={onClose} />
      </Screen>
    );
  }
  return (
    <Screen title="Sign in" onClose={onClose}>
      {account.status === 'loading' ? <Lead>Loading…</Lead> : <SignInForm />}
    </Screen>
  );
}

const styles = StyleSheet.create({
  row: {
    gap: 8,
    paddingBottom: 16,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.line,
  },
  rowLabel: {
    fontSize: 11,
    fontWeight: '600',
    letterSpacing: 1.2,
    textTransform: 'uppercase',
    color: colors.mute,
  },
  rowLine: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  value: {
    fontSize: 16,
    color: colors.ink,
  },
  email: {
    flexShrink: 1,
  },
  small: {
    fontSize: 12.5,
    lineHeight: 18,
    color: colors.mute,
  },
  tag: {
    paddingHorizontal: 9,
    paddingVertical: 3,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: 999,
    overflow: 'hidden',
    fontSize: 11.5,
    color: colors.mute,
  },
  tagOk: {
    borderColor: 'rgba(143, 224, 180, 0.4)',
    color: colors.ok,
  },
  confirm: {
    gap: 10,
    padding: 14,
    borderWidth: 1,
    borderColor: 'rgba(255, 207, 122, 0.3)',
    borderRadius: 12,
    backgroundColor: 'rgba(255, 207, 122, 0.06)',
  },
  delete: {
    borderColor: 'rgba(255, 155, 143, 0.35)',
    backgroundColor: 'rgba(255, 155, 143, 0.05)',
  },
  confirmTitle: {
    fontSize: 15,
    fontWeight: '600',
    color: colors.ink,
  },
  confirmText: {
    fontSize: 14,
    lineHeight: 20,
    color: colors.mute,
  },
  strong: {
    color: colors.ink,
  },
});
