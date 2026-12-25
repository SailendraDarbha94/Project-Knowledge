import { StyleSheet, Text } from 'react-native';
import { Actions, Lead, Note, PlainButton, PrimaryButton, useTask } from '../forms';
import { colors } from '../theme';
import { useTrees } from './TreesProvider';

/** Keeps a person away from the reader: one who shared a tree, published one or commented on one. */
export function BlockForm({
  handle,
  onBlocked,
  onCancel,
}: {
  handle: string;
  /** Leaves what they made, which the reader no longer sees. */
  onBlocked: () => void;
  onCancel: () => void;
}) {
  const { block } = useTrees();
  const task = useTask();

  return (
    <>
      <Lead>
        You will no longer see what <Text style={styles.strong}>@{handle}</Text> publishes or writes
        in the community tab, and they cannot like or comment on what you publish. Neither of you
        can share a tree with the other, and what you share now stops being shared. They are not
        told. You can unblock them in your account.
      </Lead>
      <Note message={task.message} />
      <PrimaryButton
        label={task.busy ? 'One moment…' : 'Block'}
        disabled={task.busy}
        onPress={() =>
          void task.run(async () => {
            await block(handle);
            onBlocked();
          })
        }
      />
      <Actions>
        <PlainButton quiet label="Cancel" disabled={task.busy} onPress={onCancel} />
      </Actions>
    </>
  );
}

const styles = StyleSheet.create({
  strong: {
    color: colors.ink,
  },
});
