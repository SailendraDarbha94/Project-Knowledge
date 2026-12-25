import {
  REALMS,
  type IncomingInfluence,
  type Media,
  type NodeDetail,
  type Point,
  type RealmSlug,
} from '@yggdrasil/shared';
import { useEffect, type ReactNode } from 'react';
import { Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import { getNode } from '../api';
import { formatCount, formatDay, formatPeriod, hostOf } from '../format';
import { colors, fonts } from '../theme';
import { useResource } from '../useResource';
import { Chip, Chips, Pending, Sheet, SheetBar, SheetBody } from './ui';

/** Asks for the form that proposes a change to an entry: more on it, or a correction. */
type Propose = (kind: 'new-info' | 'edit', node: NodeDetail) => void;

function openLink(url: string): void {
  // Leaves the app for the phone's browser. Nothing to do if there is none.
  void Linking.openURL(url).catch(() => undefined);
}

/** One dated point, with a link to where it comes from when it says. */
function PointItem({ point, color }: { point: Point; color: string }) {
  return (
    <View style={styles.point}>
      <View style={[styles.pointMark, { backgroundColor: color }]} />
      <View style={styles.pointText}>
        {point.date && <Text style={styles.pointDate}>{formatDay(point.date)}</Text>}
        <Text style={styles.pointBody}>
          {point.text}
          {point.sourceUrl && (
            <Text
              style={styles.source}
              accessibilityRole="link"
              accessibilityLabel={`Source: ${hostOf(point.sourceUrl)}`}
              onPress={() => openLink(point.sourceUrl!)}
            >
              {'  '}
              {hostOf(point.sourceUrl)} ↗
            </Text>
          )}
        </Text>
      </View>
    </View>
  );
}

function Section({ title, count, children }: { title: string; count?: number; children: ReactNode }) {
  return (
    <View style={styles.section}>
      <Text style={styles.sectionTitle}>
        {title}
        {count !== undefined && <Text style={styles.sectionCount}>  {count}</Text>}
      </Text>
      {children}
    </View>
  );
}

/** A cause from another storyline that shaped this entry. */
function Incoming({
  influence,
  home,
  onOpenNode,
  onOpenBranch,
}: {
  influence: IncomingInfluence;
  /** The realm of the entry being read. */
  home: RealmSlug | null;
  onOpenNode: (id: string) => void;
  onOpenBranch: (slug: string) => void;
}) {
  const { fromBranch, fromNode } = influence;
  // A cause that lives in another realm says so: following it changes trees.
  const elsewhere = fromBranch.realm !== home ? fromBranch.realm : null;
  return (
    <View style={[styles.incoming, { borderLeftColor: fromBranch.color }]}>
      <Text style={[styles.incomingFrom, { color: fromBranch.color }]}>
        Flowing in from{' '}
        <Text style={styles.incomingBranch} onPress={() => onOpenBranch(fromBranch.slug)}>
          {fromBranch.title}
        </Text>
        {elsewhere ? ` · ${REALMS[elsewhere].name}` : ''}
      </Text>
      <Text style={styles.incomingHeadline}>{fromNode.headline}</Text>
      <Text style={styles.when}>{formatDay(fromNode.occurredOn)}</Text>
      <Text style={styles.summary}>{influence.summary}</Text>
      {fromNode.points.map((point, index) => (
        <PointItem key={index} point={point} color={fromBranch.color} />
      ))}
      <Pressable
        onPress={() => onOpenNode(fromNode.id)}
        accessibilityRole="button"
        hitSlop={6}
        style={styles.follow}
      >
        <Text style={[styles.followText, { color: fromBranch.color }]}>Follow this thread →</Text>
      </Pressable>
    </View>
  );
}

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
        {node.outgoing.length > 0 && (
          <View style={styles.shaped}>
            <Text style={styles.shapedLabel}>This went on to shape</Text>
            {node.outgoing.map((influence) => (
              <Pressable
                key={influence.id}
                onPress={() => onOpenNode(influence.toNode.id)}
                accessibilityRole="button"
                style={[styles.shapedLink, { borderColor: influence.toBranch.color }]}
              >
                <Text style={[styles.shapedText, { color: influence.toBranch.color }]}>
                  {influence.toBranch.title}
                  {influence.toBranch.realm && influence.toBranch.realm !== branch.realm
                    ? ` · ${REALMS[influence.toBranch.realm].name}`
                    : ''}
                </Text>
              </Pressable>
            ))}
          </View>
        )}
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

      <View style={styles.steps}>
        {node.olderNodeId ? (
          <Pressable
            onPress={() => onOpenNode(node.olderNodeId!)}
            accessibilityRole="button"
            style={styles.step}
          >
            <Text style={styles.stepText}>← Earlier</Text>
          </Pressable>
        ) : (
          <View />
        )}
        {node.newerNodeId && (
          <Pressable
            onPress={() => onOpenNode(node.newerNodeId!)}
            accessibilityRole="button"
            style={styles.step}
          >
            <Text style={styles.stepText}>Later →</Text>
          </Pressable>
        )}
      </View>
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
  section: {
    marginTop: 24,
  },
  sectionTitle: {
    marginBottom: 12,
    fontSize: 11,
    fontWeight: '600',
    letterSpacing: 1.6,
    textTransform: 'uppercase',
    color: colors.mute,
  },
  sectionCount: {
    fontWeight: '400',
    color: colors.ink,
  },
  point: {
    flexDirection: 'row',
    gap: 12,
    marginBottom: 14,
  },
  pointMark: {
    width: 5,
    height: 5,
    marginTop: 7,
    borderRadius: 3,
    opacity: 0.85,
  },
  pointText: {
    flex: 1,
  },
  pointDate: {
    marginBottom: 2,
    fontSize: 11,
    letterSpacing: 0.6,
    textTransform: 'uppercase',
    color: colors.mute,
  },
  pointBody: {
    fontSize: 15,
    lineHeight: 22,
    color: colors.ink,
  },
  source: {
    fontSize: 12.5,
    color: colors.gold,
  },
  shaped: {
    marginTop: 6,
    gap: 8,
    alignItems: 'flex-start',
  },
  shapedLabel: {
    fontSize: 12,
    color: colors.mute,
  },
  shapedLink: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderWidth: 1,
    borderRadius: 999,
  },
  shapedText: {
    fontSize: 13,
    fontWeight: '600',
  },
  incoming: {
    marginBottom: 18,
    paddingLeft: 14,
    borderLeftWidth: 2,
  },
  incomingFrom: {
    fontSize: 11,
    fontWeight: '600',
    letterSpacing: 1.1,
    textTransform: 'uppercase',
  },
  incomingBranch: {
    textDecorationLine: 'underline',
  },
  incomingHeadline: {
    marginTop: 6,
    fontFamily: fonts.serif,
    fontSize: 18,
    lineHeight: 23,
    color: colors.ink,
  },
  when: {
    marginTop: 3,
    fontSize: 11,
    letterSpacing: 0.6,
    textTransform: 'uppercase',
    color: colors.mute,
  },
  summary: {
    marginTop: 8,
    marginBottom: 12,
    fontSize: 14,
    lineHeight: 20,
    fontStyle: 'italic',
    color: colors.mute,
  },
  follow: {
    alignSelf: 'flex-start',
  },
  followText: {
    fontSize: 13,
    fontWeight: '600',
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
  steps: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 28,
  },
  step: {
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.line,
    borderRadius: 999,
    backgroundColor: colors.glass,
  },
  stepText: {
    fontSize: 14,
    color: colors.ink,
  },
});
