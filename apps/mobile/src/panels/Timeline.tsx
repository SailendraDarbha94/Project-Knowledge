import type { BranchDetail } from '@yggdrasil/shared';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { formatDay } from '../format';
import { colors, fonts } from '../theme';
import { SourceMeter } from './sources';

/** A storyline's entries from the newest back, each opening on a tap. */
export function Timeline({
  branch,
  onOpenNode,
}: {
  branch: Pick<BranchDetail, 'color' | 'status' | 'headNodeId' | 'nodes'>;
  onOpenNode: (id: string) => void;
}) {
  return (
    <View style={styles.timeline}>
      {branch.nodes.map((node, index) => {
        const isNow = branch.status === 'active' && node.id === branch.headNodeId;
        return (
          <Pressable
            key={node.id}
            onPress={() => onOpenNode(node.id)}
            accessibilityRole="button"
            style={styles.entry}
          >
            {/* The line down the side joins the entries, as the thread joins its nodes. */}
            <View style={styles.rail}>
              <View
                style={[
                  styles.dot,
                  { borderColor: branch.color },
                  isNow && { backgroundColor: branch.color },
                ]}
              />
              {index < branch.nodes.length - 1 && <View style={styles.line} />}
            </View>
            <View style={styles.entryText}>
              <View style={styles.when}>
                <Text style={[styles.date, { color: branch.color }]}>
                  {isNow ? 'Now · ' : ''}
                  {formatDay(node.occurredOn)}
                </Text>
                {/* How many outlets the entry draws on, so a thinly sourced one shows before it is opened. */}
                {node.outletCount !== undefined && (
                  <SourceMeter count={node.outletCount} color={branch.color} />
                )}
              </View>
              <Text style={styles.headline}>{node.headline}</Text>
            </View>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  timeline: {
    marginTop: 18,
  },
  entry: {
    flexDirection: 'row',
    gap: 12,
  },
  rail: {
    width: 11,
    alignItems: 'center',
  },
  dot: {
    width: 11,
    height: 11,
    marginTop: 3,
    borderWidth: 2,
    borderRadius: 6,
    backgroundColor: colors.void,
  },
  line: {
    flex: 1,
    width: 1,
    backgroundColor: colors.line,
  },
  entryText: {
    flex: 1,
    paddingBottom: 18,
  },
  when: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    columnGap: 12,
    rowGap: 2,
  },
  date: {
    fontSize: 11,
    letterSpacing: 0.9,
    textTransform: 'uppercase',
  },
  headline: {
    marginTop: 3,
    fontFamily: fonts.serif,
    fontSize: 16,
    lineHeight: 21,
    color: colors.ink,
  },
});
