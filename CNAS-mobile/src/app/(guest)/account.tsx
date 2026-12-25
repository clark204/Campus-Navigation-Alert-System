import { Redirect } from 'expo-router';

/** The "Sign in" tab. Its press opens the sign-in page (_layout.tsx); this is only for a link straight to it. */
export default function GuestAccount() {
  return <Redirect href="/sign-in" />;
}
