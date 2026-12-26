import type { TreeSnapshot } from '@yggdrasil/shared';
import { describeView, linkLimit, sharePath, type Focus } from '@yggdrasil/tree';
import { useEffect, useState } from 'react';
import { Alert, Platform, Pressable, Share, StyleSheet, Text, View } from 'react-native';
import { colors } from '../theme';
import { camera } from './camera';
import { siteUrl } from './incoming';
import { shareContent } from './links';

/** How long "Link copied" stays up. */
const SAID_MS = 2600;

/** Somebody who closes the share sheet without sending has not met an error. */
const gaveUp = (error: unknown) => error instanceof Error && error.name === 'AbortError';

/** Only a browser has this: the preview, which has no share sheet on a computer. */
async function copy(text: string): Promise<boolean> {
  const clipboard = (globalThis as { navigator?: { clipboard?: { writeText(text: string): Promise<void> } } })
    .navigator?.clipboard;
  if (!clipboard) return false;
  try {
    await clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

/**
 * Hands the phone's share sheet a link to the tree as it stands: what is
 * open, on which tree, and how the reader has turned and zoomed it. The link
 * is the website's address for the view (`share.ts` in `packages/tree`), so
 * it opens for anybody, with a picture of the tree beside it in a chat.
 */
export function ShareViewButton({ tree, focus }: { tree: TreeSnapshot; focus: Focus }) {
  const [said, setSaid] = useState<string | null>(null);
  useEffect(() => {
    if (!said) return;
    const timer = setTimeout(() => setSaid(null), SAID_MS);
    return () => clearTimeout(timer);
  }, [said]);

  const send = async (link: string) => {
    try {
      await Share.share(shareContent(describeView(tree, focus), link, Platform.OS));
    } catch (error) {
      if (gaveUp(error)) return;
      setSaid((await copy(link)) ? 'Link copied' : 'This view could not be shared');
    }
  };

  const share = () => {
    const path = sharePath(focus, tree, camera.byHand?.() ?? null);
    const link = `${siteUrl()}${path}`;
    const limit = linkLimit(tree, path);
    // A browser has no such question to ask; there the link is only copied.
    if (!limit || Platform.OS === 'web') return void send(link);
    Alert.alert('Share this view', limit, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Share link', onPress: () => void send(link) },
    ]);
  };

  return (
    <View>
      <Pressable
        onPress={share}
        hitSlop={8}
        accessibilityRole="button"
        accessibilityLabel="Share this view"
        style={styles.button}
      >
        {/* Three points joined by two lines: the sign for sharing, as on the website. */}
        <View style={styles.sign}>
          <View style={[styles.line, styles.lineUp]} />
          <View style={[styles.line, styles.lineDown]} />
          <View style={[styles.point, { left: 2.4, top: 6.9 }]} />
          <View style={[styles.point, { left: 11.4, top: 2 }]} />
          <View style={[styles.point, { left: 11.4, top: 11.8 }]} />
        </View>
      </Pressable>
      {said && (
        <Text style={styles.said} accessibilityLiveRegion="polite" numberOfLines={1}>
          {said}
        </Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  button: {
    width: 30,
    height: 30,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.line,
    borderRadius: 15,
    backgroundColor: 'rgba(2, 3, 10, 0.5)',
  },
  sign: {
    width: 18,
    height: 18,
  },
  point: {
    position: 'absolute',
    width: 4.2,
    height: 4.2,
    borderRadius: 2.1,
    backgroundColor: colors.ink,
  },
  line: {
    position: 'absolute',
    left: 6,
    width: 6,
    height: 1.3,
    backgroundColor: colors.ink,
  },
  lineUp: {
    top: 5.9,
    transform: [{ rotate: '-30deg' }],
  },
  lineDown: {
    top: 10.8,
    transform: [{ rotate: '30deg' }],
  },
  // Beside the button, where the header has room, and not over the row of trees below.
  said: {
    position: 'absolute',
    top: 2,
    right: 38,
    minWidth: 96,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.line,
    borderRadius: 999,
    overflow: 'hidden',
    backgroundColor: 'rgba(8, 10, 22, 0.94)',
    fontSize: 12,
    textAlign: 'center',
    color: colors.ink,
  },
});
