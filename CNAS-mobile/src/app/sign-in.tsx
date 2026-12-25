import { router, useIsFocused, useLocalSearchParams } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useState } from 'react';
import { KeyboardAvoidingView, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { GoogleButton } from '@/components/google-button';
import { NightWalk } from '@/components/night-walk';
import { Button, Field, KEYBOARD_BEHAVIOR, Notice, Title } from '@/components/ui';
import { ApiError, errorMessage } from '@/lib/api';
import { GoogleSignInError, googleIdToken, googleSignInAvailable } from '@/lib/google-sign-in';
import { useSession } from '@/lib/session';
import { useToast } from '@/lib/toasts';
import { colors, space } from '@/theme';

/**
 * Sign in with an ID number or email (POST /api/login), or "Continue with Google" (POST /api/auth/google: existing
 * accounts only). Signing in moves on by itself (root layout).
 */
export default function SignIn() {
  const params = useLocalSearchParams<{ login?: string; notice?: string }>();
  const insets = useSafeAreaInsets();
  const focused = useIsFocused();
  const { signIn, signInWithGoogle } = useSession();
  const [login, setLogin] = useState(params.login ?? '');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [googleBusy, setGoogleBusy] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const toast = useToast();

  // "Password changed. Sign in with the new one." after a reset: a toast, like the web's flash.
  const notice = params.notice;
  useEffect(() => {
    if (notice) toast(notice);
  }, [notice, toast]);

  const submit = async () => {
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      await signIn(login, password);
    } catch (failure) {
      if (failure instanceof ApiError) setError(failure);
      else setMessage(errorMessage(failure));
    } finally {
      setBusy(false);
    }
  };

  // The server checks Google's token and answers 422 on "id_token" with what to show ("No TCC NAV account uses this
  // Google account…"). Backing out of Google's picker isn't an error.
  const continueWithGoogle = async () => {
    setGoogleBusy(true);
    setError(null);
    setMessage(null);
    try {
      const idToken = await googleIdToken();
      if (idToken) await signInWithGoogle(idToken);
    } catch (failure) {
      if (failure instanceof ApiError) setMessage(failure.field('id_token') ?? failure.message);
      else setMessage(failure instanceof GoogleSignInError ? failure.message : errorMessage(failure));
    } finally {
      setGoogleBusy(false);
    }
  };

  // Wrong ID or password comes back on "password" (LoginService); other problems (429, offline) as one message.
  const general = error && error.status !== 422 ? error.message : message;

  return (
    <View style={styles.root}>
      {focused && <StatusBar style="light" />}
      <KeyboardAvoidingView style={styles.flex} behavior={KEYBOARD_BEHAVIOR}>
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <NightWalk />
          <View style={[styles.fold, { paddingBottom: space.xl + insets.bottom }]}>
            <Title>Sign in</Title>
            {general ? <Notice tone="error">{general}</Notice> : null}
            <Field
              label="ID number or email"
              value={login}
              onChangeText={setLogin}
              autoCapitalize="none"
              autoComplete="username"
              textContentType="username"
              placeholder="e.g. 20240001"
              returnKeyType="next"
              error={error?.field('login')}
            />
            <View>
              <Field
                label="Password"
                password
                value={password}
                onChangeText={setPassword}
                autoCapitalize="none"
                autoComplete="current-password"
                textContentType="password"
                placeholder="Enter your password"
                returnKeyType="go"
                onSubmitEditing={submit}
                error={error?.field('password') ?? error?.field('device_name')}
              />
              <View style={styles.forgot}>
                <Button title="Forgot password?" variant="link" onPress={() => router.push({ pathname: '/forgot-password', params: { login } })} />
              </View>
            </View>
            <Button title="Sign in" loadingTitle="Signing in…" loading={busy} disabled={googleBusy} onPress={submit} />
            {googleSignInAvailable() && <GoogleButton title="Continue with Google" loading={googleBusy} disabled={busy} onPress={continueWithGoogle} />}
            <Button title="Create an account" variant="link" center onPress={() => router.replace('/register')} />
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  flex: { flex: 1 },
  content: { flexGrow: 1 },
  fold: { flexGrow: 1, marginTop: -26, paddingHorizontal: space.lg, paddingTop: 24, gap: 16, borderTopLeftRadius: 26, borderTopRightRadius: 26, backgroundColor: colors.bg },
  forgot: { alignSelf: 'flex-end' },
});
