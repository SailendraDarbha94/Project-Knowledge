import {
  REALMS,
  type IncomingInfluence,
  type NodeDetail,
  type OutgoingInfluence,
  type Point,
  type RealmSlug,
} from '@yggdrasil/shared';
import type { ReactNode } from 'react';
import { Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import { formatDay, hostOf } from '../format';
import { colors, fonts } from '../theme';

/*
 * What the panel of an entry is made of, whether it is on the public trees or
 * written on somebody's own.
 */

export function openLink(url: string): void {
  // Leaves the app for the phone's browser. Nothing to do if there is none.
  void Linking.openURL(url).catch(() => undefined);
}

/** One dated point, with a link to where it comes from when it says. */
export function PointItem({ point, color }: { point: Point; color: string }) {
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

export function Section({
  title,
  count,
  children,
}: {
  title: string;
  count?: number;
  children: ReactNode;
}) {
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

/** The entries elsewhere that this one went on to shape. Nothing when there are none. */
export function Shaped({
  node,
  onOpen,
}: {
  node: Pick<NodeDetail, 'outgoing' | 'branch'>;
  onOpen: (influence: OutgoingInfluence) => void;
}) {
  if (node.outgoing.length === 0) return null;
  return (
    <View style={styles.shaped}>
      <Text style={styles.shapedLabel}>This went on to shape</Text>
      {node.outgoing.map((influence) => (
        <Pressable
          key={influence.id}
          onPress={() => onOpen(influence)}
          accessibilityRole="button"
          style={[styles.shapedLink, { borderColor: influence.toBranch.color }]}
        >
          <Text style={[styles.shapedText, { color: influence.toBranch.color }]}>
            {influence.toBranch.title}
            {influence.toBranch.realm && influence.toBranch.realm !== node.branch.realm
              ? ` · ${REALMS[influence.toBranch.realm].name}`
              : ''}
          </Text>
        </Pressable>
      ))}
    </View>
  );
}

/** A cause from another storyline that shaped this entry. */
export function Incoming({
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
      {/* On a personal tree, how it led here need not be said. */}
      {influence.summary ? <Text style={styles.summary}>{influence.summary}</Text> : <View style={styles.gap} />}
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

/** The entries before and after this one, in its own storyline. */
export function Steps({
  node,
  onOpenNode,
}: {
  node: Pick<NodeDetail, 'olderNodeId' | 'newerNodeId'>;
  onOpenNode: (id: string) => void;
}) {
  return (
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
  );
}

const styles = StyleSheet.create({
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
  gap: {
    height: 10,
  },
});
