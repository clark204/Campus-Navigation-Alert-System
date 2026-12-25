import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { BottomSheet } from '@/components/bottom-sheet';
import { DayPicker, RoomPicker, TimesPicker } from '@/components/class-form-parts';
import { Body, Button, Field, Notice, Screen } from '@/components/ui';
import { api, ApiError, errorMessage } from '@/lib/api';
import { scheduleStore } from '@/lib/portal-data';
import { dayLabel } from '@/lib/schedule';
import type { ClassItem, RoomChoices, Weekday } from '@/lib/types';
import { colors, fonts, type } from '@/theme';

type Form = { subject: string; section: string; day: Weekday | null; starts_at: string | null; ends_at: string | null; room_choice: string; room_other: string };

const fromClass = (item: ClassItem | undefined): Form => ({
  subject: item?.subject ?? '',
  section: item?.section ?? '',
  day: item?.day ?? null,
  starts_at: item?.starts_at ?? null,
  ends_at: item?.ends_at ?? null,
  room_choice: item?.room_choice ?? 'TBA',
  room_other: item?.room_other ?? '',
});

/** "16:00" plus an hour, for a new class's end time. */
const anHourLater = (time: string) => {
  const [h, m] = time.split(':').map(Number);
  return `${String(Math.min(h + 1, 23)).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
};

/**
 * Add a class, or edit or delete one (?id=), with the web form's fields and rules (SaveClassScheduleRequest): POST
 * or PUT /api/schedule, DELETE /api/schedule/{id}. The room is picked from the map's rooms, like the web. ?day= starts
 * a new class on that day.
 */
export default function ClassForm() {
  const { id, day } = useLocalSearchParams<{ id?: string; day?: Weekday }>();
  const existing = id ? scheduleStore.get().data?.classes.find((c) => String(c.id) === id) : undefined;
  const [form, setForm] = useState<Form>(() => ({ ...fromClass(existing), ...(!existing && day ? { day } : {}) }));
  const [choices, setChoices] = useState<RoomChoices | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  useEffect(() => {
    api<RoomChoices>('/schedule/rooms')
      .then(setChoices)
      .catch((failure) => setNotice(`The room list didn’t load. ${errorMessage(failure)}`));
  }, []);

  const set = <K extends keyof Form>(key: K, value: Form[K]) => {
    setForm((current) => ({ ...current, [key]: value }));
    setErrors(({ [key]: _, ...rest }) => rest);
  };

  if (id && !existing) {
    return (
      <Screen title="Class not found">
        <Body muted>It may have been deleted. Go back and pull down to refresh your schedule.</Body>
      </Screen>
    );
  }

  const apply = (classes: ClassItem[]) => {
    const current = scheduleStore.get().data;
    scheduleStore.set({ classes, term: current?.term ?? null });
  };

  const save = async () => {
    setBusy(true);
    setErrors({});
    setNotice(null);
    try {
      const body = { ...form, room_other: form.room_choice === 'other' ? form.room_other : '' };
      const result = await api<{ data: ClassItem }>(existing ? `/schedule/${existing.id}` : '/schedule', { method: existing ? 'PUT' : 'POST', body });
      const others = (scheduleStore.get().data?.classes ?? []).filter((c) => c.id !== result.data.id);
      apply([...others, result.data]);
      router.back();
    } catch (failure) {
      if (failure instanceof ApiError && failure.status === 422) setErrors(failure.fields);
      else setNotice(errorMessage(failure));
      setBusy(false);
    }
  };

  const remove = async () => {
    if (!existing) return;
    setBusy(true);
    setNotice(null);
    try {
      await api(`/schedule/${existing.id}`, { method: 'DELETE' });
      apply((scheduleStore.get().data?.classes ?? []).filter((c) => c.id !== existing.id));
      router.back();
    } catch (failure) {
      setNotice(errorMessage(failure));
      setBusy(false);
      setConfirmDelete(false);
    }
  };

  return (
    <Screen
      title={existing ? `Edit ${existing.subject}` : 'Add a class'}
      foot={<Button title={existing ? 'Save changes' : 'Add class'} loadingTitle="Saving…" loading={busy && !confirmDelete} disabled={busy} grow onPress={save} />}>
      {!existing && <Body muted>One meeting at a time. A class that meets twice a week is added twice.</Body>}
      {notice ? <Notice tone="error">{notice}</Notice> : null}

      <View style={styles.pair}>
        <View style={styles.flex}>
          <Field label="Subject" value={form.subject} onChangeText={(text) => set('subject', text)} placeholder="IT 119" autoCapitalize="characters" maxLength={50} error={errors.subject} />
        </View>
        <View style={styles.flex}>
          <Field label="Section" value={form.section} onChangeText={(text) => set('section', text)} placeholder="Optional" autoCapitalize="characters" maxLength={60} error={errors.section} />
        </View>
      </View>
      <DayPicker value={form.day} onChange={(value) => set('day', value)} error={errors.day} />
      <TimesPicker
        starts={form.starts_at}
        ends={form.ends_at}
        errors={{ starts: errors.starts_at, ends: errors.ends_at }}
        onChange={(side, time) => {
          if (side === 'ends') return set('ends_at', time);
          set('starts_at', time);
          if (!form.ends_at || form.ends_at <= time) set('ends_at', anHourLater(time));
        }}
      />
      <RoomPicker choices={choices} value={form.room_choice} onChange={(choice) => set('room_choice', choice)} error={errors.room_choice} />
      {form.room_choice === 'other' && (
        <Field label="Which place?" value={form.room_other} onChangeText={(text) => set('room_other', text)} placeholder="Gym" maxLength={100} error={errors.room_other} />
      )}

      {existing?.source === 'cor' && <Text style={type.small}>From your COR. If you import again, your change is kept.</Text>}
      {existing && (
        <Pressable onPress={() => setConfirmDelete(true)} accessibilityRole="button" style={({ pressed }) => [styles.delete, pressed && styles.pressed]}>
          <Text style={styles.deleteText}>Delete this class</Text>
        </Pressable>
      )}
      {existing && (
        <BottomSheet open={confirmDelete} title={`Delete ${existing.subject} on ${dayLabel(existing.day)}?`} onClose={() => setConfirmDelete(false)}>
          <Body muted>It leaves your schedule. You can add it again any time.</Body>
          <Button title="Delete" variant="danger" loadingTitle="Deleting…" loading={busy} onPress={remove} />
          <Button title="Keep it" variant="quiet" disabled={busy} onPress={() => setConfirmDelete(false)} />
        </BottomSheet>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  pressed: { opacity: 0.7 },
  pair: { flexDirection: 'row', gap: 12 },
  delete: { alignSelf: 'center', minHeight: 48, justifyContent: 'center', paddingHorizontal: 12 },
  deleteText: { fontFamily: fonts.semibold, fontSize: 16, lineHeight: 22, color: colors.alarm, textDecorationLine: 'underline' },
});
