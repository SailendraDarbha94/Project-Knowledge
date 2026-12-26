import {
  ONE_VOICE_NOTE,
  OUTLET_KINDS,
  agreeingOutlets,
  checkedNote,
  citationsOf,
  outletUse,
  outletsLabel,
  sourcingOf,
  sourcingSummary,
  strengthOf,
  type NodeDetail,
  type Point,
  type SourcingStrength,
} from '@yggdrasil/shared';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { colors } from '../theme';
import { openLink } from './link';

/*
 * Where an entry comes from: who published the pages its points rest on, and
 * how many separate outlets that makes. The counting and the wording are in
 * `@yggdrasil/shared`, so the website says the same.
 */

const BAR_HEIGHTS = [5, 8, 11];

/** Three bars, as many lit as the sourcing is wide. The words beside it say the same. */
function Bars({ strength, color }: { strength: SourcingStrength; color: string }) {
  return (
    <View style={styles.bars} importantForAccessibility="no" accessibilityElementsHidden>
      {BAR_HEIGHTS.map((height, index) => (
        <View
          key={height}
          style={[styles.bar, { height }, index < strength && { backgroundColor: color }]}
        />
      ))}
    </View>
  );
}

/** How many outlets an entry draws on, small enough for a list or the line under a headline. */
export function SourceMeter({ count, color }: { count: number; color: string }) {
  return (
    <View
      style={styles.meter}
      accessible
      accessibilityLabel={count > 0 ? `Drawn from ${outletsLabel(count)}` : 'No sources'}
    >
      <Bars strength={strengthOf(count)} color={color} />
      <Text style={styles.meterText}>{outletsLabel(count)}</Text>
    </View>
  );
}

/**
 * The pages one point cites, each under its outlet's name, and how many
 * outlets that is when more than one. Goes inside the point's own text, so it
 * runs on from the sentence.
 */
export function PointSources({ point, color }: { point: Point; color: string }) {
  const citations = citationsOf(point);
  if (citations.length === 0) return null;
  const agreeing = agreeingOutlets(point);
  return (
    <>
      {agreeing > 1 && (
        <Text style={[styles.agree, { color }]}>
          {'  '}
          {agreeing} outlets agree
        </Text>
      )}
      {citations.map(({ url, outlet }) => (
        <Text
          key={url}
          style={styles.source}
          accessibilityRole="link"
          accessibilityLabel={`Source: ${outlet.name}`}
          onPress={() => openLink(url)}
        >
          {'  '}
          {outlet.name} ↗
        </Text>
      ))}
    </>
  );
}

/**
 * The sources of one entry: every outlet, what kind of place it is, how much
 * of the entry leans on it, and its pages.
 */
export function Sources({
  node,
  writer,
}: {
  node: Pick<NodeDetail, 'points' | 'provenance' | 'branch'>;
  /** On a personal tree: who wrote the entry, as `checkedNote` takes it. */
  writer?: string | null;
}) {
  const sourcing = sourcingOf(node.points);
  const { color } = node.branch;
  return (
    <View>
      <View style={styles.summary}>
        <Bars strength={sourcing.strength} color={color} />
        <Text style={styles.summaryText}>{sourcingSummary(sourcing)}</Text>
      </View>
      {sourcing.cautions.map((caution) => (
        <Text key={caution} style={styles.caution}>
          {caution}
        </Text>
      ))}
      {sourcing.outlets.map((outlet) => (
        <View key={outlet.id} style={styles.outlet}>
          <View style={styles.outletHead}>
            <Text style={styles.outletName}>{outlet.name}</Text>
            <Text style={styles.outletKind}>{OUTLET_KINDS[outlet.kind]}</Text>
          </View>
          <View style={styles.outletUse}>
            <Text style={styles.outletUseText}>{outletUse(outlet.points, sourcing.points)}</Text>
            {outlet.pages.map((url, index) => (
              <Pressable
                key={url}
                onPress={() => openLink(url)}
                accessibilityRole="link"
                accessibilityLabel={`${outlet.name}, page ${index + 1}`}
                hitSlop={8}
              >
                <Text style={styles.page}>
                  {outlet.pages.length === 1 ? 'page' : `page ${index + 1}`} ↗
                </Text>
              </Pressable>
            ))}
          </View>
        </View>
      ))}
      <Text style={styles.note}>
        {checkedNote(node.provenance, writer)}
        {sourcing.outlets.length > 0 ? ` ${ONE_VOICE_NOTE}` : ''}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  bars: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 2,
    height: 11,
  },
  bar: {
    width: 3,
    borderRadius: 1,
    backgroundColor: 'rgba(255, 255, 255, 0.17)',
  },
  meter: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  meterText: {
    fontSize: 12,
    color: colors.mute,
  },
  agree: {
    fontSize: 12.5,
    fontWeight: '600',
  },
  source: {
    fontSize: 12.5,
    color: colors.gold,
  },
  summary: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 9,
  },
  summaryText: {
    flex: 1,
    // The bars sit on the first line's baseline.
    marginTop: -4,
    fontSize: 15,
    lineHeight: 21,
    color: colors.ink,
  },
  caution: {
    marginTop: 8,
    paddingLeft: 10,
    borderLeftWidth: 2,
    borderLeftColor: colors.gold,
    fontSize: 13.5,
    lineHeight: 19,
    color: '#f3e3bd',
  },
  outlet: {
    marginTop: 12,
    paddingTop: 12,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.line,
  },
  outletHead: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    gap: 12,
  },
  outletName: {
    flexShrink: 1,
    fontSize: 15,
    lineHeight: 20,
    color: colors.ink,
  },
  outletKind: {
    flexShrink: 1,
    fontSize: 12,
    textAlign: 'right',
    color: colors.mute,
  },
  outletUse: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    columnGap: 14,
    rowGap: 6,
    marginTop: 4,
  },
  outletUseText: {
    fontSize: 12.5,
    color: colors.mute,
  },
  page: {
    fontSize: 12.5,
    color: colors.gold,
  },
  note: {
    marginTop: 14,
    paddingTop: 12,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.line,
    fontSize: 12.5,
    lineHeight: 18,
    color: colors.mute,
  },
});
