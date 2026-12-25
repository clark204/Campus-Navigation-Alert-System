import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';

import { alertForm, alertsStore, campusDateTime, type AlertFormData, type ManagedAlert, type ResolutionOption } from '@/lib/admin';
import { alertPlace, alertTime } from '@/lib/alert-rules';
import { api, ApiError, errorMessage } from '@/lib/api';
import { useResource } from '@/lib/portal-data';
import { lettersOf } from '@/lib/roles';
import type { AlertSeverity } from '@/lib/types';
import { useToast } from '@/lib/toasts';
import { colors, fonts, space, type } from '@/theme';
import { byDay, lasted, levelOf } from '../alerts-screen';
import { alertIcon, Icon } from '../icon';
import { Face, Group, Kind, Paper, Row, Tag } from '../pieces';
import { Body, Button, Field, Notice, Screen } from '../ui';
import { useSafety } from './active-alert-panel';
import { faceRole, HelpRequestsSection } from './help-requests';
import { LevelPicker } from './parts';
import { PhonePreview, WordingFields, wordingReady, type Wording } from './wording';

/** The active alert with this id from the shared overview (null while it loads; undefined when it isn't active). */
function useActiveAlert(id: string | undefined): ManagedAlert | null | undefined {
  const overview = useResource(alertsStore);
  if (!overview.data) return null;
  const active = overview.data.active;
  return active && String(active.id) === id ? active : undefined;
}

const ENDINGS = { all_clear: { icon: 'check', level: 'clear' }, false_alarm: { icon: 'bellOff', level: 'advisory' } } as const;

/**
 * End the alert: "All clear" or "False alarm", with the message everyone reads, like the web's resolve form
 * (ResolveAlertRequest). The starting words are AlertResolution::defaultMessage (the drill's for a drill).
 */
export function EndAlertScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const alert = useActiveAlert(id);
  const overview = useResource(alertsStore);
  // Who still needs help: only the admin may ask (trusted senders have no "Who is safe").
  const { view } = useSafety(overview.data?.can_edit && alert?.severity === 'emergency' ? id : null);
  const [form, setForm] = useState<AlertFormData | null>(null);
  const [option, setOption] = useState<ResolutionOption | null>(null);
  const [message, setMessage] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const toast = useToast();

  useEffect(() => {
    alertForm().then(setForm, (failure) => setError(errorMessage(failure)));
  }, []);

  if (alert === undefined) {
    return (
      <Screen title="End the alert">
        <Notice>This alert has already ended, or it changed. Go back to see the latest.</Notice>
      </Screen>
    );
  }

  const words = (choice: ResolutionOption) => (alert?.is_drill ? choice.drill_message : choice.message);
  const pick = (choice: ResolutionOption) => {
    setOption(choice);
    setMessage(words(choice));
    setError(null);
  };
  const end = async () => {
    if (!alert || !option) return;
    setBusy(true);
    setError(null);
    try {
      const result = await api<{ message: string }>(`/alerts/${alert.id}/resolve`, { method: 'POST', body: { resolution: option.value, resolved_message: message } });
      alertsStore.load(true);
      toast(result.message);
      router.back();
    } catch (failure) {
      setError(failure instanceof ApiError ? (failure.field('resolved_message') ?? failure.message) : errorMessage(failure));
    } finally {
      setBusy(false);
    }
  };

  const waiting = (view?.help_requests ?? []).filter((request) => request.status !== 'helped');

  return (
    <Screen
      title="End the alert"
      foot={option ? <Button title={option.value === 'all_clear' ? 'Send “All clear” to everyone' : 'Tell everyone it was a false alarm'} grow loadingTitle="Sending…" loading={busy} onPress={end} /> : undefined}>
      {!alert || !form ? (
        error ? (
          <Notice tone="error">{error}</Notice>
        ) : (
          <ActivityIndicator color={colors.primary} />
        )
      ) : (
        <>
          <Body muted>
            {alert.title}{alert.location ? `, ${alert.location}` : ''}. Everyone who got the alert is told right away.
          </Body>
          {waiting.length > 0 && (
            <View style={styles.lit}>
              <Icon name="users" size={24} color={colors.primary} />
              <Text style={[type.body, styles.flex]}>
                {waiting.length === 1 ? '1 person still needs help.' : `${waiting.length} people still need help.`} Check on {waiting[0].name} first.
              </Text>
            </View>
          )}
          <Paper>
            {form.resolutions.map((choice, index) => (
              <Row
                key={choice.value}
                first={index === 0}
                icon={<Kind {...ENDINGS[choice.value]} />}
                title={choice.label}
                detail={`“${words(choice)}”`}
                role="radio"
                selected={option?.value === choice.value}
                lit={option?.value === choice.value}
                end={option?.value === choice.value ? <Icon name="check" size={22} color={colors.primary} strokeWidth={2.6} /> : null}
                onPress={() => pick(choice)}
              />
            ))}
          </Paper>
          {option && <Field label="What people will read" value={message} onChangeText={setMessage} multiline maxLength={500} autoCorrect error={error ?? undefined} />}
        </>
      )}
    </Screen>
  );
}

/** Edit the words and the level (admin), like the web's edit form: PUT /api/alerts/{id}. A new level is pushed again. */
export function EditAlertScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const alert = useActiveAlert(id);
  const [form, setForm] = useState<AlertFormData | null>(null);
  const [draft, setDraft] = useState<(Wording & { severity: AlertSeverity }) | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const toast = useToast();

  useEffect(() => {
    alertForm().then(setForm, (failure) => setNotice(errorMessage(failure)));
  }, []);
  // An alert from before "What people should do" starts with the line people already see (the server's fallback).
  const current =
    draft ?? (alert ? { title: alert.title, message: alert.message, what_to_do: alert.what_to_do ?? '', instructions: alert.instructions ?? '', severity: alert.severity } : null);

  if (alert === undefined) {
    return (
      <Screen title="Edit the alert">
        <Notice>This alert has ended. Only an active alert can be edited.</Notice>
      </Screen>
    );
  }

  const save = async () => {
    if (!alert || !current) return;
    setBusy(true);
    setErrors({});
    setNotice(null);
    try {
      const result = await api<{ message: string }>(`/alerts/${alert.id}`, {
        method: 'PUT',
        body: { ...current, what_to_do: current.what_to_do || null, instructions: current.instructions || null },
      });
      alertsStore.load(true);
      toast(result.message);
      router.back();
    } catch (failure) {
      if (failure instanceof ApiError && failure.status === 422) setErrors(failure.fields);
      else setNotice(errorMessage(failure));
      setBusy(false);
    }
  };
  const set = (patch: Partial<NonNullable<typeof current>>) => setDraft({ ...current!, ...patch });
  const levelChanged = alert && current && current.severity !== alert.severity;

  return (
    <Screen
      title="Edit the alert"
      foot={
        current && form ? (
          <View style={styles.foot}>
            <Text style={[type.small, styles.center]}>{levelChanged ? 'A new level sends everyone a new notification.' : 'New words show everywhere within 15 seconds.'}</Text>
            <Button title="Save changes" loadingTitle="Saving…" loading={busy} disabled={!wordingReady(current, current.severity)} onPress={save} />
          </View>
        ) : undefined
      }>
      {notice && <Notice tone="error">{notice}</Notice>}
      {!alert || !current || !form ? (
        !notice && <ActivityIndicator color={colors.primary} />
      ) : (
        <>
          <PhonePreview
            wording={current}
            severity={current.severity}
            severityLabel={form.severities.find((s) => s.value === current.severity)?.label ?? ''}
            icon={alert.type}
            isDrill={alert.is_drill}
            location={alert.location ?? 'Whole campus'}
            place={alert}
          />
          <WordingFields value={current} onChange={set} severity={current.severity} limits={form.limits} errors={errors} />
          <View style={styles.part}>
            <Text style={type.heading} accessibilityRole="header">
              How serious?
            </Text>
            <LevelPicker levels={form.severities} value={current.severity} onChange={(severity) => set({ severity })} />
          </View>
        </>
      )}
    </Screen>
  );
}

/**
 * Who is safe (admin): the count, then the help requests on a map with "On my way" and "Helped", each college (a press
 * shows only its people), and who answered, "I need help" first with their note.
 */
export function SafetyScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [college, setCollege] = useState('');
  const { view, error, refresh } = useSafety(id ?? null, college);
  const alert = useActiveAlert(id);

  if (!view) {
    return <Screen title="Who is safe">{error ? <Notice tone="error">{error}</Notice> : <ActivityIndicator color={colors.primary} />}</Screen>;
  }

  const shown = view.colleges.find((c) => c.id === college);
  const waiting = (view.help_requests ?? []).filter((request) => request.status !== 'helped').length;

  return (
    <Screen title="Who is safe">
      {error && <Notice tone="error">{error}</Notice>}
      <View accessibilityLiveRegion="polite">
        <Text style={styles.count}>
          {view.safe} {view.safe === 1 ? 'is' : 'are'} safe
        </Text>
        <View style={styles.bars} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          {view.safe > 0 && <View style={[styles.bar, { flex: view.safe, backgroundColor: colors.safe }]} />}
          {view.need_help > 0 && <View style={[styles.bar, styles.least, { flex: view.need_help, backgroundColor: colors.alarm }]} />}
          {view.not_answered > 0 && <View style={[styles.bar, { flex: view.not_answered, backgroundColor: colors.inputBorder }]} />}
        </View>
        <View style={styles.between}>
          <Text style={[styles.asked, view.need_help === 0 && { color: colors.muted }]}>
            {view.need_help === 0 ? 'Nobody asked for help' : `${view.need_help} asked for help${waiting < view.need_help ? `, ${waiting} waiting` : ''}`}
          </Text>
          <Text style={type.small}>{view.not_answered} have not answered</Text>
        </View>
      </View>

      <HelpRequestsSection alert={alert} requests={view.help_requests ?? []} onChanged={refresh} />

      {view.colleges.length > 0 && (
        <Group title="By college">
          <Paper>
            {view.colleges.map((c, index) => (
              <Row
                key={c.id}
                first={index === 0}
                title={c.name}
                role="radio"
                selected={college === c.id}
                lit={college === c.id}
                hint={college === c.id ? 'Shows everyone again' : 'Shows only their answers'}
                label={`${c.name}, ${c.safe} of ${c.total} are safe`}
                end={
                  <View style={styles.college}>
                    <Text style={styles.collegeText}>
                      {c.safe} of {c.total}
                    </Text>
                    <View style={styles.collegeBar}>
                      <View style={[styles.collegeFill, { width: `${c.total > 0 ? (c.safe / c.total) * 100 : 0}%` }]} />
                    </View>
                  </View>
                }
                onPress={() => setCollege(college === c.id ? '' : c.id)}
              />
            ))}
          </Paper>
        </Group>
      )}

      <Group title={shown ? `Answers from ${shown.name}` : 'Answers'}>
        <Paper>
          {view.people.length === 0 ? (
            <Text style={styles.nobody}>Nobody has answered yet.</Text>
          ) : (
            view.people.map((person, index) => {
              const help = person.status === 'need_help';
              return (
                <View key={`${person.name}-${person.responded_at}-${index}`} style={help && styles.help}>
                  <Row
                    first={index === 0}
                    icon={<Face letters={lettersOf(person.name)} role={faceRole(person.role)} />}
                    title={person.name}
                    detail={[help && person.note ? person.note : null, alertTime(person.responded_at)].filter(Boolean).join('. ')}
                    end={<Tag title={help ? 'Help' : 'Safe'} tone={help ? 'red' : 'green'} />}
                  />
                </View>
              );
            })
          )}
        </Paper>
      </Group>
      <Text style={type.small}>Answers are seen only by administrators, and deleted 30 days after the alert ends.</Text>
    </Screen>
  );
}

/** Every alert that was sent, by day, and how it ended. A press shows the words and who did what (the admin's log). */
export function AlertHistoryScreen() {
  const overview = useResource(alertsStore);
  const [more, setMore] = useState<ManagedAlert[]>([]);
  const [page, setPage] = useState(1);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const meta = overview.data?.meta ?? null;
  const items = [...(overview.data?.history ?? []), ...more];

  const loadMore = async () => {
    setLoadingMore(true);
    setError(null);
    try {
      const next = await api<{ history: ManagedAlert[] }>(`/alerts?page=${page + 1}`);
      setMore((current) => [...current, ...next.history]);
      setPage(page + 1);
    } catch (failure) {
      setError(errorMessage(failure));
    } finally {
      setLoadingMore(false);
    }
  };

  return (
    <Screen title="Past alerts" onRefresh={() => alertsStore.load(true)} refreshing={false}>
      {!overview.data && <ActivityIndicator color={colors.primary} />}
      {overview.data && items.length === 0 && <Body muted>No alerts have been sent yet.</Body>}
      {byDay(items).map((group) => (
        <Group key={group.day} title={group.day}>
          <Paper>
            {group.alerts.map((item, index) => (
              <Past key={item.id} alert={item} first={index === 0} />
            ))}
          </Paper>
        </Group>
      ))}
      {error && <Notice tone="error">{error}</Notice>}
      {meta && page < meta.last_page && <Button title="Show older alerts" variant="quiet" loading={loadingMore} loadingTitle="Loading…" onPress={loadMore} />}
    </Screen>
  );
}

function Past({ alert, first }: { alert: ManagedAlert; first: boolean }) {
  const [open, setOpen] = useState(false);
  const ended = alert.resolved_at ? `${alert.resolution_label ?? 'Ended'} after ${lasted(alert.sent_at, alert.resolved_at)}` : 'Active now';
  const logs = alert.logs?.map((log) => `${log.action_label}${log.detail ? ` (${log.detail})` : ''} ${campusDateTime(log.at)} by ${log.by ?? 'a deleted account'}`);
  return (
    <View>
      <Row
        first={first}
        icon={<Kind icon={alertIcon(alert)} level={levelOf(alert)} />}
        title={alert.title}
        detail={`${alert.is_drill ? 'Drill. ' : ''}${alertPlace(alert)}. ${ended}`}
        hint={open ? 'Closes the details' : 'Shows the details'}
        end={<Icon name={open ? 'up' : 'down'} size={20} color={colors.faint} strokeWidth={2.2} />}
        onPress={() => setOpen(!open)}
      />
      {open && (
        <View style={styles.more}>
          {alert.what_to_do ? <Text style={styles.what}>{alert.what_to_do}</Text> : null}
          <Text style={type.body}>{alert.message}</Text>
          {alert.instructions ? <Text style={type.body}>{alert.instructions}</Text> : null}
          {alert.resolved_message ? <Text style={[type.body, { color: colors.safe }]}>{alert.resolved_message}</Text> : null}
          {(logs ?? [`Sent ${campusDateTime(alert.sent_at)} by ${alert.sent_by ?? 'a deleted account'}`]).map((line, index) => (
            <Text key={index} style={type.small}>
              {line}
            </Text>
          ))}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  center: { textAlign: 'center' },
  part: { gap: 12 },
  foot: { flex: 1, gap: 10 },
  lit: { flexDirection: 'row', alignItems: 'flex-start', gap: 12, paddingHorizontal: space.md, paddingVertical: 14, borderRadius: 16, backgroundColor: colors.lit },
  count: { ...type.title, color: colors.text, fontVariant: ['tabular-nums'] },
  bars: { flexDirection: 'row', gap: 3, marginTop: 10 },
  bar: { height: 10, borderRadius: 5 },
  least: { minWidth: 8 },
  between: { flexDirection: 'row', justifyContent: 'space-between', flexWrap: 'wrap', columnGap: 12, marginTop: 8 },
  asked: { fontFamily: fonts.semibold, fontSize: 15, lineHeight: 21, color: colors.alarm },
  college: { width: 104, gap: 6 },
  collegeText: { ...type.small, textAlign: 'right', fontVariant: ['tabular-nums'] },
  collegeBar: { height: 8, borderRadius: 4, overflow: 'hidden', backgroundColor: colors.road },
  collegeFill: { height: 8, borderRadius: 4, backgroundColor: colors.safe },
  help: { backgroundColor: colors.errorTint },
  nobody: { ...type.small, padding: space.md },
  more: { gap: 8, paddingHorizontal: space.md, paddingBottom: space.md },
  what: { fontFamily: fonts.semibold, fontSize: 17, lineHeight: 24, color: colors.text },
});
