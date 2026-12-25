import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';

import { settingsStore, type ContactDetails, type EmergencyNumber, type StatusCheck, type SystemStatus, type Term, type Terms } from '@/lib/admin';
import { alertTime } from '@/lib/alert-rules';
import { api, ApiError, errorMessage } from '@/lib/api';
import { useCampusMap } from '@/lib/campus-map';
import { SITE_URL } from '@/lib/config';
import { prepareNavigation } from '@/lib/navigation/engine';
import { useResource } from '@/lib/portal-data';
import { fullName, initials } from '@/lib/roles';
import { useSession } from '@/lib/session';
import { useToast } from '@/lib/toasts';
import { colors, fonts, type } from '@/theme';
import { SignOutButton } from '../account-screen';
import { BottomSheet } from '../bottom-sheet';
import { Icon, type IconName } from '../icon';
import { Chip, Chips, Face, Group, Paper, Row, SwitchRow, Tag } from '../pieces';
import { Body, Button, Field, IconButton, Notice, Screen, Title } from '../ui';
import { openWebsite } from '../web-links';

// The admin's Settings in the app (CNAS-web Api\Admin\SettingsController, docs/settings.md): the same rules and
// messages as the website's Settings page. Map data, photos and QR codes stay on the website.

/** The first 422 message, or the error's own. */
const failureText = (failure: unknown) => (failure instanceof ApiError ? (Object.values(failure.fields)[0] ?? failure.message) : errorMessage(failure));

const isShown = (number: EmergencyNumber) => number.is_visible && !!number.phone;

/** The Settings tab: every row says how it is set now. */
export function SettingsTab() {
  const { user } = useSession();
  const { map } = useCampusMap();
  const now = useResource(settingsStore).data;
  // Each time the tab opens: a page may just have changed something.
  useFocusEffect(
    useCallback(() => {
      settingsStore.load(true);
    }, []),
  );

  const shown = now?.numbers.filter(isShown) ?? [];
  const numbers = shown.length === 0 ? 'None shown yet' : shown.length <= 2 ? shown.map((n) => n.name).join(' and ') : `${shown[0].name}, ${shown[1].name}, and ${shown.length - 2} more`;
  const wrong = now?.status.data.filter((check) => !check.ok).length ?? 0;
  const rooms = map ? prepareNavigation(map).places.filter((place) => place.kind === 'room').length : 0;
  const website = <Icon name="external" size={20} color={colors.faint} strokeWidth={2} />;
  const open = (path: string) => () => openWebsite(`${SITE_URL}/admin/${path}`);

  return (
    <Screen onRefresh={() => settingsStore.load(true)} refreshing={false}>
      <Title>Settings</Title>
      <Group title="Shown to people">
        <Paper>
          <Row first icon="phone" title="Emergency numbers" detail={now ? numbers : 'The numbers people can call'} onPress={() => router.push('/admin/emergency-contacts')} />
          <Row icon="chat" title="Contact details" detail={now ? now.contact.email || now.contact.phone || 'Not filled in yet' : 'How to reach the administrator'} onPress={() => router.push('/admin/contact-details')} />
          <Row icon="megaphone" title="Past alerts" detail="What was sent, and how it ended" onPress={() => router.push('/admin/alert-history')} />
        </Paper>
      </Group>

      <Group title="The school">
        <Paper>
          <Row
            first
            lit={!!now?.terms.warning}
            icon="calendar"
            title="School term"
            detail={now ? (now.terms.current?.label ?? 'None. Students can’t register.') : 'The term students register for'}
            onPress={() => router.push('/admin/academic-term')}
          />
          <Row
            icon="bolt"
            lit={wrong > 0}
            title="System status"
            detail={!now ? 'Whether alerts can reach phones' : wrong === 0 ? 'Everything works' : `${wrong} ${wrong === 1 ? 'thing needs' : 'things need'} attention`}
            end={now && wrong === 0 ? <Icon name="check" size={22} color={colors.safe} strokeWidth={2.6} /> : undefined}
            onPress={() => router.push('/admin/system-status')}
          />
        </Paper>
      </Group>

      <Group title="On the website">
        <Paper>
          <Row first icon="map" title="Campus map data" detail="Import and export the map" role="link" hint="Opens the website" end={website} onPress={open('map')} />
          <Row icon="home" title="Buildings and rooms" detail={rooms ? `${rooms} rooms, with their QR codes` : 'Names and QR codes'} role="link" hint="Opens the website" end={website} onPress={open('buildings')} />
          <Row icon="sphere" title="360° photos" detail={map?.photos.length ? `${map.photos.length} photo spots shown` : 'Photo spots along the walkways'} role="link" hint="Opens the website" end={website} onPress={open('panoramas')} />
        </Paper>
      </Group>

      {user && (
        <Group title="You">
          <Paper>
            <Row first icon={<Face letters={initials(user)} role="admin" />} title={fullName(user)} detail={user.email} hint="Your password, email, and alerts on this phone" onPress={() => router.push('/admin/account')} />
          </Paper>
        </Group>
      )}
      <SignOutButton />
    </Screen>
  );
}

/** Settings → School term: the one students register for, the others, and the plus adds one. */
export function AcademicTermScreen() {
  const [data, setData] = useState<Terms | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [year, setYear] = useState('');
  const [semester, setSemester] = useState<string | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [adding, setAdding] = useState(false);
  const [asking, setAsking] = useState<Term | null>(null);
  const toast = useToast();

  const load = useCallback(() => api<Terms>('/admin/academic-terms').then(setData, (failure) => setError(errorMessage(failure))), []);
  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  const add = async () => {
    setBusy(true);
    setErrors({});
    try {
      const result = await api<{ message: string }>('/admin/academic-terms', { method: 'POST', body: { academic_year: year, semester } });
      toast(result.message);
      setYear('');
      setSemester(null);
      setAdding(false);
      load();
    } catch (failure) {
      setErrors(failure instanceof ApiError && failure.status === 422 ? failure.fields : { all: errorMessage(failure) });
    } finally {
      setBusy(false);
    }
  };

  const makeCurrent = async (term: Term) => {
    setBusy(true);
    setErrors({});
    try {
      const result = await api<{ message: string }>(`/admin/academic-terms/${term.id}/current`, { method: 'POST' });
      toast(result.message);
      setAsking(null);
      load();
    } catch (failure) {
      setErrors({ all: failureText(failure) });
    } finally {
      setBusy(false);
    }
  };
  const close = () => {
    setAdding(false);
    setAsking(null);
    setErrors({});
  };

  const others = data?.terms.filter((term) => !term.is_current) ?? [];

  return (
    <Screen title="School term" onRefresh={load} refreshing={false} action={<IconButton icon="plus" label="Add a term" size={26} onPress={() => setAdding(true)} />}>
      {error && <Notice tone="error">{error}</Notice>}
      {!data ? (
        !error && <ActivityIndicator color={colors.primary} />
      ) : (
        <>
          {data.current ? (
            <View style={styles.now}>
              <Icon name="calendar" size={26} color={colors.primary} />
              <View style={styles.flex}>
                <Text style={type.heading}>{data.current.label}</Text>
                <Text style={styles.nowText}>Students register with a COR for this term.</Text>
              </View>
            </View>
          ) : (
            <Notice tone="error">No term is set, so students can’t register. Choose one below.</Notice>
          )}
          {data.warning?.kind === 'outdated' && <Notice>{data.warning.message}</Notice>}
          {others.length > 0 && (
            <Group title={data.current ? 'Change to another term' : 'Choose the term'}>
              <Paper>
                {others.map((term, index) => (
                  <Row key={term.id} first={index === 0} title={term.label} hint="Asks first" onPress={() => setAsking(term)} />
                ))}
              </Paper>
            </Group>
          )}
          {others.length === 0 && <Button title="Add a term" variant="quiet" icon="plus" onPress={() => setAdding(true)} />}
        </>
      )}

      <BottomSheet open={asking !== null} title={`Change to ${asking?.label ?? ''}?`} onClose={close}>
        <Body>Students can then only register with a COR for this term. Accounts and schedules stay as they are.</Body>
        {errors.all && <Notice tone="error">{errors.all}</Notice>}
        <Button title="Yes, change it" loadingTitle="Saving…" loading={busy} onPress={() => asking && makeCurrent(asking)} />
        <Button title="Keep it as it is" variant="quiet" disabled={busy} onPress={close} />
      </BottomSheet>

      <BottomSheet open={adding} title="Add a term" onClose={close}>
        {errors.all && <Notice tone="error">{errors.all}</Notice>}
        <Field label="School year" value={year} onChangeText={setYear} placeholder="2026-2027" keyboardType="numbers-and-punctuation" maxLength={11} error={errors.academic_year} />
        <View style={styles.field}>
          <Text style={type.label}>Semester</Text>
          <Chips>
            {data?.semesters.map((option) => (
              <Chip key={option.value} title={option.label} role="radio" on={semester === option.value} onPress={() => setSemester(option.value)} />
            ))}
          </Chips>
          {errors.semester ? <Text style={styles.error}>{errors.semester}</Text> : null}
        </View>
        <Button title="Add the term" loadingTitle="Adding…" loading={busy} onPress={add} />
        <Text style={type.small}>Students still register for the old one until you change to it.</Text>
      </BottomSheet>
    </Screen>
  );
}

/**
 * Settings → Emergency numbers: the list in the order people see it (hidden ones too). The arrow moves one up, the pen
 * opens it to change, hide or delete, the plus adds one. A number can only be shown with a phone number. Phones get the
 * change on their next load.
 */
export function EmergencyContactsScreen() {
  const [numbers, setNumbers] = useState<EmergencyNumber[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState<EmergencyNumber | 'new' | null>(null);
  const [moving, setMoving] = useState(false);
  const toast = useToast();

  const load = useCallback(
    () =>
      api<{ data: EmergencyNumber[] }>('/admin/emergency-contacts').then(
        (result) => {
          setNumbers(result.data);
          setError(null);
        },
        (failure) => setError(errorMessage(failure)),
      ),
    [],
  );
  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  const moveUp = async (id: number) => {
    setMoving(true);
    try {
      await api(`/admin/emergency-contacts/${id}/move`, { method: 'PATCH', body: { direction: 'up' } });
      await load();
    } catch (failure) {
      setError(failureText(failure));
    } finally {
      setMoving(false);
    }
  };

  const first = numbers?.find(isShown)?.id;

  return (
    <Screen title="Emergency numbers" onRefresh={load} refreshing={false} action={<IconButton icon="plus" label="Add a number" size={26} onPress={() => setEditing('new')} />}>
      {error && <Notice tone="error">{error}</Notice>}
      {!numbers && !error && <ActivityIndicator color={colors.primary} />}
      {numbers?.length === 0 && (
        <>
          <Body muted>No numbers yet. Add campus security first: it is the one on everyone’s Home.</Body>
          <Button title="Add a number" icon="plus" onPress={() => setEditing('new')} />
        </>
      )}
      {numbers && numbers.length > 0 && (
        <Paper>
          {numbers.map((number, index) => (
            <View key={number.id} style={[styles.number, index > 0 && styles.line, number.id === first && styles.litRow]}>
              {index > 0 ? (
                <IconButton icon="up" label={`Move ${number.name} up`} size={22} color={moving ? colors.faint : colors.primary} onPress={() => !moving && moveUp(number.id)} />
              ) : (
                <View style={styles.noArrow} />
              )}
              <View style={styles.flex}>
                <Text style={[type.row, !isShown(number) && { color: colors.muted }]} numberOfLines={2}>
                  {number.name}
                </Text>
                <Text style={type.small}>{!number.phone ? 'No number yet, not shown' : !number.is_visible ? `${number.phone}, hidden` : [number.phone, number.note].filter(Boolean).join(', ')}</Text>
                {number.id === first && <Text style={styles.onHome}>On everyone’s Home</Text>}
              </View>
              <IconButton icon="edit" label={`Edit ${number.name}`} size={22} onPress={() => setEditing(number)} />
            </View>
          ))}
        </Paper>
      )}
      {numbers && numbers.length > 0 && <Text style={type.small}>Changes show in the app and on the website right away.</Text>}

      <BottomSheet open={editing !== null} title={editing === 'new' ? 'Add a number' : (editing?.name ?? '')} onClose={() => setEditing(null)}>
        {editing !== null && (
          <NumberForm
            number={editing === 'new' ? null : editing}
            onDone={(message) => {
              setEditing(null);
              toast(message);
              load();
            }}
          />
        )}
      </BottomSheet>
    </Screen>
  );
}

function NumberForm({ number, onDone }: { number: EmergencyNumber | null; onDone: (message: string) => void }) {
  const [form, setForm] = useState({ name: number?.name ?? '', phone: number?.phone ?? '', note: number?.note ?? '', is_visible: number?.is_visible ?? true });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<'save' | 'delete' | null>(null);
  const [asking, setAsking] = useState(false);

  const run = async (what: 'save' | 'delete', call: () => Promise<{ message: string }>) => {
    setBusy(what);
    setErrors({});
    try {
      onDone((await call()).message);
    } catch (failure) {
      setErrors(failure instanceof ApiError && failure.status === 422 ? failure.fields : { all: errorMessage(failure) });
      setBusy(null);
    }
  };
  const save = () =>
    run('save', () =>
      api<{ message: string }>(number ? `/admin/emergency-contacts/${number.id}` : '/admin/emergency-contacts', {
        method: number ? 'PUT' : 'POST',
        body: { ...form, phone: form.phone.trim() || null, note: form.note.trim() || null },
      }),
    );

  return (
    <>
      {errors.all && <Notice tone="error">{errors.all}</Notice>}
      <Field label="Who people are calling" value={form.name} onChangeText={(name) => setForm({ ...form, name })} placeholder="Campus security" maxLength={100} error={errors.name} />
      <Field label="Phone number" value={form.phone} onChangeText={(phone) => setForm({ ...form, phone })} placeholder="0917 123 4567" keyboardType="phone-pad" maxLength={30} error={errors.phone} />
      <Field label="Note (optional)" value={form.note} onChangeText={(note) => setForm({ ...form, note })} placeholder="Main gate, 24 hours" maxLength={60} error={errors.note} />
      <Paper>
        <SwitchRow first title="Show it to people" detail="In the app and on the website" value={form.is_visible} onChange={(is_visible) => setForm({ ...form, is_visible })} />
      </Paper>
      {errors.is_visible ? <Text style={styles.error}>{errors.is_visible}</Text> : null}
      <Button title={number ? 'Save changes' : 'Add the number'} loadingTitle="Saving…" loading={busy === 'save'} disabled={busy !== null} onPress={save} />
      {number && (
        <Button
          title={asking ? `Yes, delete ${number.name}` : 'Delete this number'}
          variant={asking ? 'danger' : 'quiet'}
          icon="trash"
          loading={busy === 'delete'}
          loadingTitle="Deleting…"
          disabled={busy !== null}
          onPress={() => (asking ? run('delete', () => api<{ message: string }>(`/admin/emergency-contacts/${number.id}`, { method: 'DELETE' })) : setAsking(true))}
        />
      )}
    </>
  );
}

/** Settings → Contact details (the website's footer, and Help & contact): typed on top, seen below. */
export function ContactDetailsScreen() {
  const [form, setForm] = useState<ContactDetails | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const toast = useToast();

  useFocusEffect(
    useCallback(() => {
      api<{ data: ContactDetails }>('/admin/contact-details').then(
        // What is being typed stays when the page comes back to the front.
        (result) => setForm((current) => current ?? result.data),
        (failure) => setError(errorMessage(failure)),
      );
    }, []),
  );

  const save = async () => {
    if (!form) return;
    setBusy(true);
    setErrors({});
    setError(null);
    try {
      const result = await api<{ message: string; data: ContactDetails }>('/admin/contact-details', { method: 'PUT', body: form });
      setForm(result.data);
      toast(result.message);
      router.back();
    } catch (failure) {
      if (failure instanceof ApiError && failure.status === 422) setErrors(failure.fields);
      else setError(errorMessage(failure));
    } finally {
      setBusy(false);
    }
  };

  const set = (patch: Partial<ContactDetails>) => setForm((current) => (current ? { ...current, ...patch } : current));
  const seen = form
    ? ([
        ['mail', form.email, 'Email the administrator'],
        ['phone', form.phone, 'Call the office'],
        ['external', form.facebook, 'Facebook page'],
        ['pin', form.address, 'Address'],
      ].filter(([, value]) => value?.trim()) as [IconName, string, string][])
    : [];

  return (
    <Screen title="Contact details" foot={form ? <Button title="Save changes" grow loadingTitle="Saving…" loading={busy} onPress={save} /> : undefined}>
      {error && <Notice tone="error">{error}</Notice>}
      {!form ? (
        !error && <ActivityIndicator color={colors.primary} />
      ) : (
        <>
          <Field label="Email" value={form.email} onChangeText={(email) => set({ email })} keyboardType="email-address" autoCapitalize="none" error={errors.email} />
          <Field label="Phone" value={form.phone} onChangeText={(phone) => set({ phone })} keyboardType="phone-pad" error={errors.phone} />
          <Field label="Facebook page" value={form.facebook} onChangeText={(facebook) => set({ facebook })} autoCapitalize="none" keyboardType="url" error={errors.facebook} />
          <Field label="Address" value={form.address} onChangeText={(address) => set({ address })} error={errors.address} />
          <Group title="What people see on the website">
            <Paper>
              {seen.length === 0 ? <Row first title="Nothing yet" /> : seen.map(([icon, value, what], index) => <Row key={what} first={index === 0} icon={icon} title={value} detail={what} />)}
            </Paper>
          </Group>
        </>
      )}
    </Screen>
  );
}

const CHECK_ICONS: Record<string, IconName> = {
  'push-keys': 'bell',
  'expo-push': 'phone',
  https: 'lock',
  proxy: 'shield',
  'academic-term': 'calendar',
  'map-data': 'map',
  'push-subscribers': 'users',
  jobs: 'clock',
  cron: 'clock',
  debug: 'eyeOff',
  'app-url': 'external',
  'storage-link': 'file',
  writable: 'file',
  photos: 'sphere',
};

/** Settings → System status: the website's checks, read-only. What needs attention comes first, with how to fix it. */
export function SystemStatusScreen() {
  const [status, setStatus] = useState<SystemStatus | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(
    () =>
      api<SystemStatus>('/admin/system-status').then(
        (result) => {
          setStatus(result);
          setError(null);
        },
        (failure) => setError(errorMessage(failure)),
      ),
    [],
  );
  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );
  const again = async () => {
    setBusy(true);
    await load();
    setBusy(false);
  };

  const wrong = status?.data.filter((check) => !check.ok) ?? [];
  const fine = status?.data.filter((check) => check.ok) ?? [];

  return (
    <Screen title="System status" onRefresh={again} refreshing={false}>
      {error && <Notice tone="error">{error}</Notice>}
      {!status && !error && <ActivityIndicator color={colors.primary} />}
      {status && (
        <>
          <View style={[styles.sum, wrong.length > 0 && styles.sumWrong]} accessibilityLiveRegion="polite">
            <View style={[styles.sumIcon, wrong.length > 0 && { backgroundColor: colors.alarm }]}>
              <Icon name={wrong.length > 0 ? 'bolt' : 'check'} size={26} color={colors.white} strokeWidth={2.6} />
            </View>
            <View style={styles.flex}>
              <Text style={type.row}>{wrong.length === 0 ? 'Everything works' : `${wrong.length} ${wrong.length === 1 ? 'thing needs' : 'things need'} attention`}</Text>
              <Text style={[type.small, { color: wrong.length > 0 ? colors.error : colors.onSafeTint }]}>Checked at {alertTime(status.checked_at)}</Text>
            </View>
          </View>
          {wrong.length > 0 && <Checks checks={wrong} />}
          {fine.length > 0 && <Checks checks={fine} />}
          <Button title="Check again" variant="quiet" loading={busy} loadingTitle="Checking…" onPress={again} />
        </>
      )}
    </Screen>
  );
}

function Checks({ checks }: { checks: StatusCheck[] }) {
  return (
    <Paper>
      {checks.map((check, index) => (
        <View key={check.key} style={[styles.check, index > 0 && styles.line]}>
          <Icon name={CHECK_ICONS[check.key] ?? 'sliders'} size={24} color={colors.primary} strokeWidth={1.9} />
          <View style={styles.flex}>
            <Text style={type.row}>{check.name}</Text>
            <Text style={type.small}>{check.summary}</Text>
            {check.fix ? <Text style={styles.fix}>{check.fix}</Text> : null}
          </View>
          {check.ok ? <Icon name="check" size={22} color={colors.safe} strokeWidth={2.6} /> : <Tag title="Check" tone="red" />}
        </View>
      ))}
    </Paper>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  field: { gap: 8 },
  line: { borderTopWidth: 1, borderTopColor: colors.border },
  now: { flexDirection: 'row', alignItems: 'center', gap: 14, padding: 16, borderRadius: 20, backgroundColor: colors.lit },
  nowText: { fontFamily: fonts.regular, fontSize: 15, lineHeight: 21, color: colors.text },
  number: { flexDirection: 'row', alignItems: 'center', gap: 4, minHeight: 70, paddingLeft: 4, paddingRight: 6, paddingVertical: 10 },
  noArrow: { width: 12 },
  litRow: { backgroundColor: colors.lit },
  onHome: { fontFamily: fonts.semibold, fontSize: 15, lineHeight: 21, color: '#5B4300' },
  error: { fontFamily: fonts.medium, fontSize: 15, lineHeight: 21, color: colors.error },
  sum: { flexDirection: 'row', alignItems: 'center', gap: 14, padding: 16, borderRadius: 20, backgroundColor: colors.safeTint },
  sumWrong: { backgroundColor: colors.errorTint },
  sumIcon: { width: 46, height: 46, borderRadius: 23, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.safe },
  check: { flexDirection: 'row', alignItems: 'flex-start', gap: 12, paddingHorizontal: 16, paddingVertical: 14 },
  fix: { fontFamily: fonts.medium, fontSize: 15, lineHeight: 21, color: colors.error, marginTop: 4 },
});
