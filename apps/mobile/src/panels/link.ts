import { Linking } from 'react-native';

export function openLink(url: string): void {
  // Leaves the app for the phone's browser. Nothing to do if there is none.
  void Linking.openURL(url).catch(() => undefined);
}
