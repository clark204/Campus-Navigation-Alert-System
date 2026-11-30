import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { api, ApiError, errorMessage } from '@/lib/api';
import { GoogleSignInError, googleIdToken, googleSignInAvailable } from '@/lib/google-sign-in';
import { useSession } from '@/lib/session';
import { useToast } from '@/lib/toasts';
import type { User } from '@/lib/types';
import { colors, fonts, radius, space, type } from '@/theme';
import { GoogleButton, GoogleLogo } from './google-button';
import { Button, Notice } from './ui';

/**
 * Account → Google account, like Settings → My account on the web: Link Google (Google's picker, then POST
 * /api/account/google with the ID token; any Google account, even another email) and Unlink (asks first; DELETE).
 * Hidden on phones that can't use Google sign-in, unless an account is already linked (unlinking needs no Google).
 */
export function GoogleAccountCard() {
  const { user, setUser } = useSession();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [confirmUnlink, setConfirmUnlink] = useState(false);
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
      }
      setConfirmUnlink(false);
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
    <View style={[styles.card, linked && styles.cardLinked]}>
      <View style={styles.row}>
        <View style={styles.logo}>
          <GoogleLogo size={22} />
        </View>
        <View style={styles.flex}>
          <Text style={type.label}>{linked ? 'Linked' : 'Not linked'}</Text>
          <Text style={styles.text}>
            {linked
              ? '“Continue with Google” signs in to this account, in the app and on the website.'
              : 'Sign in with one tap. Any Google account works, even one with a different email.'}
          </Text>
        </View>
      </View>

      {error ? <Notice tone="error">{error}</Notice> : null}

      {!linked && <GoogleButton title="Link Google" loading={busy} onPress={link} />}
      {linked &&
        (confirmUnlink ? (
          <View style={styles.confirm} accessibilityLiveRegion="polite">
            <Text style={styles.confirmText}>Unlink Google? You&apos;ll sign in with your ID number or email and password.</Text>
            <Button title="Unlink" variant="danger" loadingTitle="Unlinking…" loading={busy} onPress={unlink} />
            <Button title="Keep it linked" variant="quiet" disabled={busy} onPress={() => setConfirmUnlink(false)} />
          </View>
        ) : (
          <Button title="Unlink" variant="quiet" onPress={() => setConfirmUnlink(true)} />
        ))}

      <Text style={type.small}>Google sends us your Google account ID, name and email only to sign you in. We keep the account ID, nothing else.</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  card: { gap: space.md, padding: space.md, borderRadius: radius.md, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border },
  cardLinked: { borderColor: '#B9D9C3', backgroundColor: colors.safeTint },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  logo: { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.white, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: colors.border },
  text: { fontFamily: fonts.regular, fontSize: 15, lineHeight: 21, color: colors.muted },
  confirm: { gap: space.sm },
  confirmText: { fontFamily: fonts.medium, fontSize: 16, lineHeight: 22, color: colors.text },
});
