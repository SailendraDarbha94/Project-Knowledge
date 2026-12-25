import type { PersonalTreeSummary, WrittenStoryline } from '@yggdrasil/shared';
import type { TreeRef } from '@yggdrasil/tree';
import { StyleSheet, Text, View } from 'react-native';
import { useAccount } from '../account/AccountProvider';
import { Timeline } from '../panels/Timeline';
import { Eyebrow, Pending, Sheet, SheetBar, SheetBody, SheetButton } from '../panels/ui';
import { colors, fonts } from '../theme';
import { useResource } from '../useResource';
import { fetchStoryline } from './api';
import { useTrees } from './TreesProvider';

/** A storyline written on a personal tree: the panel over the scene, as a public one has. */
export function StorylineSheet({
  at,
  id,
  height,
  treeName,
  mine,
  sharedBy,
  onHome,
  onOpenNode,
  onAdd,
  onEdit,
}: {
  /** The tree it is written on, or the published copy of one. */
  at: TreeRef;
  id: string;
  height: number;
  /** The tree behind the panel, which "back" returns to. */
  treeName: string;
  /** The tree, when it is the reader's own to change. */
  mine: PersonalTreeSummary | undefined;
  /** The handle of its owner, when it is somebody else's. */
  sharedBy: string | null;
  onHome: () => void;
  onOpenNode: (id: string) => void;
  /** Open the forms that add an entry and that change the storyline. */
  onAdd: (storyline: WrittenStoryline) => void;
  onEdit: (storyline: WrittenStoryline) => void;
}) {
  const { idToken } = useAccount();
  const { edits } = useTrees();
  const resource = useResource(
    `written:${at.id}:${id}`,
    () => fetchStoryline(idToken, at, id),
    String(edits),
  );
  const branch = resource.data;
  const own = mine?.written.find((storyline) => storyline.id === id);

  return (
    <Sheet height={height} accent={branch?.color}>
      <SheetBar backLabel={treeName} onBack={onHome} />
      <Pending
        resource={resource}
        missing="This storyline is not on the tree. It may have been deleted."
      />
      {branch && (
        <SheetBody>
          <Eyebrow color={branch.color}>
            {mine ? 'Written by you' : `${sharedBy ? `By @${sharedBy} · ` : ''}Not reviewed`}
            {branch.status === 'concluded' ? ' · concluded' : ''}
          </Eyebrow>
          <Text style={styles.title}>{branch.title}</Text>
          {own && (
            <View style={styles.actions}>
              <SheetButton label="Add an entry" onPress={() => onAdd(own)} />
              <SheetButton label="Edit storyline" onPress={() => onEdit(own)} />
            </View>
          )}
          <Timeline branch={branch} onOpenNode={onOpenNode} />
        </SheetBody>
      )}
    </Sheet>
  );
}

const styles = StyleSheet.create({
  title: {
    marginTop: 6,
    fontFamily: fonts.serif,
    fontSize: 23,
    lineHeight: 28,
    color: colors.ink,
  },
  actions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 12,
  },
});
