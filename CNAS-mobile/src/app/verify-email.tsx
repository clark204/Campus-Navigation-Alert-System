import { useState } from 'react';
import { Text, View } from 'react-native';

import { CodeField } from '@/components/code-field';
import { ResendButton } from '@/components/resend-button';
import { Body, Button, Notice, Screen, Title } from '@/components/ui';
import { api, ApiError, errorMessage } from '@/lib/api';
import { useSession } from '@/lib/session';
import type { User } from '@/lib/types';
import { useToast } from '@/lib/toasts';
import { colors, fonts, type } from '@/theme';

/** "Please wait 42 seconds before asking for a new code." → 42 (EmailCodes::send). */
const waitFrom = (message: string | undefined) => Number(message?.match(/wait (\d+) second/)?.[1] ?? 0);

/**
 * "Verify your email": shown after sign-in while email_verified is false (root layout). The code from the email
 * (POST /api/email/verify, by itself after the sixth number), "Send a new code" (POST /api/email/resend), or "Skip for now", like the web lets an unverified
 * student use the map and alerts.
 */
export default function VerifyEmail() {
  const { user, setUser, signOut, setVerifyLater } = useSession();
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [sending, setSending] = useState(false);
  const [codeError, setCodeError] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);
  const toast = useToast();
  const [resend, setResend] = useState({ key: 0, wait: 0 });

  const verify = async (typed = code) => {
    if (busy) return;
    setBusy(true);
    setCodeError(null);
    setNotice(null);
    try {
      // Answers with the user, email_verified true; the root layout then moves on to Home.
      setUser(await api<User>('/email/verify', { method: 'POST', body: { code: typed } }));
    } catch (failure) {
      if (failure instanceof ApiError && failure.field('code')) setCodeError(failure.field('code')!);
      else setNotice({ tone: 'error', text: errorMessage(failure) });
      setBusy(false);
    }
  };

  const sendAgain = async () => {
    setSending(true);
    setCodeError(null);
    setNotice(null);
    try {
      const result = await api<{ message: string; resend_in: number }>('/email/resend', { method: 'POST' });
      toast(result.message);
      setResend(({ key }) => ({ key: key + 1, wait: result.resend_in }));
      setCode('');
    } catch (failure) {
      const message = failure instanceof ApiError ? failure.field('code') : undefined;
      setNotice({ tone: 'error', text: message ?? errorMessage(failure) });
      const wait = waitFrom(message);
      if (wait > 0) setResend(({ key }) => ({ key: key + 1, wait }));
    } finally {
      setSending(false);
    }
  };

  return (
    <Screen top={<View style={{ height: 12 }} />}>
      <View style={{ gap: 8 }}>
        <Title>Check your email</Title>
        <Body muted>
          We sent a 6-digit code to <Text style={{ fontFamily: fonts.semibold, color: colors.text }}>{user?.email}</Text>. It works for 10 minutes. If it isn’t there, look in spam.
        </Body>
      </View>

      {notice ? <Notice tone={notice.tone}>{notice.text}</Notice> : null}

      <CodeField value={code} onChange={setCode} onDone={verify} error={codeError ?? undefined} />
      <Button title="Verify email" loadingTitle="Checking…" loading={busy} disabled={code.length < 6} onPress={() => verify()} />

      <View>
        <ResendButton key={resend.key} waitSeconds={resend.wait} busy={sending} onPress={sendAgain} />
        <Button title="Skip for now" variant="link" onPress={() => setVerifyLater(true)} />
        <Button title="Not your account? Sign out" variant="link" onPress={signOut} />
      </View>
      <Text style={type.small}>Emergency alerts already work while you wait. Wrong email address? Skip this step, then change it in Account.</Text>
    </Screen>
  );
}
