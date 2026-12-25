import {
  EMPTY_WRITTEN_POINT,
  NODE_LIMITS,
  REALMS,
  TREE_LIMITS,
  type BranchStats,
  type NodeSummary,
  type PersonalTreeSummary,
  type WrittenEntryDraft,
} from '@yggdrasil/shared';
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useAccount } from '../account/AccountProvider';
import { getBranch, getBranches } from '../api';
import { DateField } from '../DateField';
import { today } from '../days';
import { formatDay } from '../format';
import { Actions, Field, Group, GroupLabel, Lead, Note, PickRow, PlainButton } from '../forms';
import { describeError } from '../panels/ui';
import { colors } from '../theme';
import { useResource, type Resource } from '../useResource';
import { fetchStoryline } from './api';
import { useTrees } from './TreesProvider';

type Point = WrittenEntryDraft['points'][number];
type Cause = WrittenEntryDraft['causes'][number];

/** An entry before anything is typed: today, with room for a first point. */
export const newEntryDraft = (): WrittenEntryDraft => ({
  headline: '',
  occurredOn: today(),
  occurredUntil: '',
  points: [EMPTY_WRITTEN_POINT],
  causes: [],
});

function PointFields({
  number,
  point,
  openOn,
  onChange,
  onRemove,
}: {
  number: number;
  point: Point;
  openOn: string;
  onChange: (point: Point) => void;
  onRemove: () => void;
}) {
  return (
    <View style={styles.box}>
      <GroupLabel>Point {number}</GroupLabel>
      <Field
        label="What happened"
        value={point.text}
        onChangeText={(text) => onChange({ ...point, text })}
        multiline
        maxLength={NODE_LIMITS.pointChars}
        hint={`${point.text.length} / ${NODE_LIMITS.pointChars}`}
      />
      <DateField
        label="Date, if it has one"
        value={point.date}
        openOn={openOn}
        optional
        onChange={(date) => onChange({ ...point, date })}
      />
      <Field
        label="Source, if there is one"
        value={point.sourceUrl}
        onChangeText={(sourceUrl) => onChange({ ...point, sourceUrl })}
        placeholder="https://"
        keyboardType="url"
        autoCapitalize="none"
        autoCorrect={false}
      />
      <Actions>
        <PlainButton quiet label="Remove this point" onPress={onRemove} />
      </Actions>
    </View>
  );
}

/** "Loading…", or what went wrong and a way to try again. Null once there is something to show. */
function Waiting({ resource, missing }: { resource: Resource<unknown>; missing?: string }) {
  if (resource.data) return null;
  if (resource.loading) return <Lead>Loading…</Lead>;
  return (
    <>
      <Note
        message={{
          kind: 'error',
          text: resource.error ? describeError(resource.error) : (missing ?? 'There is nothing here.'),
        }}
      />
      <Actions>
        <PlainButton label="Try again" onPress={resource.retry} />
      </Actions>
    </>
  );
}

/** One storyline to look for the cause in: a public one, or one written on the same tree. */
type Source = { id: string; title: string; written: boolean };

/** The entries of one storyline, to pick the cause from. */
function CauseEntries({
  tree,
  source,
  draft,
  onPick,
}: {
  tree: PersonalTreeSummary;
  source: Source;
  draft: WrittenEntryDraft;
  onPick: (node: NodeSummary) => void;
}) {
  const { idToken } = useAccount();
  const { edits } = useTrees();
  const storyline = useResource(
    source.written ? `causes:${tree.id}:${source.id}` : `causes:${source.id}`,
    () =>
      source.written
        ? idToken().then((token) => fetchStoryline(token, tree.id, source.id))
        : getBranch(source.id, 100),
    source.written ? String(edits) : '',
  );

  return (
    <>
      <Lead>
        Which entry of <Text style={styles.strong}>{source.title}</Text>? Only something that
        happened before your entry can have led to it.
      </Lead>
      <Waiting resource={storyline} missing="This storyline could not be found." />
      {storyline.data && (
        <Group>
          {storyline.data.nodes.map((node) => (
            <PickRow
              key={node.id}
              title={node.headline}
              detail={formatDay(node.occurredOn)}
              disabled={
                node.occurredOn > draft.occurredOn ||
                draft.causes.some((cause) => cause.nodeId === node.id)
              }
              onPress={() => onPick(node)}
            />
          ))}
        </Group>
      )}
    </>
  );
}

/** Chooses an entry of another storyline: first the storyline, then the entry. */
function CausePicker({
  tree,
  storylineId,
  draft,
  onPick,
  onCancel,
}: {
  tree: PersonalTreeSummary;
  storylineId: string | null;
  draft: WrittenEntryDraft;
  onPick: (cause: Cause) => void;
  onCancel: () => void;
}) {
  const branches = useResource('branches', getBranches);
  const [source, setSource] = useState<Source | null>(null);

  const written = tree.written.filter((each) => each.id !== storylineId);
  const pinned = branches.data?.filter((branch) => tree.branches.includes(branch.slug)) ?? [];
  const others = branches.data?.filter((branch) => !tree.branches.includes(branch.slug)) ?? [];

  const publicRows = (label: string, list: BranchStats[]) =>
    list.length > 0 && (
      <>
        <GroupLabel>{label}</GroupLabel>
        <Group>
          {list.map((branch) => (
            <PickRow
              key={branch.slug}
              title={branch.title}
              detail={branch.realm ? REALMS[branch.realm].name : undefined}
              color={branch.color}
              onPress={() => setSource({ id: branch.slug, title: branch.title, written: false })}
            />
          ))}
        </Group>
      </>
    );

  return (
    <View style={styles.box}>
      <GroupLabel>What led here</GroupLabel>
      {source ? (
        <CauseEntries
          // Keyed by storyline, so each starts from its own answer.
          key={source.id}
          tree={tree}
          source={source}
          draft={draft}
          onPick={(node) =>
            onPick({
              nodeId: node.id,
              note: '',
              headline: node.headline,
              occurredOn: node.occurredOn,
              storyline: source.title,
            })
          }
        />
      ) : (
        <>
          <Lead>Choose the storyline it happened in.</Lead>
          {written.length > 0 && (
            <>
              <GroupLabel>Written by you</GroupLabel>
              <Group>
                {written.map((each) => (
                  <PickRow
                    key={each.id}
                    title={each.title}
                    color={each.color}
                    onPress={() => setSource({ id: each.id, title: each.title, written: true })}
                  />
                ))}
              </Group>
            </>
          )}
          {publicRows('On this tree', pinned)}
          {publicRows('Everywhere else', others)}
          <Waiting resource={branches} />
        </>
      )}
      <Actions>
        {source && (
          <PlainButton quiet label="← Another storyline" onPress={() => setSource(null)} />
        )}
        <PlainButton quiet label="Cancel" onPress={onCancel} />
      </Actions>
    </View>
  );
}

/** Everything one written entry holds. Only a headline and a date are asked for. */
export function EntryFields({
  tree,
  storylineId,
  draft,
  onChange,
}: {
  tree: PersonalTreeSummary;
  /** The storyline the entry is in. Null while that storyline is being started too. */
  storylineId: string | null;
  draft: WrittenEntryDraft;
  onChange: (draft: WrittenEntryDraft) => void;
}) {
  const [picking, setPicking] = useState(false);
  const { points, causes } = draft;

  return (
    <>
      <Field
        label="Headline"
        value={draft.headline}
        onChangeText={(headline) => onChange({ ...draft, headline })}
        maxLength={NODE_LIMITS.headlineChars}
        hint={`${draft.headline.length} / ${NODE_LIMITS.headlineChars}`}
      />
      <DateField
        label="When it happened"
        value={draft.occurredOn}
        onChange={(occurredOn) => onChange({ ...draft, occurredOn })}
      />
      <DateField
        label="Until, if it took longer"
        value={draft.occurredUntil}
        min={draft.occurredOn || undefined}
        openOn={draft.occurredOn}
        optional
        onChange={(occurredUntil) => onChange({ ...draft, occurredUntil })}
      />

      {points.map((point, index) => (
        <PointFields
          key={index}
          number={index + 1}
          point={point}
          openOn={draft.occurredOn}
          onChange={(next) =>
            onChange({ ...draft, points: points.map((p, i) => (i === index ? next : p)) })
          }
          onRemove={() => onChange({ ...draft, points: points.filter((_, i) => i !== index) })}
        />
      ))}

      {causes.map((cause) => (
        <View key={cause.nodeId} style={styles.box}>
          <GroupLabel>What led here</GroupLabel>
          <View>
            <Text style={styles.causeHeadline}>{cause.headline}</Text>
            <Text style={styles.causeFrom}>
              {cause.storyline} · {formatDay(cause.occurredOn)}
            </Text>
          </View>
          <Field
            label="How it led here, if you want to say"
            value={cause.note}
            onChangeText={(note) =>
              onChange({
                ...draft,
                causes: causes.map((each) => (each === cause ? { ...cause, note } : each)),
              })
            }
            multiline
            maxLength={TREE_LIMITS.causeNoteChars}
          />
          <Actions>
            <PlainButton
              quiet
              label="Remove this link"
              onPress={() => onChange({ ...draft, causes: causes.filter((each) => each !== cause) })}
            />
          </Actions>
        </View>
      ))}
      {picking && (
        <CausePicker
          tree={tree}
          storylineId={storylineId}
          draft={draft}
          onPick={(cause) => {
            onChange({ ...draft, causes: [...causes, cause] });
            setPicking(false);
          }}
          onCancel={() => setPicking(false)}
        />
      )}

      <Actions>
        {points.length < NODE_LIMITS.points && (
          <PlainButton
            quiet
            label={points.length === 0 ? 'Add a point' : 'Add another point'}
            onPress={() => onChange({ ...draft, points: [...points, EMPTY_WRITTEN_POINT] })}
          />
        )}
        {!picking && causes.length < TREE_LIMITS.causes && (
          <PlainButton quiet label="Link what led here" onPress={() => setPicking(true)} />
        )}
      </Actions>
    </>
  );
}

const styles = StyleSheet.create({
  box: {
    gap: 14,
    padding: 14,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: 12,
  },
  strong: {
    color: colors.ink,
  },
  causeHeadline: {
    fontSize: 15.5,
    lineHeight: 21,
    color: colors.ink,
  },
  causeFrom: {
    marginTop: 2,
    fontSize: 12.5,
    color: colors.mute,
  },
});
