import { Linking, StyleSheet, Text } from 'react-native';
import { useAccount } from './AccountProvider';

/**
 * Where to write to object to a moderator's decision: the sentence that ends
 * whatever tells somebody that their account is suspended or that something
 * of theirs was taken down. It goes inside that text, and the address opens
 * the phone's email app. Nothing when the server names no address.
 */
export function ObjectTo() {
  const { account } = useAccount();
  const address = account.status === 'signedIn' ? account.me?.moderationEmail : null;
  if (!address) return null;
  return (
    <>
      {' '}
      If you think this is wrong, write to{' '}
      <Text
        style={styles.address}
        accessibilityRole="link"
        // No email app to open it: the address is there to read.
        onPress={() => void Linking.openURL(`mailto:${address}`).catch(() => {})}
      >
        {address}
      </Text>
      .
    </>
  );
}

const styles = StyleSheet.create({
  address: { textDecorationLine: 'underline' },
});
