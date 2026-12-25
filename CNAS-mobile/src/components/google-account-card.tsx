import { useState } from 'react';
import { Text } from 'react-native';

import { api, ApiError, errorMessage } from '@/lib/api';
import { GoogleSignInError, googleIdToken, googleSignInAvailable } from '@/lib/google-sign-in';
import { useSession } from '@/lib/session';
import { useToast } from '@/lib/toasts';
import type { User } from '@/lib/types';
import { type } from '@/theme';
import { BottomSheet } from './bottom-sheet';
import { GoogleButton, GoogleLogo } from './google-button';
import { Row } from './pieces';
import { Body, Button, Notice } from './ui';

/**
 * Account → Google account, like Settings → My account on the web, as a row that opens a sheet: Link Google (Google's picker, then POST
 * /api/account/google with the ID token; any Google account, even another email) and Unlink (asks first; DELETE).
 * Hidden on phones that can't use Google sign-in, unless an account is already linked (unlinking needs no Google).
 */
export function GoogleAccountRow() {
  const { user, setUser } = useSession();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const linked = !!user?.google_linked;

  if (!user || (!linked && !googleSignInAvailable())) return null;

  const run = async (action: () => Promise<{ message: string; user: User } | null>) => {
    setBusy(true);
    setError(null);
    try {
      const result = await action();
      if (result) {
        setUser(result.user);
        toast(result.message);
        setOpen(false);
      }
    } catch (failure) {
      if (failure instanceof ApiError) setError(failure.field('id_token') ?? failure.message);
      else setError(failure instanceof GoogleSignInError ? failure.message : errorMessage(failure));
    } finally {
      setBusy(false);
    }
  };

  const link = () =>
    run(async () => {
      const idToken = await googleIdToken();
      return idToken ? api<{ message: string; user: User }>('/account/google', { method: 'POST', body: { id_token: idToken } }) : null;
    });

  const unlink = () => run(() => api<{ message: string; user: User }>('/account/google', { method: 'DELETE' }));

  return (
    <>
      <Row
        icon={<GoogleLogo size={22} />}
        title="Google account"
        detail={linked ? 'Linked. “Continue with Google” works.' : 'Not linked'}
        onPress={() => {
          setError(null);
          setOpen(true);
        }}
      />
      <BottomSheet open={open} title={linked ? 'Unlink Google?' : 'Link your Google account'} onClose={() => setOpen(false)}>
        <Body muted>
          {linked
            ? 'You will sign in with your ID number or email and your password.'
            : 'Sign in with one tap, here and on the website. Any Google account works, even one with a different email.'}
        </Body>
        {error ? <Notice tone="error">{error}</Notice> : null}
        {linked ? <Button title="Unlink" variant="danger" loadingTitle="Unlinking…" loading={busy} onPress={unlink} /> : <GoogleButton title="Link Google" loading={busy} onPress={link} />}
        <Button title={linked ? 'Keep it linked' : 'Not now'} variant="quiet" disabled={busy} onPress={() => setOpen(false)} />
        <Text style={type.small}>Google sends us your Google account ID, name and email only to sign you in. We keep the account ID, nothing else.</Text>
      </BottomSheet>
    </>
  );
}
