import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import Svg, { Circle, Path } from 'react-native-svg';

import { campusDateTime, generatePassword, type AccountDetails, type AccountOptions, type AccountPage, type AccountRow, type Role } from '@/lib/admin';
import { api, ApiError, errorMessage } from '@/lib/api';
import { counter, NAME_MAX } from '@/lib/limits';
import { useLiveRefresh } from '@/lib/live-refresh';
import { lettersOf, ROLE_LABELS } from '@/lib/roles';
import { useToast } from '@/lib/toasts';
import { colors, fonts, radius, space, type } from '@/theme';
import { BottomSheet } from '../bottom-sheet';
import { Icon } from '../icon';
import { Chip, Chips, Face, Group, IdCard, Paper, Row, Sides, SwitchRow } from '../pieces';
import { Body, Button, Detail, Field, IconButton, Notice, Screen, Title } from '../ui';

/** The people in the filter: their colour, and how many little figures at most stand for them. */
const GROUPS: { role: Role; title: string; color: string; most: number }[] = [
  { role: 'student', title: 'Students', color: colors.primary, most: 8 },
  { role: 'faculty', title: 'Faculty', color: colors.secondary, most: 4 },
  { role: 'staff', title: 'Staff', color: '#8A5A44', most: 3 },
];

function Person({ color }: { color: string }) {
  return (
    <Svg width={11} height={20} viewBox="0 0 13 22">
      <Circle cx={6.5} cy={4} r={3.6} fill={color} />
      <Path d="M1 21v-8a4 4 0 0 1 4-4h3a4 4 0 0 1 4 4v8z" fill={color} />
    </Svg>
  );
}

/**
 * Admin > Accounts (GET /api/admin/accounts): the people are the filter (press a group to see only them), search on the
 * server, "Can send alerts", newest first, 10 at a time. The plus adds an account.
 */
export function AccountsTab() {
  const [query, setQuery] = useState('');
  const [role, setRole] = useState<Role | ''>('');
  const [trusted, setTrusted] = useState(false);
  const [rows, setRows] = useState<AccountRow[] | null>(null);
  const [meta, setMeta] = useState<AccountPage['meta'] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const request = useRef(0);

  const url = useCallback(
    (page: number) => {
      const params = new URLSearchParams();
      if (query.trim()) params.set('q', query.trim());
      if (role) params.set('role', role);
      if (trusted) params.set('trusted', '1');
      if (page > 1) params.set('page', String(page));
      const text = params.toString();
      return `/admin/accounts${text ? `?${text}` : ''}`;
    },
    [query, role, trusted],
  );

  const load = useCallback(() => {
    const mine = ++request.current;
    return api<AccountPage>(url(1)).then(
      (page) => {
        if (mine !== request.current) return;
        setRows(page.data);
        setMeta(page.meta);
        setError(null);
      },
      (failure) => mine === request.current && setError(errorMessage(failure)),
    );
  }, [url]);

  // Live: on focus, every 15 s while open and in the foreground (not while older pages are loaded below), and when the
  // app comes back. New sign-ups and changes show without pulling.
  const live = useLiveRefresh(load, { skipTicks: useCallback(() => (meta?.current_page ?? 1) > 1, [meta?.current_page]) });

  // Typing waits a moment before asking the server (like the web's live search). Not on the first render: the live
  // refresh above has just asked.
  const searched = useRef(false);
  useEffect(() => {
    if (!searched.current) {
      searched.current = true;
      return;
    }
    const timer = setTimeout(load, 300);
    return () => clearTimeout(timer);
  }, [load]);

  const more = async () => {
    if (!meta) return;
    setLoadingMore(true);
    try {
      const page = await api<AccountPage>(url(meta.current_page + 1));
      setRows((current) => [...(current ?? []), ...page.data]);
      setMeta(page.meta);
    } catch (failure) {
      setError(errorMessage(failure));
    } finally {
      setLoadingMore(false);
    }
  };

  const count = (value: Role) => meta?.counts[value] ?? 0;
  const most = Math.max(1, ...GROUPS.map((group) => count(group.role)));
  const filtered = query.trim() !== '' || role !== '' || trusted;

  return (
    <Screen onRefresh={live.refresh} refreshing={live.refreshing}>
      <View style={styles.head}>
        <View style={styles.flex}>
          <Title>Accounts</Title>
        </View>
        <IconButton icon="plus" label="Add an account" filled onPress={() => router.push('/admin/account-form')} />
      </View>

      <View style={styles.groups}>
        {GROUPS.map((group) => {
          const on = role === group.role;
          const figures = meta && count(group.role) > 0 ? Math.max(1, Math.round((count(group.role) / most) * group.most)) : 0;
          return (
            <Pressable
              key={group.role}
              onPress={() => setRole(on ? '' : group.role)}
              accessibilityRole="button"
              accessibilityState={{ selected: on }}
              accessibilityLabel={`${group.title}${meta ? `, ${count(group.role)}` : ''}`}
              accessibilityHint={on ? 'Shows everyone again' : 'Shows only them'}
              style={({ pressed }) => [styles.group, on && styles.groupOn, pressed && !on && styles.pressed]}>
              <View style={styles.people}>
                {Array.from({ length: figures }, (_, index) => (
                  <Person key={index} color={group.color} />
                ))}
              </View>
              <Text style={styles.groupText} numberOfLines={1} maxFontSizeMultiplier={1.2}>
                <Text style={styles.groupCount}>{meta ? count(group.role) : '–'}</Text> {group.title}
              </Text>
            </Pressable>
          );
        })}
      </View>

      <View style={styles.search}>
        <Icon name="search" size={22} color={colors.primary} strokeWidth={2.2} />
        <TextInput
          value={query}
          onChangeText={setQuery}
          placeholder="Name, ID number or email"
          placeholderTextColor={colors.placeholder}
          autoCorrect={false}
          autoCapitalize="none"
          returnKeyType="search"
          accessibilityLabel="Search accounts"
          style={styles.searchInput}
        />
        {query !== '' && <IconButton icon="close" label="Clear the search" size={20} color={colors.muted} onPress={() => setQuery('')} />}
      </View>

      <Chips>
        <Chip title={`Can send alerts${meta ? `, ${meta.trusted_count}` : ''}`} icon="megaphone" on={trusted} onPress={() => setTrusted(!trusted)} />
        <Chip title={`Admins${meta ? `, ${count('admin')}` : ''}`} on={role === 'admin'} onPress={() => setRole(role === 'admin' ? '' : 'admin')} />
      </Chips>

      {error && <Notice tone="error">{error}</Notice>}
      {rows === null && !error && <ActivityIndicator color={colors.primary} />}
      {rows && rows.length === 0 && <Body muted>{filtered ? 'No accounts match.' : 'No accounts yet.'}</Body>}
      {rows && rows.length > 0 && (
        <Paper>
          {rows.map((row, index) => (
            <Row
              key={row.id}
              first={index === 0}
              icon={<Face letters={lettersOf(row.name)} role={row.role} />}
              title={row.name}
              detail={[row.school_id, row.role_label].filter(Boolean).join(', ')}
              end={row.trusted_for_alerts ? <Icon name="megaphone" size={20} color={colors.alarm} /> : undefined}
              hint={row.trusted_for_alerts ? 'Can send emergency alerts' : undefined}
              onPress={() => router.push({ pathname: '/admin/account-view', params: { id: String(row.id) } })}
            />
          ))}
        </Paper>
      )}
      {meta && meta.current_page < meta.last_page && <Button title="Show more" variant="quiet" loading={loadingMore} loadingTitle="Loading…" onPress={more} />}
    </Screen>
  );
}

/** The first 422 message, or the error's own. */
const failureText = (failure: unknown) => (failure instanceof ApiError ? (Object.values(failure.fields)[0] ?? failure.message) : errorMessage(failure));

/**
 * One account (GET /api/admin/accounts/{id}): the school ID card, the facts, then what can be done: may they send alerts
 * and do they teach (faculty and staff), a temporary password, edit, delete (type the email). Admin accounts are
 * read-only here, like the web.
 */
export function AccountViewScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [account, setAccount] = useState<AccountDetails | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [sheet, setSheet] = useState<'password' | 'delete' | null>(null);
  const toast = useToast();

  useFocusEffect(
    useCallback(() => {
      api<{ data: AccountDetails }>(`/admin/accounts/${id}`).then(
        (result) => setAccount(result.data),
        (failure) => setError(errorMessage(failure)),
      );
    }, [id]),
  );

  /** Resolves with what went wrong, or null when it worked. */
  const act = async (key: string, path: string, body: Record<string, unknown>, method: 'PATCH' | 'DELETE' = 'PATCH'): Promise<string | null> => {
    setBusy(key);
    setError(null);
    try {
      const result = await api<{ message: string; data?: AccountDetails }>(`/admin/accounts/${id}${path}`, { method, body });
      if (result.data) setAccount(result.data);
      toast(result.message);
      return null;
    } catch (failure) {
      return failureText(failure);
    } finally {
      setBusy(null);
    }
  };
  const flip = async (key: string, path: string, body: Record<string, unknown>) => setError(await act(key, path, body));

  if (!account) {
    return <Screen title="Account">{error ? <Notice tone="error">{error}</Notice> : <ActivityIndicator color={colors.primary} />}</Screen>;
  }

  return (
    <Screen
      title="Account"
      action={
        account.is_admin ? undefined : (
          <View style={styles.action}>
            <Button title="Edit" variant="link" onPress={() => router.push({ pathname: '/admin/account-form', params: { id: String(account.id) } })} />
          </View>
        )
      }>
      <IdCard name={account.name} number={account.school_id} line={account.role_label} />
      {error && <Notice tone="error">{error}</Notice>}
      {account.must_change_password && <Notice>They have a temporary password, and choose their own at the next sign in.</Notice>}

      <Paper pad style={styles.facts}>
        {account.college ? <Detail label="College" value={account.college} /> : null}
        {account.program ? <Detail label="Program" value={account.program} /> : null}
        <Detail label="Email" value={`${account.email}${account.email_verified ? '' : ' (not verified yet)'}`} />
        <Detail label="Last sign in" value={account.last_sign_in_at ? campusDateTime(account.last_sign_in_at) : 'Never'} />
        <Detail label="Sign ins in 90 days" value={String(account.sign_in_count)} />
        {account.alerts_sent > 0 ? <Detail label="Alerts sent" value={String(account.alerts_sent)} /> : null}
      </Paper>

      {account.is_admin ? (
        <Body muted>Administrator accounts are changed in their own Settings, never here.</Body>
      ) : (
        <Paper>
          {account.can_be_trusted && (
            <SwitchRow
              first
              title="Can send emergency alerts"
              detail="Sent right away, with their name"
              value={account.trusted_for_alerts}
              disabled={busy !== null}
              onChange={(value) => flip('trust', '/trust', { trusted: value })}
            />
          )}
          {account.can_switch_role && (
            <SwitchRow
              first={!account.can_be_trusted}
              title="Teaches classes"
              detail={account.role === 'faculty' ? 'Faculty: has a schedule in the app' : 'Staff: no schedule in the app'}
              value={account.role === 'faculty'}
              disabled={busy !== null}
              onChange={(value) => flip('role', '/role', { role: value ? 'faculty' : 'staff' })}
            />
          )}
          <Row first={!account.can_be_trusted && !account.can_switch_role} icon="lock" title="Forgot their password" detail="Make a temporary one" onPress={() => setSheet('password')} />
        </Paper>
      )}

      {account.can_delete && (
        <Pressable onPress={() => setSheet('delete')} accessibilityRole="button" style={({ pressed }) => [styles.delete, pressed && styles.faded]}>
          <Text style={styles.deleteText}>Delete this account</Text>
        </Pressable>
      )}

      <PasswordSheet
        open={sheet === 'password'}
        name={account.first_name ?? account.name}
        busy={busy === 'password'}
        onSet={(password) => act('password', '/password', { password })}
        onClose={() => setSheet(null)}
      />
      {account.can_delete && (
        <DeleteSheet
          open={sheet === 'delete'}
          account={account}
          busy={busy === 'delete'}
          onDelete={async (typed) => {
            const failed = await act('delete', '', { confirm_email: typed }, 'DELETE');
            if (failed) return failed;
            setSheet(null);
            router.back();
            return null;
          }}
          onClose={() => setSheet(null)}
        />
      )}
    </Screen>
  );
}

type SheetProps = { open: boolean; busy: boolean; onClose: () => void };

/** A temporary password for someone who can't reset theirs by email. Shown once, to read out to them. */
function PasswordSheet({ open, name, busy, onSet, onClose }: SheetProps & { name: string; onSet: (password: string) => Promise<string | null> }) {
  const [password, setPassword] = useState('');
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const close = () => {
    setPassword('');
    setDone(false);
    setError(null);
    onClose();
  };
  return (
    <BottomSheet open={open} title={done ? 'Give it to them now' : 'A temporary password'} onClose={close}>
      {done ? (
        <>
          <PasswordShown value={password} />
          <Body muted>It is not shown again. {name} is signed out everywhere, and chooses a new one at the next sign in.</Body>
          <Button title="Done" onPress={close} />
        </>
      ) : (
        <>
          <Body muted>Check who they are in person first. {name} is signed out everywhere.</Body>
          {error && <Notice tone="error">{error}</Notice>}
          <Field label="Temporary password" value={password} onChangeText={setPassword} autoCapitalize="none" hint="At least 8 characters, with letters and numbers" />
          <Button title="Make one for me" variant="quiet" slim onPress={() => setPassword(generatePassword())} />
          <Button
            title="Set this password"
            loadingTitle="Saving…"
            loading={busy}
            disabled={password.length === 0}
            onPress={async () => {
              const failed = await onSet(password);
              setError(failed);
              if (!failed) setDone(true);
            }}
          />
        </>
      )}
    </BottomSheet>
  );
}

function PasswordShown({ value }: { value: string }) {
  return (
    <View style={styles.password}>
      <Text style={styles.passwordText} selectable accessibilityLabel={`Temporary password: ${value.split('').join(' ')}`}>
        {value}
      </Text>
    </View>
  );
}

function DeleteSheet({ open, account, busy, onDelete, onClose }: SheetProps & { account: AccountDetails; onDelete: (typed: string) => Promise<string | null> }) {
  const [typed, setTyped] = useState('');
  const [error, setError] = useState<string | null>(null);
  const matches = typed.trim().toLowerCase() === account.email.trim().toLowerCase();
  const deletes = Object.entries(account.deletes)
    .map(([what, count]) => `${count} ${what}`)
    .join(', ')
    .replace(/, ([^,]*)$/, ' and $1');
  return (
    <BottomSheet
      open={open}
      title={`Delete ${account.name}?`}
      onClose={() => {
        setTyped('');
        setError(null);
        onClose();
      }}>
      <Body>The account goes for good{deletes ? `, with ${deletes}` : ''}.</Body>
      <Body muted>Alerts they sent and messages they wrote are kept without their name. Their phone keeps getting emergency alerts.</Body>
      {error && <Notice tone="error">{error}</Notice>}
      <Field label={`Type ${account.email} to be sure`} value={typed} onChangeText={setTyped} autoCapitalize="none" keyboardType="email-address" />
      <Button title="Delete the account" variant="danger" loading={busy} loadingTitle="Deleting…" disabled={!matches} onPress={async () => setError(await onDelete(typed))} />
    </BottomSheet>
  );
}

type FormState = {
  role: Role;
  first_name: string;
  middle_name: string;
  last_name: string;
  email: string;
  school_id: string;
  program_code: string;
  password: string;
  trusted_for_alerts: boolean;
};

const EMPTY: FormState = { role: 'faculty', first_name: '', middle_name: '', last_name: '', email: '', school_id: '', program_code: '', password: '', trusted_for_alerts: false };

/**
 * Add an account (no ?id) or edit one (?id=), with the web's rules (StoreAccountRequest, UpdateAccountRequest): students
 * need the 8-digit ID and a program; staff have no program. The ID card fills in while typing. A new account gets a
 * temporary password.
 */
export function AccountFormScreen() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const editing = id !== undefined;
  const [options, setOptions] = useState<AccountOptions | null>(null);
  const [form, setForm] = useState<FormState>(EMPTY);
  const [ready, setReady] = useState(!editing);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [picking, setPicking] = useState(false);
  const [done, setDone] = useState<number | null>(null);
  const toast = useToast();

  useEffect(() => {
    api<AccountOptions>('/admin/accounts/options').then(setOptions, (failure) => setNotice(errorMessage(failure)));
    if (editing) {
      api<{ data: AccountDetails }>(`/admin/accounts/${id}`).then(
        ({ data }) => {
          setForm((current) => ({
            ...current,
            role: data.role,
            first_name: data.first_name ?? '',
            middle_name: data.middle_name ?? '',
            last_name: data.last_name ?? '',
            email: data.email,
            school_id: data.school_id ?? '',
            program_code: data.program_code ?? '',
          }));
          setReady(true);
        },
        (failure) => setNotice(errorMessage(failure)),
      );
    }
  }, [editing, id]);

  const set = (patch: Partial<FormState>) => {
    setForm((current) => ({ ...current, ...patch }));
    setErrors((current) => {
      const next = { ...current };
      Object.keys(patch).forEach((key) => delete next[key]);
      return next;
    });
  };
  const isStudent = form.role === 'student';
  const hasProgram = form.role !== 'staff';
  const program = options?.colleges.flatMap((c) => c.programs).find((p) => p.code === form.program_code);
  const name = [form.first_name, form.last_name].map((part) => part.trim()).filter(Boolean).join(' ');
  const pickProgram = (code: string) => {
    set({ program_code: code });
    setPicking(false);
  };

  const save = async () => {
    setBusy(true);
    setErrors({});
    setNotice(null);
    const details = {
      first_name: form.first_name,
      middle_name: form.middle_name,
      last_name: form.last_name,
      email: form.email,
      school_id: form.school_id,
      ...(hasProgram ? { program_code: form.program_code || null } : {}),
    };
    try {
      const result = editing
        ? await api<{ message: string; data: AccountDetails }>(`/admin/accounts/${id}`, { method: 'PUT', body: details })
        : await api<{ message: string; data: AccountDetails }>('/admin/accounts', {
            method: 'POST',
            body: { ...details, role: form.role, password: form.password, trusted_for_alerts: form.role !== 'student' && form.trusted_for_alerts },
          });
      if (editing) {
        toast(result.message);
        router.back();
      } else setDone(result.data.id);
    } catch (failure) {
      if (failure instanceof ApiError && failure.status === 422) {
        setErrors(failure.fields);
        setNotice('Some answers need another look. They are marked in red.');
      } else setNotice(errorMessage(failure));
    } finally {
      setBusy(false);
    }
  };

  const title = editing ? 'Edit the account' : 'Add an account';
  const card = <IdCard name={name || 'Their name'} number={form.school_id.trim() || null} line={ROLE_LABELS[form.role]} />;

  if (done !== null) {
    return (
      <Screen title="Account ready" foot={<Button title="Open the account" grow onPress={() => router.replace({ pathname: '/admin/account-view', params: { id: String(done) } })} />}>
        {card}
        <Body>Give these to them in person. The password is not shown again.</Body>
        <Paper pad style={styles.facts}>
          <Detail label="Email" value={form.email.trim().toLowerCase()} />
        </Paper>
        <PasswordShown value={form.password} />
      </Screen>
    );
  }

  if (!ready) {
    return <Screen title={title}>{notice ? <Notice tone="error">{notice}</Notice> : <ActivityIndicator color={colors.primary} />}</Screen>;
  }

  return (
    <Screen
      title={title}
      foot={
        <View style={styles.foot}>
          {notice && <Notice tone="error">{notice}</Notice>}
          <Button title={editing ? 'Save changes' : 'Create account'} loadingTitle="Saving…" loading={busy} onPress={save} />
        </View>
      }>
      {!editing && options && (
        <Sides value={form.role} onChange={(role) => set({ role, ...(role === 'staff' ? { program_code: '' } : {}) })} items={[...options.roles].sort((a, b) => ORDER.indexOf(a.value) - ORDER.indexOf(b.value)).map((role) => ({ value: role.value, title: role.label }))} />
      )}
      {errors.role ? <Text style={styles.error}>{errors.role}</Text> : null}
      {card}
      {!editing && <Body muted>{isStudent ? 'Only for a student who can’t register with a COR.' : 'Faculty and staff can’t register with a COR, so you add them here.'}</Body>}

      <Field label="First name" value={form.first_name} onChangeText={(first_name) => set({ first_name })} error={errors.first_name} autoCapitalize="words" maxLength={NAME_MAX} hint={nearLimit(form.first_name)} />
      <Field label="Middle name (optional)" value={form.middle_name} onChangeText={(middle_name) => set({ middle_name })} error={errors.middle_name} autoCapitalize="words" maxLength={NAME_MAX} hint={nearLimit(form.middle_name)} />
      <Field label="Last name" value={form.last_name} onChangeText={(last_name) => set({ last_name })} error={errors.last_name} autoCapitalize="words" maxLength={NAME_MAX} hint={nearLimit(form.last_name)} />
      <Field
        label={isStudent ? 'Student ID' : 'Employee ID (optional)'}
        value={form.school_id}
        onChangeText={(school_id) => set({ school_id })}
        error={errors.school_id}
        hint={isStudent ? '8 digits, from the COR' : undefined}
        keyboardType={isStudent ? 'number-pad' : 'default'}
        autoCapitalize="characters"
      />
      {hasProgram && (
        <View style={styles.field}>
          <Text style={type.label}>{isStudent ? 'Program' : 'Program (optional)'}</Text>
          <Pressable
            onPress={() => setPicking(true)}
            accessibilityRole="button"
            accessibilityLabel={`Program: ${program?.name ?? 'none chosen'}`}
            style={({ pressed }) => [styles.pick, !!errors.program_code && { borderColor: colors.error }, pressed && styles.pressed]}>
            <Text style={[styles.pickText, !program && { color: colors.placeholder }]} numberOfLines={2}>
              {program?.name ?? 'Choose a program'}
            </Text>
            <Icon name="down" size={20} color={colors.muted} strokeWidth={2.2} />
          </Pressable>
          {errors.program_code ? <Text style={styles.error}>{errors.program_code}</Text> : null}
        </View>
      )}
      <Field
        label="Email"
        value={form.email}
        onChangeText={(email) => set({ email })}
        error={errors.email}
        placeholder="example@gmail.com"
        keyboardType="email-address"
        autoCapitalize="none"
        hint={editing ? 'A new email is confirmed with a code at their next sign in.' : 'They sign in with it.'}
      />
      {!editing && (
        <>
          <View style={styles.field}>
            <Field
              label="Temporary password"
              value={form.password}
              onChangeText={(password) => set({ password })}
              error={errors.password}
              autoCapitalize="none"
              hint="Give it to them in person. They choose their own at the first sign in."
            />
            <Button title="Make one for me" variant="quiet" slim onPress={() => set({ password: generatePassword() })} />
          </View>
          {!isStudent && (
            <Paper>
              <SwitchRow first title="Can send emergency alerts" detail="You can change this later" value={form.trusted_for_alerts} onChange={(trusted_for_alerts) => set({ trusted_for_alerts })} />
            </Paper>
          )}
        </>
      )}

      <BottomSheet open={picking} title="Program" onClose={() => setPicking(false)}>
        {!isStudent && (
          <Paper>
            <Row first title="No program" role="radio" selected={form.program_code === ''} onPress={() => pickProgram('')} end={null} />
          </Paper>
        )}
        {options?.colleges.map((college) => (
          <Group key={college.name} title={college.name}>
            <Paper>
              {college.programs.map((p, index) => {
                const on = p.code === form.program_code;
                return (
                  <Row
                    key={p.code}
                    first={index === 0}
                    lines={0}
                    title={p.name}
                    role="radio"
                    selected={on}
                    lit={on}
                    end={on ? <Icon name="check" size={22} color={colors.primary} strokeWidth={2.6} /> : null}
                    onPress={() => pickProgram(p.code)}
                  />
                );
              })}
            </Paper>
          </Group>
        ))}
      </BottomSheet>
    </Screen>
  );
}

const ORDER: Role[] = ['faculty', 'staff', 'student', 'admin'];
/** The count only shows once a name gets close to the limit. */
const nearLimit = (text: string) => (text.length >= NAME_MAX - 10 ? counter(text, NAME_MAX) : undefined);

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  pressed: { backgroundColor: colors.tint },
  faded: { opacity: 0.6 },
  action: { paddingRight: 12 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  groups: { flexDirection: 'row', gap: 4, marginHorizontal: -6 },
  group: { flexGrow: 1, gap: 6, minHeight: 64, justifyContent: 'flex-end', paddingVertical: 10, paddingHorizontal: 8, borderRadius: 12 },
  groupOn: { backgroundColor: colors.lit },
  groupText: { fontFamily: fonts.semibold, fontSize: 14, lineHeight: 22, color: colors.muted },
  groupCount: { fontSize: 19, color: colors.text, fontVariant: ['tabular-nums'] },
  people: { flexDirection: 'row', gap: 2, height: 20 },
  search: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 54, paddingLeft: space.md, borderWidth: 1.5, borderColor: colors.inputBorder, borderRadius: radius.md, backgroundColor: colors.surface },
  searchInput: { flex: 1, minWidth: 0, minHeight: 50, fontFamily: fonts.regular, fontSize: 17, color: colors.text, paddingRight: 12 },
  facts: { gap: 12 },
  delete: { alignSelf: 'center', minHeight: 48, justifyContent: 'center', paddingHorizontal: 16 },
  deleteText: { fontFamily: fonts.semibold, fontSize: 16, lineHeight: 22, color: colors.alarm, textDecorationLine: 'underline' },
  password: { alignItems: 'center', paddingVertical: 18, paddingHorizontal: 12, borderRadius: 16, backgroundColor: colors.lit },
  passwordText: { fontFamily: fonts.bold, fontSize: 26, lineHeight: 34, letterSpacing: 2, color: colors.text, textAlign: 'center' },
  foot: { flex: 1, gap: 10 },
  field: { gap: 8 },
  error: { fontFamily: fonts.medium, fontSize: 15, lineHeight: 21, color: colors.error },
  pick: { minHeight: 54, flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: space.md, borderWidth: 1.5, borderColor: colors.inputBorder, borderRadius: radius.md, backgroundColor: colors.surface },
  pickText: { flex: 1, fontFamily: fonts.regular, fontSize: 17, lineHeight: 23, color: colors.text },
});
