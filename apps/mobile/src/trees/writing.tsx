import {
  STORYLINE_COLOR_NAMES,
  STORYLINE_COLORS,
  storylineColorSchema,
  TREE_LIMITS,
  writtenEntryDraft,
  writtenEntryFrom,
  type NodeDetail,
  type PersonalTreeSummary,
  type StorylineColor,
  type WrittenStatus,
  type WrittenStoryline,
} from '@yggdrasil/shared';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import {
  CheckRow,
  Delete,
  Field,
  Group,
  GroupLabel,
  Lead,
  Note,
  PrimaryButton,
  Screen,
  useTask,
} from '../forms';
import { colors } from '../theme';
import { EntryFields, newEntryDraft } from './EntryFields';
import { useTrees } from './TreesProvider';
import { entriesWord } from './words';

/*
 * The forms an owner writes with: a storyline with its first entry, a further
 * entry, and changes to either. What is saved is on the tree at once; nobody
 * reviews it.
 */

interface StorylineDraft {
  title: string;
  color: StorylineColor;
  status: WrittenStatus;
}

function StorylineFields({
  draft,
  onChange,
}: {
  draft: StorylineDraft;
  onChange: (draft: StorylineDraft) => void;
}) {
  return (
    <>
      <Field
        label="Title"
        value={draft.title}
        onChangeText={(title) => onChange({ ...draft, title })}
        maxLength={TREE_LIMITS.titleChars}
      />
      <View style={styles.colour}>
        <GroupLabel>Colour</GroupLabel>
        <View style={styles.swatches} accessibilityRole="radiogroup">
          {STORYLINE_COLORS.map((color) => (
            <Pressable
              key={color}
              onPress={() => onChange({ ...draft, color })}
              accessibilityRole="radio"
              accessibilityLabel={STORYLINE_COLOR_NAMES[color]}
              accessibilityState={{ selected: draft.color === color }}
              hitSlop={3}
              style={[styles.swatch, draft.color === color && styles.swatchOn]}
            >
              <View style={[styles.swatchFill, { backgroundColor: color }]} />
            </Pressable>
          ))}
        </View>
      </View>
      <Group>
        <CheckRow
          title="It is over"
          detail="Nothing more will happen in it"
          checked={draft.status === 'concluded'}
          onChange={(over) => onChange({ ...draft, status: over ? 'concluded' : 'active' })}
        />
      </Group>
    </>
  );
}

/** The next colour that no written storyline of the tree has, so that two are not started alike. */
function freshColor(tree: PersonalTreeSummary): StorylineColor {
  const used = new Set(tree.written.map((storyline) => storyline.color));
  return (
    STORYLINE_COLORS.find((color) => !used.has(color)) ??
    STORYLINE_COLORS[tree.written.length % STORYLINE_COLORS.length]
  );
}

/** Starts a storyline, together with its first entry. */
export function WriteStoryline({
  tree,
  onTouched,
  onWritten,
}: {
  tree: PersonalTreeSummary;
  /** Told as soon as there is something that closing would lose. */
  onTouched: () => void;
  onWritten: (storylineId: string) => void;
}) {
  const { writeStoryline } = useTrees();
  const [storyline, setStoryline] = useState<StorylineDraft>(() => ({
    title: '',
    color: freshColor(tree),
    status: 'active',
  }));
  const [entry, setEntry] = useState(newEntryDraft);
  const task = useTask();

  const submit = () =>
    void task.run(async () => {
      if (!storyline.title.trim()) throw new Error('Give the storyline a title.');
      const saved = await writeStoryline(tree.id, { ...storyline, first: writtenEntryFrom(entry) });
      onWritten(saved.storylineId);
    });

  return (
    <>
      <Lead>
        Anything with a timeline. It is yours alone: only you and the people you share{' '}
        <Text style={styles.strong}>{tree.title}</Text> with can read it, and nobody reviews it.
      </Lead>
      <StorylineFields
        draft={storyline}
        onChange={(next) => {
          setStoryline(next);
          onTouched();
        }}
      />
      <Text style={styles.heading}>Its first entry</Text>
      <EntryFields
        tree={tree}
        storylineId={null}
        draft={entry}
        onChange={(next) => {
          setEntry(next);
          onTouched();
        }}
      />
      <Note message={task.message} />
      <PrimaryButton
        label={task.busy ? 'Saving…' : 'Start the storyline'}
        onPress={submit}
        disabled={task.busy}
      />
    </>
  );
}

/** Changes a storyline's title, colour or state, or deletes it. */
export function EditStorylineScreen({
  tree,
  storyline,
  onDeleted,
  onClose,
}: {
  tree: PersonalTreeSummary;
  storyline: WrittenStoryline;
  onDeleted: () => void;
  onClose: () => void;
}) {
  const { changeStoryline, removeStoryline } = useTrees();
  const [draft, setDraft] = useState<StorylineDraft>(() => ({
    title: storyline.title,
    color: storylineColorSchema.catch(STORYLINE_COLORS[0]).parse(storyline.color),
    status: storyline.status,
  }));
  const task = useTask();

  const submit = () =>
    void task.run(async () => {
      if (!draft.title.trim()) throw new Error('A storyline needs a title.');
      await changeStoryline(tree.id, storyline.id, draft);
      onClose();
    });

  return (
    <Screen title="Edit storyline" onClose={onClose}>
      <StorylineFields draft={draft} onChange={setDraft} />
      <Note message={task.message} />
      <PrimaryButton
        label={task.busy ? 'Saving…' : 'Save'}
        onPress={submit}
        disabled={task.busy}
      />
      <Delete
        label="Delete this storyline"
        question={`Delete “${storyline.title}” with its ${entriesWord(storyline.nodeCount)}?`}
        busy={task.busy}
        onDelete={() =>
          void task.run(async () => {
            await removeStoryline(tree.id, storyline.id);
            onDeleted();
          })
        }
      />
    </Screen>
  );
}

/** Adds an entry to a storyline. Its date decides where in the storyline it goes. */
export function AddEntryScreen({
  tree,
  storyline,
  onClose,
}: {
  tree: PersonalTreeSummary;
  storyline: WrittenStoryline;
  onClose: () => void;
}) {
  const { writeEntry } = useTrees();
  const [draft, setDraft] = useState(newEntryDraft);
  const [touched, setTouched] = useState(false);
  const task = useTask();

  const submit = () =>
    void task.run(async () => {
      await writeEntry(tree.id, storyline.id, writtenEntryFrom(draft));
      onClose();
    });

  return (
    <Screen title="Add an entry" unsaved={touched} onClose={onClose}>
      <Lead>
        To <Text style={styles.strong}>{storyline.title}</Text>. Entries run in the order of their
        dates, so you can add one from any time.
      </Lead>
      <EntryFields
        tree={tree}
        storylineId={storyline.id}
        draft={draft}
        onChange={(next) => {
          setDraft(next);
          setTouched(true);
        }}
      />
      <Note message={task.message} />
      <PrimaryButton
        label={task.busy ? 'Saving…' : 'Add the entry'}
        onPress={submit}
        disabled={task.busy}
      />
    </Screen>
  );
}

/** Changes an entry, or deletes it. */
export function EditEntryScreen({
  tree,
  node,
  only,
  onDeleted,
  onClose,
}: {
  tree: PersonalTreeSummary;
  node: NodeDetail;
  /** Whether it is its storyline's only entry, which can go only with the storyline. */
  only: boolean;
  onDeleted: () => void;
  onClose: () => void;
}) {
  const { changeEntry, removeEntry } = useTrees();
  const [draft, setDraft] = useState(() => writtenEntryDraft(node));
  const [touched, setTouched] = useState(false);
  const task = useTask();

  const submit = () =>
    void task.run(async () => {
      await changeEntry(tree.id, node.id, writtenEntryFrom(draft));
      onClose();
    });

  return (
    <Screen title="Edit entry" unsaved={touched} onClose={onClose}>
      <EntryFields
        tree={tree}
        storylineId={node.branch.id}
        draft={draft}
        onChange={(next) => {
          setDraft(next);
          setTouched(true);
        }}
      />
      <Note message={task.message} />
      <PrimaryButton
        label={task.busy ? 'Saving…' : 'Save'}
        onPress={submit}
        disabled={task.busy}
      />
      {only ? (
        <Lead>This is the storyline’s only entry. To be rid of it, delete the storyline.</Lead>
      ) : (
        <Delete
          label="Delete this entry"
          question={`Delete “${node.headline}”?`}
          busy={task.busy}
          onDelete={() =>
            void task.run(async () => {
              await removeEntry(tree.id, node.id);
              onDeleted();
            })
          }
        />
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  strong: {
    color: colors.ink,
  },
  heading: {
    marginTop: 6,
    fontSize: 16,
    fontWeight: '600',
    color: colors.ink,
  },
  colour: {
    gap: 8,
  },
  swatches: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  swatch: {
    width: 34,
    height: 34,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: 'transparent',
    borderRadius: 17,
  },
  swatchOn: {
    borderColor: colors.ink,
  },
  swatchFill: {
    width: 24,
    height: 24,
    borderRadius: 12,
  },
});
