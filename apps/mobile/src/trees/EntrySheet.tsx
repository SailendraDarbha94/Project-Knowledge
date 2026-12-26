import { outletCountOf, type NodeDetail, type PersonalTreeSummary } from '@yggdrasil/shared';
import type { TreeRef } from '@yggdrasil/tree';
import { StyleSheet, Text } from 'react-native';
import { useAccount } from '../account/AccountProvider';
import { formatPeriod } from '../format';
import { Incoming, PointItem, Section, Shaped, Steps } from '../panels/entry';
import { Sources } from '../panels/sources';
import { Pending, Sheet, SheetBar, SheetBody, SheetButton } from '../panels/ui';
import { colors, fonts } from '../theme';
import { useResource } from '../useResource';
import { fetchEntry } from './api';
import { useTrees } from './TreesProvider';

/** The storyline an entry leads to, with what says whether it is written on the same tree. */
type Storyline = { slug: string; written: boolean };

/** An entry written on a personal tree: the panel over the scene, as a public one has. */
export function EntrySheet({
  at,
  id,
  slug,
  height,
  mine,
  sharedBy,
  onClose,
  onOpenNode,
  onOpenBranch,
  onEdit,
}: {
  /** The tree it is written on, or the published copy of one. */
  at: TreeRef;
  id: string;
  /** Its storyline, when that is known before the entry has loaded. */
  slug: string | undefined;
  height: number;
  /** The tree, when it is the reader's own to change. */
  mine: PersonalTreeSummary | undefined;
  /** The handle of its owner, when it is somebody else's. */
  sharedBy: string | null;
  /** Closing an entry lands on its storyline; when that is not known, on the tree. */
  onClose: (storylineId: string | null) => void;
  onOpenNode: (id: string, storyline: Storyline) => void;
  onOpenBranch: (storyline: Storyline) => void;
  /** Opens the form that changes the entry. `only`: it is its storyline's only one. */
  onEdit: (node: NodeDetail, only: boolean) => void;
}) {
  const { idToken } = useAccount();
  const { edits } = useTrees();
  const resource = useResource(
    `entry:${at.id}:${id}`,
    () => fetchEntry(idToken, at, id),
    String(edits),
  );
  const node = resource.data;
  const own = node && mine?.written.find((storyline) => storyline.id === node.branch.id);
  const close = () => onClose(node?.branch.slug ?? slug ?? null);

  return (
    <Sheet height={height} accent={node?.branch.color}>
      <SheetBar backLabel={node?.branch.title ?? 'Back'} onBack={close} onClose={close} />
      <Pending
        resource={resource}
        missing="This entry is not on the tree. It may have been deleted."
      />
      {node && (
        // Keyed by entry, so stepping to the next one starts at its top.
        <SheetBody key={node.id}>
          <Text style={styles.entryLine}>
            Entry {node.seq}
            {mine
              ? ' · Written by you'
              : ` · ${sharedBy ? `Written by @${sharedBy}, not` : 'Not'} reviewed`}
          </Text>
          <Text style={styles.headline}>{node.headline}</Text>
          <Text style={[styles.date, { color: node.branch.color }]}>
            {formatPeriod(node.occurredOn, node.occurredUntil)}
          </Text>
          {own && (
            <SheetButton label="Edit entry" onPress={() => onEdit(node, own.nodeCount === 1)} />
          )}

          <Section title="What happened">
            {node.points.length === 0 && (
              <Text style={styles.empty}>
                {own
                  ? 'Nothing more is written here yet. Choose “Edit entry” to add to it.'
                  : 'Nothing more is written here.'}
              </Text>
            )}
            {node.points.map((point, index) => (
              <PointItem key={index} point={point} color={node.branch.color} />
            ))}
            <Shaped
              node={node}
              onOpen={({ toNode, toBranch }) => onOpenNode(toNode.id, toBranch)}
            />
          </Section>

          {/* An entry that is only a headline has nothing to source. */}
          {node.points.length > 0 && (
            <Section title="Sources" count={outletCountOf(node.points)}>
              <Sources node={node} writer={mine ? undefined : sharedBy} />
            </Section>
          )}

          {node.incoming.length > 0 && (
            <Section title="What led here">
              {node.incoming.map((influence) => (
                <Incoming
                  key={influence.id}
                  influence={influence}
                  home={node.branch.realm}
                  onOpenNode={(from) => onOpenNode(from, influence.fromBranch)}
                  onOpenBranch={() => onOpenBranch(influence.fromBranch)}
                />
              ))}
            </Section>
          )}

          <Steps node={node} onOpenNode={(next) => onOpenNode(next, node.branch)} />
        </SheetBody>
      )}
    </Sheet>
  );
}

const styles = StyleSheet.create({
  entryLine: {
    fontSize: 11,
    letterSpacing: 0.4,
    color: colors.mute,
  },
  headline: {
    marginTop: 6,
    fontFamily: fonts.serif,
    fontSize: 23,
    lineHeight: 29,
    color: colors.ink,
  },
  date: {
    marginTop: 10,
    marginBottom: 12,
    fontSize: 12,
    letterSpacing: 0.9,
    textTransform: 'uppercase',
  },
  empty: {
    fontSize: 14,
    lineHeight: 20,
    color: colors.mute,
  },
});
