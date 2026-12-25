import * as WebBrowser from 'expo-web-browser';

/** Opens a CNAS website page in the in-app browser (it shares the phone browser's sign-in). */
export function openWebsite(url: string) {
  WebBrowser.openBrowserAsync(url).catch(() => {});
}
