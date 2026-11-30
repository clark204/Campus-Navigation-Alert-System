import { Platform } from 'react-native';

type GoogleModule = typeof import('@react-native-google-signin/google-signin');

// EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID (eas.json, .env): the "Web application" OAuth client of the CNAS-web site. Google
// names it as the audience of the ID token, which the server checks (docs/registration.md "Sign in with Google").
// Read with static dot notation so Expo inlines it.
const WEB_CLIENT_ID = (process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID ?? '').trim();

const FAILED_MESSAGE = 'Google sign-in didn’t work. Please try again, or sign in with your ID number or email.';
const PLAY_SERVICES_MESSAGE = 'Google sign-in needs Google Play services. Update it from the Play Store, or sign in with your ID number or email.';

let loaded: GoogleModule | null | undefined;

/** Google sign-in failed on the phone (before the server); the message is ready to show. */
export class GoogleSignInError extends Error {}

/**
 * The native Google sign-in module, configured once. null in the web preview, without a client ID, and in an APK
 * built before it was added (1.0.5 and older), which has no native part: requiring it there would throw.
 */
function googleModule(): GoogleModule | null {
  if (loaded !== undefined) return loaded;
  loaded = null;
  if (Platform.OS === 'web' || WEB_CLIENT_ID === '') return loaded;
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const google: GoogleModule = require('@react-native-google-signin/google-signin');
    google.GoogleSignin.configure({ webClientId: WEB_CLIENT_ID });
    loaded = google;
  } catch {
    // An older APK without the native module: no Google button.
  }
  return loaded;
}

/** "Continue with Google" and "Link Google" can be offered on this phone. */
export function googleSignInAvailable(): boolean {
  return googleModule() !== null;
}

/**
 * Opens Google's account picker and resolves with the ID token for the server to check, or null when the user backs
 * out. Throws a GoogleSignInError with a message ready to show otherwise. The token is all the app sends; the server decides.
 */
export async function googleIdToken(): Promise<string | null> {
  const google = googleModule();
  if (!google) throw new GoogleSignInError(`${FAILED_MESSAGE} (${WEB_CLIENT_ID === '' ? 'no client id' : 'no module'})`);
  const { GoogleSignin, isErrorWithCode, isSuccessResponse, statusCodes } = google;

  // TEMP diagnostics: the failure reason is appended to the message in all builds until sign-in works on the APK.
  let detail = 'no id token';
  try {
    await GoogleSignin.hasPlayServices({ showPlayServicesUpdateDialog: true });
    // Forget the account picked last time, so the picker always asks (shared phones, picking the wrong account).
    await GoogleSignin.signOut().catch(() => null);

    const response = await GoogleSignin.signIn();
    if (!isSuccessResponse(response)) return null;
    if (response.data.idToken) return response.data.idToken;
  } catch (error) {
    if (isErrorWithCode(error)) {
      if (error.code === statusCodes.SIGN_IN_CANCELLED || error.code === statusCodes.IN_PROGRESS) return null;
      if (error.code === statusCodes.PLAY_SERVICES_NOT_AVAILABLE) throw new GoogleSignInError(PLAY_SERVICES_MESSAGE);
    }
    // DEVELOPER_ERROR (code 10) means this APK's SHA-1 or package isn't an Android client in Google Cloud.
    if (__DEV__) console.warn('[google] sign-in failed:', error);
    detail = isErrorWithCode(error)
      ? `code ${error.code}`
      : `error: ${error instanceof Error ? error.message : String(error)}`.slice(0, 120);
  }
  throw new GoogleSignInError(`${FAILED_MESSAGE} (${detail})`);
}
