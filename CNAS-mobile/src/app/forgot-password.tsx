import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Text, View } from 'react-native';

import { CodeField } from '@/components/code-field';
import { Paper, StepPath } from '@/components/pieces';
import { ResendButton } from '@/components/resend-button';
import { Body, Button, Field, goBack, Notice, Screen, Title } from '@/components/ui';
import { api, ApiError, errorMessage } from '@/lib/api';
import { type } from '@/theme';

type Step = 'login' | 'code' | 'password';
const STEPS: Step[] = ['login', 'code', 'password'];

/**
 * Forgot password, the three API steps (docs/registration.md, "Password recovery"):
 * POST /api/password/forgot {login} → /verify-code {login, code} → {reset_token} → /reset {reset_token, password…}.
 * The answers never say whether an account exists, like the web.
 */
export default function ForgotPassword() {
  const params = useLocalSearchParams<{ login?: string }>();
  const [step, setStep] = useState<Step>('login');
  const [login, setLogin] = useState(params.login ?? '');
  const [code, setCode] = useState('');
  const [resetToken, setResetToken] = useState('');
  const [password, setPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [busy, setBusy] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);
  const [notice, setNotice] = useState<{ tone: 'success' | 'error' | 'info'; text: string } | null>(null);
  const [resend, setResend] = useState({ key: 0, wait: 60 });

  const fail = (failure: unknown) => {
    if (failure instanceof ApiError && failure.status === 422) {
      setError(failure);
    } else {
      setError(null);
      setNotice({ tone: 'error', text: errorMessage(failure) });
    }
  };

  const sendCode = async (again = false) => {
    if (again) setSending(true);
    else setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const result = await api<{ message: string; resend_in: number }>('/password/forgot', { method: 'POST', body: { login: login.trim() } });
      setNotice({ tone: 'info', text: result.message });
      setResend(({ key }) => ({ key: key + 1, wait: result.resend_in }));
      setCode('');
      setStep('code');
    } catch (failure) {
      fail(failure);
    } finally {
      setBusy(false);
      setSending(false);
    }
  };

  const checkCode = async (typed = code) => {
    if (busy) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const result = await api<{ reset_token: string; expires_in: number }>('/password/verify-code', {
        method: 'POST',
        body: { login: login.trim(), code: typed },
      });
      setResetToken(result.reset_token);
      setStep('password');
    } catch (failure) {
      fail(failure);
    } finally {
      setBusy(false);
    }
  };

  const save = async () => {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const result = await api<{ message: string }>('/password/reset', {
        method: 'POST',
        body: { reset_token: resetToken, password, password_confirmation: confirmation },
      });
      router.replace({ pathname: '/sign-in', params: { login: login.trim(), notice: result.message } });
    } catch (failure) {
      // The grant expired (15 minutes) or was used: back to the code step, like the web.
      if (failure instanceof ApiError && failure.field('reset_token')) {
        setStep('code');
        setCode('');
        setError(null);
        setNotice({ tone: 'error', text: failure.field('reset_token')! });
      } else {
        fail(failure);
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen title="Forgot password" onBack={step === 'login' ? goBack : () => setStep(step === 'password' ? 'code' : 'login')}>
      <StepPath steps={['Your ID', 'The code', 'New password']} now={STEPS.indexOf(step)} />

      {step === 'login' && (
        <>
          <View style={{ gap: 8 }}>
            <Title>Forgot your password?</Title>
            <Body muted>We send a 6-digit code to the email on your account.</Body>
          </View>
          {notice ? <Notice tone={notice.tone}>{notice.text}</Notice> : null}
          <Field
            label="ID number or email"
            value={login}
            onChangeText={setLogin}
            autoCapitalize="none"
            autoComplete="username"
            placeholder="e.g. 20240001"
            returnKeyType="send"
            onSubmitEditing={() => sendCode()}
            error={error?.field('login')}
          />
          <Button title="Send the code" loadingTitle="Sending…" loading={busy} onPress={() => sendCode()} />
          <NoEmailHelp />
        </>
      )}

      {step === 'code' && (
        <>
          <View style={{ gap: 8 }}>
            <Title>Type the code</Title>
            <Body muted>If it isn’t in your inbox, look in spam, or send a new one.</Body>
          </View>
          {notice ? <Notice tone={notice.tone}>{notice.text}</Notice> : null}
          <CodeField value={code} onChange={setCode} onDone={checkCode} error={error?.field('code') ?? error?.field('login')} />
          <Button title="Continue" loadingTitle="Checking…" loading={busy} disabled={code.length < 6} onPress={() => checkCode()} />
          <View>
            <ResendButton key={resend.key} waitSeconds={resend.wait} busy={sending} onPress={() => sendCode(true)} />
            <Button title="Use a different email or ID" variant="link" onPress={() => setStep('login')} />
          </View>
          <NoEmailHelp />
        </>
      )}

      {step === 'password' && (
        <>
          <View style={{ gap: 8 }}>
            <Title>Choose a new password</Title>
            <Body muted>Your code was right. Save a password only you know within 15 minutes.</Body>
          </View>
          {notice ? <Notice tone={notice.tone}>{notice.text}</Notice> : null}
          <Field
            label="New password"
            password
            value={password}
            onChangeText={setPassword}
            autoCapitalize="none"
            autoComplete="new-password"
            textContentType="newPassword"
            hint="At least 8 characters, with letters and numbers."
            error={error?.field('password')}
          />
          <Field
            label="New password again"
            password
            value={confirmation}
            onChangeText={setConfirmation}
            autoCapitalize="none"
            autoComplete="new-password"
            textContentType="newPassword"
            onSubmitEditing={save}
          />
          <Button title="Save new password" loadingTitle="Saving…" loading={busy} onPress={save} />
          <Text style={type.small}>You will be signed out everywhere, including this app.</Text>
        </>
      )}
    </Screen>
  );
}

/** "Can't access your email?" (web: pages/no-email-access-page). There is no self-service way without email. */
function NoEmailHelp() {
  return (
    <Paper pad>
      <Text style={type.row}>No access to your email?</Text>
      <Text style={[type.small, { marginTop: 4 }]}>
        Go to the TCC NAV administrator with your school ID. They can change the email on your account and give you a temporary password.
      </Text>
    </Paper>
  );
}
