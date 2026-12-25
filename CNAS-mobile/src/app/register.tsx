import * as DocumentPicker from 'expo-document-picker';
import { router } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { BottomSheet } from '@/components/bottom-sheet';
import { CorDrop } from '@/components/cor-drop';
import { Icon, type IconName } from '@/components/icon';
import { IdCard, StepPath, Tag } from '@/components/pieces';
import { Body, Button, Checkbox, Field, Notice, Screen, Title } from '@/components/ui';
import { openWebsite } from '@/components/web-links';
import { api, ApiError, errorMessage, filePart } from '@/lib/api';
import { PRIVACY_URL } from '@/lib/config';
import { counter, NAME_MAX } from '@/lib/limits';
import { useSession } from '@/lib/session';
import type { CorDraft } from '@/lib/types';
import { colors, fonts, type } from '@/theme';

// Same texts and limits as the web registration (resources/views/pages/register-page, RegistrationService).
const FILE_MESSAGE = 'Please upload your COR as a PDF file (up to 5 MB).';
const MAX_BYTES = 5 * 1024 * 1024;
const SIGN_IN_RETENTION_DAYS = 90;
const STEPS = ['Your COR', 'Your account'];

/** The privacy notice in short (RA 10173). The full one is a page on the website, one tap away. */
const PRIVACY: { icon: IconName; text: string }[] = [
  { icon: 'file', text: 'Your COR is used only to check that you are enrolled at Tagoloan Community College this term. It is deleted as soon as it is read.' },
  { icon: 'user', text: 'We keep your student ID, name, college and email.' },
  { icon: 'calendar', text: 'Your classes are saved only if you say so on the next step. Only you can see them.' },
  { icon: 'shield', text: `Each sign-in is recorded with its time, IP address and device, and kept for ${SIGN_IN_RETENTION_DAYS} days.` },
];

type Picked = DocumentPicker.DocumentPickerAsset;

/**
 * Create account: step 1 uploads the COR with the privacy consent (POST /api/register/cor), step 2 confirms the
 * details and sets the email and password (POST /api/register), then signs in.
 */
export default function Register() {
  const [draft, setDraft] = useState<CorDraft | null>(null);
  const [restartMessage, setRestartMessage] = useState<string | null>(null);

  if (!draft) {
    return (
      <CorStep
        restartMessage={restartMessage}
        onUploaded={(next) => {
          setRestartMessage(null);
          setDraft(next);
        }}
      />
    );
  }

  return (
    <ConfirmStep
      draft={draft}
      onRestart={(message) => {
        setRestartMessage(message);
        setDraft(null);
      }}
    />
  );
}

function CorStep({ restartMessage, onUploaded }: { restartMessage: string | null; onUploaded: (draft: CorDraft) => void }) {
  const [asking, setAsking] = useState(false);
  const [file, setFile] = useState<Picked | null>(null);
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<{ cor?: string; general?: string }>({});

  const pick = async () => {
    const result = await DocumentPicker.getDocumentAsync({ type: 'application/pdf', copyToCacheDirectory: true });
    if (result.canceled) return;
    const asset = result.assets[0];
    // Checked here first so a PDF isn't sent for nothing; the server checks the same things.
    const tooBig = asset.size !== undefined && asset.size > MAX_BYTES;
    setFile(asset);
    setErrors({ cor: tooBig ? FILE_MESSAGE : undefined });
    setAsking(!tooBig);
  };

  /** "I agree": the consent goes with the file, and nothing is sent before it. */
  const upload = async () => {
    setAsking(false);
    const form = new FormData();
    form.append('cor', filePart(file!, 'cor.pdf'));
    form.append('consent', '1');

    setBusy(true);
    setErrors({});
    try {
      onUploaded(await api<CorDraft>('/register/cor', { method: 'POST', body: form, timeoutMs: 60000 }));
    } catch (failure) {
      if (failure instanceof ApiError && failure.status === 422) {
        setErrors({ cor: failure.field('cor'), general: failure.field('cor') ? undefined : (failure.field('consent') ?? failure.message) });
      } else {
        setErrors({ general: errorMessage(failure) });
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen title="Create account">
      <StepPath steps={STEPS} now={0} />
      <View style={styles.tight}>
        <Title>Start with your COR</Title>
        <Body muted>We read it once to check that you are enrolled this term, then we delete it.</Body>
      </View>

      {restartMessage ? <Notice tone="error">{restartMessage}</Notice> : null}
      {errors.general ? <Notice tone="error">{errors.general}</Notice> : null}

      <CorDrop file={file} busy={busy} error={errors.cor} onPick={pick} />
      {file && !errors.cor ? <Button title="Continue" loadingTitle="Checking your COR…" loading={busy} onPress={() => setAsking(true)} /> : null}

      <View>
        <Text style={type.small}>Faculty and staff: the administrator makes your account.</Text>
        <Button title="I already have an account" variant="link" onPress={() => router.replace('/sign-in')} />
      </View>

      <BottomSheet open={asking} title="Before we read your COR" onClose={() => setAsking(false)}>
        <View style={styles.privacy}>
          {PRIVACY.map((line) => (
            <View key={line.icon} style={styles.privacyLine}>
              <Icon name={line.icon} size={24} color={colors.primary} strokeWidth={1.9} />
              <Text style={styles.privacyText}>{line.text}</Text>
            </View>
          ))}
        </View>
        <Button title="Read the full privacy notice" variant="link" onPress={() => openWebsite(PRIVACY_URL)} />
        <Button title="I agree" onPress={upload} />
        <Button title="Not now" variant="quiet" onPress={() => setAsking(false)} />
      </BottomSheet>
    </Screen>
  );
}

function ConfirmStep({ draft, onRestart }: { draft: CorDraft; onRestart: (message: string | null) => void }) {
  const { signIn } = useSession();
  const [editName, setEditName] = useState(false);
  const [names, setNames] = useState({
    first_name: draft.first_name ?? '',
    middle_name: draft.middle_name ?? '',
    last_name: draft.last_name ?? '',
  });
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [saveSchedule, setSaveSchedule] = useState(draft.meeting_count > 0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);
  const [general, setGeneral] = useState<string | null>(null);

  const displayName = [names.first_name, names.middle_name, names.last_name].filter((part) => part.trim() !== '').join(' ');

  const submit = async () => {
    setBusy(true);
    setError(null);
    setGeneral(null);
    try {
      await api('/register', {
        method: 'POST',
        body: {
          draft_token: draft.draft_token,
          // Left out unless edited: the server then keeps the COR's own split.
          ...(editName ? names : {}),
          email: email.trim(),
          password,
          password_confirmation: confirmation,
          save_schedule: saveSchedule,
        },
      });
    } catch (failure) {
      setBusy(false);
      if (failure instanceof ApiError && failure.status === 422) {
        if (failure.field('draft_token')) return onRestart(failure.field('draft_token')!);
        if (failure.field('first_name')) setEditName(true);
        setError(failure);
        // Student ID taken after the upload: no field to show it on.
        if (failure.field('student_id')) setGeneral(failure.field('student_id')!);
      } else {
        setGeneral(errorMessage(failure));
      }
      return;
    }

    try {
      // The account exists now; signing in moves on to "Verify your email" (root layout).
      await signIn(email, password);
    } catch {
      router.replace({ pathname: '/sign-in', params: { login: email.trim(), notice: 'Your account is ready. Sign in to continue.' } });
    }
  };

  return (
    <Screen title="Create account" onBack={() => onRestart(null)}>
      <StepPath steps={STEPS} now={1} />
      <Title>Is this you?</Title>

      <IdCard name={displayName} number={draft.student_id} line={`Student, ${draft.program_code}`} />
      <View style={styles.underCard}>
        <View style={styles.between}>
          <Tag title="COR checked" tone="green" />
          <Button title="Use another COR" variant="link" onPress={() => onRestart(null)} />
        </View>
        {draft.college_name || draft.program_name ? <Text style={type.small}>{[draft.program_name, draft.college_name].filter(Boolean).join(', ')}</Text> : null}
      </View>

      {general ? <Notice tone="error">{general}</Notice> : null}

      {!editName ? (
        <View style={styles.fix}>
          <Button title="Fix how my name is written" variant="link" onPress={() => setEditName(true)} />
        </View>
      ) : (
        <View style={styles.nameBox}>
          <View>
            <Text style={type.row}>Your name</Text>
            <Text style={type.small}>You can change how it is split into first, middle and last name, and write your middle initial out in full.</Text>
          </View>
          {error?.field('first_name') ? <Text style={styles.error}>{error.field('first_name')}</Text> : null}
          <Field label="First name" value={names.first_name} onChangeText={(first_name) => setNames({ ...names, first_name })} autoCapitalize="words" maxLength={NAME_MAX} hint={counter(names.first_name, NAME_MAX)} />
          <Field label="Middle name" value={names.middle_name} onChangeText={(middle_name) => setNames({ ...names, middle_name })} autoCapitalize="words" maxLength={NAME_MAX} hint={counter(names.middle_name, NAME_MAX)} />
          <Field label="Last name" value={names.last_name} onChangeText={(last_name) => setNames({ ...names, last_name })} autoCapitalize="words" maxLength={NAME_MAX} hint={counter(names.last_name, NAME_MAX)} error={error?.field('last_name')} />
        </View>
      )}

      <Field
        label="Email"
        value={email}
        onChangeText={setEmail}
        keyboardType="email-address"
        autoCapitalize="none"
        autoComplete="email"
        textContentType="emailAddress"
        placeholder="example@gmail.com"
        hint="We send a code here to check it is yours."
        error={error?.field('email')}
      />
      <Field
        label="Password"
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
        label="Password again"
        password
        value={confirmation}
        onChangeText={setConfirmation}
        autoCapitalize="none"
        autoComplete="new-password"
        textContentType="newPassword"
      />

      {draft.meeting_count > 0 && (
        <Checkbox checked={saveSchedule} onChange={setSaveSchedule}>
          <Text style={{ fontFamily: fonts.semibold }}>Also save my {draft.meeting_count} classes.</Text> They fill My schedule. You can change or delete them any time.
        </Checkbox>
      )}

      <Button title="Create account" loadingTitle="Creating your account…" loading={busy} onPress={submit} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  tight: { gap: 8 },
  privacy: { gap: 12 },
  privacyLine: { flexDirection: 'row', gap: 12 },
  privacyText: { flex: 1, fontFamily: fonts.regular, fontSize: 16, lineHeight: 23, color: colors.text },
  underCard: { marginTop: -8 },
  between: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  fix: { marginTop: -16 },
  error: { fontFamily: fonts.medium, fontSize: 15, lineHeight: 21, color: colors.error },
  nameBox: { gap: 16 },
});
