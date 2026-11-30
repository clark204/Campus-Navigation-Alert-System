import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';

import { GoogleButton, OrDivider } from '@/components/google-button';
import { BackLink, Body, Button, Field, Notice, Screen, Title } from '@/components/ui';
import { ApiError, errorMessage } from '@/lib/api';
import { GoogleSignInError, googleIdToken, googleSignInAvailable } from '@/lib/google-sign-in';
import { useSession } from '@/lib/session';
import { useToast } from '@/lib/toasts';

/**
 * Sign in with an ID number or email (POST /api/login), or "Continue with Google" (POST /api/auth/google: existing
 * accounts only). Signing in moves on by itself (root layout).
 */
export default function SignIn() {
  const params = useLocalSearchParams<{ login?: string; notice?: string }>();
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
    <Screen>
      <BackLink />
      <Title>Sign in</Title>
      <Body muted>Use your school ID number or email address.</Body>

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
      <Button title="Forgot password?" variant="link" onPress={() => router.push({ pathname: '/forgot-password', params: { login } })} />

      <Button title="Sign in" loadingTitle="Signing in…" loading={busy} disabled={googleBusy} onPress={submit} />

      {googleSignInAvailable() && (
        <>
          <OrDivider />
          <GoogleButton title="Continue with Google" loading={googleBusy} disabled={busy} onPress={continueWithGoogle} />
        </>
      )}
      <Button title="Create an account" variant="link" center onPress={() => router.replace('/register')} />
    </Screen>
  );
}
