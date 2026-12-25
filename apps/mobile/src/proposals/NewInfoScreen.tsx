import { NODE_LIMITS, type NodeDetail } from '@yggdrasil/shared';
import { useState } from 'react';
import { StyleSheet, Text } from 'react-native';
import { useAccount } from '../account/AccountProvider';
import { DateField } from '../DateField';
import { today } from '../days';
import { formatDay } from '../format';
import { Actions, Choice, Field, Lead, Note, PlainButton, PrimaryButton, useTask } from '../forms';
import { colors } from '../theme';
import { submitNewInfo } from './api';
import { newInfoFrom, type NewInfoDraft, type PointDraft } from './drafts';
import { explainRefusal } from './messages';
import { PointFields, ProposalScreen, SentForReview } from './ProposalScreen';

const KINDS = [
  { value: 'add_to_head', label: 'Add to this entry' },
  { value: 'new_node', label: 'A new development' },
] as const;

/** New information is about now, so a point starts from today. */
const emptyPoint = (): PointDraft => ({ date: today(), text: '', sourceUrl: '' });

function NewInfoForm({ node, onDone }: { node: NodeDetail; onDone: () => void }) {
  const { idToken } = useAccount();
  const room = NODE_LIMITS.points - node.points.length;
  const [kind, setKind] = useState<NewInfoDraft['kind']>(room > 0 ? 'add_to_head' : 'new_node');
  const [headline, setHeadline] = useState('');
  const [occurredOn, setOccurredOn] = useState(today);
  const [points, setPoints] = useState<PointDraft[]>(() => [emptyPoint()]);
  const [sent, setSent] = useState(false);
  const task = useTask();

  const maxPoints = kind === 'add_to_head' ? room : NODE_LIMITS.points;

  const choose = (next: NewInfoDraft['kind']) => {
    setKind(next);
    task.clear();
    // Switching to "add to this entry" may leave less room than there are points.
    if (next === 'add_to_head') setPoints((all) => all.slice(0, Math.max(1, room)));
  };

  const submit = () =>
    void task.run(async () => {
      const change = newInfoFrom({ kind, headline, occurredOn, points });
      try {
        await submitNewInfo(await idToken(), node.id, change);
      } catch (error) {
        throw explainRefusal(error);
      }
      setSent(true);
    });

  if (sent) return <SentForReview onDone={onDone} />;

  return (
    <>
      <Lead>
        Add what has happened since <Text style={styles.strong}>{node.headline}</Text> (as of{' '}
        {formatDay(node.updatedAt)}). Each point needs a date and a source. It is reviewed before
        it appears.
      </Lead>
      {room > 0 && <Choice options={KINDS} value={kind} onChange={choose} disabled={task.busy} />}
      <Lead>
        {kind === 'add_to_head'
          ? `More detail on where things stand. Room for ${room} more ${room === 1 ? 'point' : 'points'}.`
          : `${room > 0 ? '' : 'The newest entry is full, so this goes in as a new development. '}Something new happened. It would become the newest entry.`}
      </Lead>

      {kind === 'new_node' && (
        <>
          <Field
            label="Headline"
            value={headline}
            onChangeText={setHeadline}
            maxLength={NODE_LIMITS.headlineChars}
            hint={`${headline.length} / ${NODE_LIMITS.headlineChars}`}
          />
          <DateField
            label="When it happened"
            value={occurredOn}
            min={node.occurredOn}
            max={today()}
            onChange={setOccurredOn}
          />
        </>
      )}

      {points.map((point, index) => (
        <PointFields
          key={index}
          legend={`Point ${index + 1}`}
          point={point}
          onChange={(next) => setPoints((all) => all.map((p, i) => (i === index ? next : p)))}
          onRemove={
            points.length > 1 ? () => setPoints((all) => all.filter((_, i) => i !== index)) : null
          }
        />
      ))}
      {points.length < maxPoints && (
        <Actions>
          <PlainButton
            quiet
            label="Add another point"
            onPress={() => setPoints((all) => [...all, emptyPoint()])}
          />
        </Actions>
      )}

      <Note message={task.message} />
      <PrimaryButton
        label={task.busy ? 'Sending…' : 'Send for review'}
        onPress={submit}
        disabled={task.busy}
      />
    </>
  );
}

/** "Add new info" on a storyline's newest entry: signs the person in first when needed. */
export function NewInfoScreen({ node, onClose }: { node: NodeDetail; onClose: () => void }) {
  return (
    <ProposalScreen title="Add new info" onClose={onClose}>
      <NewInfoForm node={node} onDone={onClose} />
    </ProposalScreen>
  );
}

const styles = StyleSheet.create({
  strong: {
    color: colors.ink,
  },
});
