import { outletCountOf, type Media, type NodeDetail, type RealmSlug } from '@yggdrasil/shared';
import { useEffect } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { getNode } from '../api';
import { formatCount, formatDay, formatPeriod, hostOf } from '../format';
import { colors, fonts } from '../theme';
import { useResource } from '../useResource';
import { Incoming, openLink, PointItem, Section, Shaped, Steps } from './entry';
import { SourceMeter, Sources } from './sources';
import { Chip, Chips, Pending, Sheet, SheetBar, SheetBody } from './ui';

/** Asks for the form that proposes a change to an entry: more on it, or a correction. */
type Propose = (kind: 'new-info' | 'edit', node: NodeDetail) => void;

function MediaList({ media }: { media: Media[] }) {
  if (media.length === 0) {
    return <Text style={styles.empty}>No images or videos have been added yet.</Text>;
  }
  return (
    <View style={styles.mediaList}>
      {media.map((item) => (
        <Pressable
          key={item.url}
          onPress={() => openLink(item.url)}
          accessibilityRole="link"
          style={styles.media}
        >
          <Text style={styles.mediaIcon}>
            {item.kind === 'youtube' ? '▶' : item.kind === 'image' ? '◩' : '↗'}
          </Text>
          <View style={styles.mediaText}>
            <Text style={styles.mediaTitle}>{item.title}</Text>
            <Text style={styles.mediaHost}>{hostOf(item.url)}</Text>
          </View>
        </Pressable>
      ))}
    </View>
  );
}

function Detail({
  node,
  onOpenNode,
  onOpenBranch,
  onOpenTag,
  onPropose,
}: {
  node: NodeDetail;
  onOpenNode: (id: string) => void;
  onOpenBranch: (slug: string) => void;
  onOpenTag: (slug: string) => void;
  onPropose: Propose;
}) {
  const { branch } = node;
  const outletCount = outletCountOf(node.points);
  return (
    <SheetBody>
      <Text style={styles.entryLine}>
        Entry {node.seq}
        {node.isHead ? ' · where things stand' : ''}
        {node.provenance === 'ai_draft' ? ' · AI-drafted, not yet reviewed' : ''}
        {node.provenance === 'reviewed' ? ' · Checked against its sources by a person' : ''}
        {node.provenance === 'demo' ? ' · Demo data, not verified' : ''}
      </Text>
      <Text style={styles.headline}>{node.headline}</Text>
      <View style={styles.meta}>
        {/* The newest entry says how fresh it is; past entries say when they happened. */}
        <Text style={[styles.date, { color: branch.color }]}>
          {node.isHead
            ? `As of ${formatDay(node.updatedAt)}`
            : formatPeriod(node.occurredOn, node.occurredUntil)}
        </Text>
        <Text style={styles.votes}>▲ {formatCount(node.upvotes)}</Text>
        {/* How widely it is sourced, at a glance; "Sources" below says by whom. */}
        <SourceMeter count={outletCount} color={branch.color} />
      </View>
      {node.tags.length > 0 && (
        <Chips>
          {node.tags.map((tag) => (
            <Chip key={tag.slug} label={`#${tag.slug}`} onPress={() => onOpenTag(tag.slug)} />
          ))}
        </Chips>
      )}
      <View style={styles.actions}>
        {/* New information only ever goes on the newest entry of a running storyline. */}
        {node.isHead && (
          <Pressable
            onPress={() => onPropose('new-info', node)}
            accessibilityRole="button"
            hitSlop={4}
            style={[styles.action, { borderColor: branch.color }]}
          >
            <Text style={[styles.actionText, { color: branch.color }]}>Add new info</Text>
          </Pressable>
        )}
        <Pressable
          onPress={() => onPropose('edit', node)}
          accessibilityRole="button"
          hitSlop={4}
          style={styles.action}
        >
          <Text style={styles.actionText}>Suggest edit</Text>
        </Pressable>
      </View>

      <Section title="What happened">
        {node.points.map((point, index) => (
          <PointItem key={index} point={point} color={branch.color} />
        ))}
        <Shaped node={node} onOpen={(influence) => onOpenNode(influence.toNode.id)} />
      </Section>

      <Section title="Sources" count={outletCount}>
        <Sources node={node} />
      </Section>

      {node.incoming.length > 0 && (
        <Section title="What led here">
          {node.incoming.map((influence) => (
            <Incoming
              key={influence.id}
              influence={influence}
              home={branch.realm}
              onOpenNode={onOpenNode}
              onOpenBranch={onOpenBranch}
            />
          ))}
        </Section>
      )}

      <Section title="Questions" count={node.questionCount}>
        {node.questions.length === 0 ? (
          <Text style={styles.empty}>Nobody has asked anything here yet.</Text>
        ) : (
          node.questions.map((question) => (
            <View key={question.id} style={styles.question}>
              <Text style={styles.questionVotes}>{formatCount(question.upvotes)}</Text>
              <View style={styles.questionText}>
                <Text style={styles.pointBody}>{question.body}</Text>
                <Text style={styles.questionBy}>
                  @{question.authorHandle} · {question.answerCount}{' '}
                  {question.answerCount === 1 ? 'answer' : 'answers'}
                </Text>
              </View>
            </View>
          ))
        )}
      </Section>

      <Section title="Images & videos">
        <MediaList media={node.media} />
      </Section>

      <Steps node={node} onOpenNode={onOpenNode} />
    </SheetBody>
  );
}

/** One entry of a storyline: what happened, what led to it and what it led to. */
export function NodeSheet({
  id,
  height,
  onClose,
  onOpenNode,
  onOpenBranch,
  onOpenTag,
  onShown,
  onPropose,
}: {
  id: string;
  height: number;
  /** Closing an entry lands on its storyline; before the entry has loaded, on the tree. */
  onClose: (branchSlug: string | null) => void;
  onOpenNode: (id: string) => void;
  onOpenBranch: (slug: string) => void;
  onOpenTag: (slug: string) => void;
  /** Told which storyline is on show, so the tree behind can be the one that has it. */
  onShown: (branchSlug: string, realm: RealmSlug | null) => void;
  /** Opens the form for a change to this entry. */
  onPropose: Propose;
}) {
  const resource = useResource(`node:${id}`, () => getNode(id));
  const node = resource.data;

  useEffect(() => {
    if (node) onShown(node.branch.slug, node.branch.realm);
  }, [node, onShown]);

  const close = () => onClose(node?.branch.slug ?? null);

  return (
    <Sheet height={height} accent={node?.branch.color}>
      <SheetBar backLabel={node?.branch.title ?? 'Back'} onBack={close} onClose={close} />
      <Pending resource={resource} missing="This entry could not be found." />
      {node && (
        // Keyed by entry, so stepping to the next one starts at its top.
        <Detail
          key={node.id}
          node={node}
          onOpenNode={onOpenNode}
          onOpenBranch={onOpenBranch}
          onOpenTag={onOpenTag}
          onPropose={onPropose}
        />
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
  meta: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    marginTop: 10,
    marginBottom: 12,
  },
  date: {
    fontSize: 12,
    letterSpacing: 0.9,
    textTransform: 'uppercase',
  },
  votes: {
    fontSize: 12,
    color: colors.mute,
  },
  actions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 14,
  },
  action: {
    minHeight: 34,
    justifyContent: 'center',
    paddingHorizontal: 14,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.18)',
    borderRadius: 999,
  },
  actionText: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.mute,
  },
  pointBody: {
    fontSize: 15,
    lineHeight: 22,
    color: colors.ink,
  },
  empty: {
    fontSize: 14,
    color: colors.mute,
  },
  question: {
    flexDirection: 'row',
    gap: 12,
    marginBottom: 14,
  },
  questionVotes: {
    minWidth: 34,
    fontSize: 13,
    fontWeight: '600',
    textAlign: 'center',
    color: colors.gold,
  },
  questionText: {
    flex: 1,
  },
  questionBy: {
    marginTop: 3,
    fontSize: 12,
    color: colors.mute,
  },
  mediaList: {
    gap: 8,
  },
  media: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 12,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.line,
    borderRadius: 12,
    backgroundColor: colors.glass,
  },
  mediaIcon: {
    width: 22,
    fontSize: 16,
    textAlign: 'center',
    color: colors.gold,
  },
  mediaText: {
    flex: 1,
  },
  mediaTitle: {
    fontSize: 14,
    lineHeight: 19,
    color: colors.ink,
  },
  mediaHost: {
    marginTop: 2,
    fontSize: 12,
    color: colors.mute,
  },
});
