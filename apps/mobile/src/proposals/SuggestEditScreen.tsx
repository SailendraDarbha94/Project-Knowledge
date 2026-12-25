import { NODE_LIMITS, type NodeDetail } from '@yggdrasil/shared';
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useAccount } from '../account/AccountProvider';
import { formatDay } from '../format';
import {
  Actions,
  Field,
  GroupLabel,
  Lead,
  Note,
  PlainButton,
  PrimaryButton,
  useTask,
} from '../forms';
import { colors } from '../theme';
import { submitEdit } from './api';
import { draftOf, nodeEditFrom, type PointDraft } from './drafts';
import { explainRefusal } from './messages';
import { PointFields, ProposalScreen, SentForReview } from './ProposalScreen';

/** How much a person may write about why, as the API allows. */
const REASON_CHARS = 500;

function SuggestEditForm({ node, onDone }: { node: NodeDetail; onDone: () => void }) {
  const { idToken } = useAccount();
  const room = NODE_LIMITS.points - node.points.length;
  /** The published points being corrected, by position. */
  const [changes, setChanges] = useState<ReadonlyMap<number, PointDraft>>(() => new Map());
  const [added, setAdded] = useState<PointDraft[]>([]);
  const [reason, setReason] = useState('');
  const [sent, setSent] = useState(false);
  const task = useTask();

  const setChange = (index: number, point: PointDraft | null) => {
    if (!changes.has(index)) task.clear();
    setChanges((all) => {
      const next = new Map(all);
      if (point) next.set(index, point);
      else next.delete(index);
      return next;
    });
  };

  const submit = () =>
    void task.run(async () => {
      const change = nodeEditFrom({ changes, added, reason });
      try {
        await submitEdit(await idToken(), node.id, change);
      } catch (error) {
        throw explainRefusal(error);
      }
      setSent(true);
    });

  if (sent) return <SentForReview onDone={onDone} />;

  return (
    <>
      <Lead>
        Correct <Text style={styles.strong}>{node.headline}</Text>. Choose the points that are
        wrong, or add one that is missing. Every changed point needs a date and a source. It is
        reviewed before it appears.
      </Lead>

      {node.points.map((point, index) => {
        const change = changes.get(index);
        return change ? (
          <PointFields
            key={index}
            legend={`Point ${index + 1}, corrected`}
            point={change}
            openOn={node.occurredOn}
            onChange={(next) => setChange(index, next)}
            onRemove={() => setChange(index, null)}
            removeLabel="Keep the original"
          />
        ) : (
          <View key={index} style={styles.point}>
            <GroupLabel>
              Point {index + 1}
              {point.date ? ` · ${formatDay(point.date)}` : ''}
            </GroupLabel>
            <Text style={styles.text}>{point.text}</Text>
            <Actions>
              <PlainButton
                quiet
                label="Correct this"
                accessibilityLabel={`Correct point ${index + 1}`}
                onPress={() => setChange(index, draftOf(point))}
              />
            </Actions>
          </View>
        );
      })}

      {added.map((point, index) => (
        <PointFields
          key={`added-${index}`}
          legend={`New point ${index + 1}`}
          point={point}
          // A missing point belongs to the entry's own time, which may be long ago.
          openOn={node.occurredOn}
          onChange={(next) => setAdded((all) => all.map((p, i) => (i === index ? next : p)))}
          onRemove={() => setAdded((all) => all.filter((_, i) => i !== index))}
        />
      ))}
      {added.length < room ? (
        <Actions>
          <PlainButton
            quiet
            label="Add a missing point"
            onPress={() => {
              task.clear();
              setAdded((all) => [...all, { date: '', text: '', sourceUrl: '' }]);
            }}
          />
        </Actions>
      ) : (
        <Lead>
          {room === 0 ? 'This entry is full, so no point can be added.' : 'No room for more points.'}
        </Lead>
      )}

      <Field
        label="Why"
        value={reason}
        onChangeText={setReason}
        multiline
        maxLength={REASON_CHARS}
        hint="What was wrong or missing, for the reviewer."
      />

      <Note message={task.message} />
      <PrimaryButton
        label={task.busy ? 'Sending…' : 'Send for review'}
        onPress={submit}
        disabled={task.busy}
      />
    </>
  );
}

/** "Suggest edit" on any entry: signs the person in first when needed. */
export function SuggestEditScreen({ node, onClose }: { node: NodeDetail; onClose: () => void }) {
  return (
    <ProposalScreen title="Suggest edit" onClose={onClose}>
      <SuggestEditForm node={node} onDone={onClose} />
    </ProposalScreen>
  );
}

const styles = StyleSheet.create({
  strong: {
    color: colors.ink,
  },
  point: {
    gap: 8,
    paddingBottom: 14,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.line,
  },
  text: {
    fontSize: 15,
    lineHeight: 22,
    color: colors.ink,
  },
});
