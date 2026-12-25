import { useMemo, useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { formatTime, WEEKDAYS } from '@/lib/schedule';
import type { RoomChoices, Weekday } from '@/lib/types';
import { colors, fonts, radius, space, type } from '@/theme';
import { Icon } from './icon';
import { Chip, Chips, Group, Paper, Row } from './pieces';
import { Bar, KEYBOARD_BEHAVIOR } from './ui';

// The class form's pickers (app/portal/class-form.tsx): day, times and room. Taps, no typing of times.

/** Monday to Sunday, one row. */
export function DayPicker({ value, onChange, error }: { value: Weekday | null; onChange: (day: Weekday) => void; error?: string }) {
  return (
    <View style={styles.field}>
      <Text style={type.label}>Day</Text>
      <View style={styles.days} accessibilityRole="radiogroup">
        {WEEKDAYS.map((day) => {
          const on = day.value === value;
          return (
            <Pressable
              key={day.value}
              onPress={() => onChange(day.value)}
              accessibilityRole="radio"
              accessibilityLabel={day.label}
              accessibilityState={{ selected: on }}
              style={({ pressed }) => [styles.day, on && styles.dayOn, pressed && !on && styles.pressed]}>
              <Text style={[styles.dayText, on && { color: colors.white }]} maxFontSizeMultiplier={1.15}>
                {day.short}
              </Text>
            </Pressable>
          );
        })}
      </View>
      {error ? <Text style={styles.error}>{error}</Text> : null}
    </View>
  );
}

const HOURS = Array.from({ length: 17 }, (_, i) => i + 6); // 6 AM to 10 PM
const MINUTES = Array.from({ length: 12 }, (_, i) => i * 5);
const pad = (n: number) => String(n).padStart(2, '0');
const hourLabel = (h: number) => `${h % 12 === 0 ? 12 : h % 12} ${h < 12 ? 'AM' : 'PM'}`;

type Side = 'starts' | 'ends';
type TimesProps = { starts: string | null; ends: string | null; onChange: (side: Side, time: string) => void; errors: { starts?: string; ends?: string } };

/** When it starts and ends, side by side. A press opens the hours and minutes (steps of 5, like on a COR). */
export function TimesPicker({ starts, ends, onChange, errors }: TimesProps) {
  const [open, setOpen] = useState<Side | null>(null);
  const times = { starts, ends };
  const [hour, minute] = (open && times[open]) ? times[open]!.split(':').map(Number) : [null, null];
  const error = errors.starts ?? errors.ends;
  return (
    <View style={styles.field}>
      <View style={styles.times}>
        {(['starts', 'ends'] as const).map((side) => {
          const value = times[side];
          const label = side === 'starts' ? 'Starts' : 'Ends';
          return (
            <View key={side} style={[styles.field, styles.flex]}>
              <Text style={type.label}>{label}</Text>
              <Pressable
                onPress={() => setOpen(open === side ? null : side)}
                accessibilityRole="button"
                accessibilityLabel={`${label}, ${value ? formatTime(value) : 'not chosen'}`}
                accessibilityState={{ expanded: open === side }}
                style={[styles.time, open === side && styles.timeOpen, !!errors[side] && styles.timeError]}>
                <Text style={[styles.timeText, !value && { color: colors.placeholder }]}>{value ? formatTime(value) : 'Choose'}</Text>
              </Pressable>
            </View>
          );
        })}
      </View>
      {error ? <Text style={styles.error}>{error}</Text> : null}
      {open && (
        <View style={styles.panel}>
          <Text style={type.label}>{open === 'starts' ? 'Starts at' : 'Ends at'}</Text>
          <Chips>
            {HOURS.map((h) => (
              <Chip key={h} title={hourLabel(h)} on={h === hour} onPress={() => onChange(open, `${pad(h)}:${pad(minute ?? 0)}`)} />
            ))}
          </Chips>
          <Text style={type.label}>Minutes</Text>
          <Chips>
            {MINUTES.map((m) => (
              <Chip
                key={m}
                title={pad(m)}
                label={`${m} minutes`}
                on={m === minute}
                onPress={() => {
                  onChange(open, `${pad(hour ?? 8)}:${pad(m)}`);
                  setOpen(null);
                }}
              />
            ))}
          </Chips>
        </View>
      )}
    </View>
  );
}

/** The room of a choice, and the building it is in. */
function roomOfChoice(choices: RoomChoices | null, choice: string): { title: string; detail: string | null } {
  if (choice === 'other') return { title: 'Somewhere not on the map', detail: null };
  const fixed = choices?.choices.find((c) => c.value === choice);
  if (fixed) return { title: fixed.label, detail: null };
  for (const building of choices?.buildings ?? []) {
    const room = building.rooms.find((r) => r.code === choice);
    if (room) return { title: room.label, detail: building.name };
  }
  return { title: choice === 'TBA' ? 'Not announced yet' : choice, detail: null };
}

type RoomProps = { choices: RoomChoices | null; value: string; onChange: (choice: string) => void; error?: string };

/** The room, with the list of rooms (GET /api/schedule/rooms) on a page of its own, like the web form's dropdown. */
export function RoomPicker({ choices, value, onChange, error }: RoomProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const words = query.trim().toLowerCase();
  const room = roomOfChoice(choices, value);

  const buildings = useMemo(() => {
    if (!choices) return [];
    if (!words) return choices.buildings;
    return choices.buildings
      .map((b) => ({ ...b, rooms: b.name.toLowerCase().includes(words) ? b.rooms : b.rooms.filter((r) => r.label.toLowerCase().includes(words)) }))
      .filter((b) => b.rooms.length > 0);
  }, [choices, words]);

  const close = () => {
    setOpen(false);
    setQuery('');
  };
  const choice = (key: string, title: string, first: boolean) => (
    <Row
      key={key}
      first={first}
      lines={0}
      title={title}
      role="radio"
      selected={value === key}
      lit={value === key}
      end={value === key ? <Icon name="check" size={22} color={colors.primary} strokeWidth={2.6} /> : null}
      onPress={() => {
        onChange(key);
        close();
      }}
    />
  );

  return (
    <View style={styles.field}>
      <Text style={type.label}>Room</Text>
      <Paper style={error ? styles.timeError : undefined}>
        <Row first icon="pin" title={room.title} detail={room.detail} hint="Opens the list of rooms" onPress={() => setOpen(true)} end={<Text style={styles.change}>Change</Text>} />
      </Paper>
      {error ? <Text style={styles.error}>{error}</Text> : null}

      <Modal visible={open} animationType="slide" onRequestClose={close}>
        <SafeAreaView style={styles.sheet}>
          <Bar title="Where does it meet?" onBack={close} />
          <View style={styles.search}>
            <Icon name="search" size={22} color={colors.primary} strokeWidth={2.2} />
            <TextInput
              value={query}
              onChangeText={setQuery}
              placeholder="Room or building"
              placeholderTextColor={colors.placeholder}
              autoCorrect={false}
              accessibilityLabel="Search rooms or buildings"
              style={styles.searchInput}
            />
          </View>
          <KeyboardAvoidingView style={styles.flex} behavior={KEYBOARD_BEHAVIOR}>
            {!choices ? (
              <ActivityIndicator color={colors.primary} style={{ marginTop: space.lg }} />
            ) : (
              <ScrollView contentContainerStyle={styles.sheetList} keyboardShouldPersistTaps="handled">
                {words === '' && <Paper>{choices.choices.map((one, index) => choice(one.value, one.label, index === 0))}</Paper>}
                {buildings.map((building) => (
                  <Group key={building.name} title={building.name}>
                    <Paper>{building.rooms.map((one, index) => choice(one.code, one.label, index === 0))}</Paper>
                  </Group>
                ))}
                {words !== '' && buildings.length === 0 && (
                  <>
                    <Text style={type.body}>No room called “{query.trim()}” on the map.</Text>
                    <Paper>{choice('other', 'Somewhere not on the map', true)}</Paper>
                  </>
                )}
              </ScrollView>
            )}
          </KeyboardAvoidingView>
        </SafeAreaView>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  field: { gap: 6 },
  error: { fontFamily: fonts.medium, fontSize: 15, lineHeight: 21, color: colors.error },
  days: { flexDirection: 'row', gap: 5 },
  day: { flex: 1, minHeight: 48, alignItems: 'center', justifyContent: 'center', borderRadius: 24, borderWidth: 1.5, borderColor: colors.border, backgroundColor: colors.surface },
  dayOn: { backgroundColor: colors.primary, borderColor: colors.primary },
  dayText: { fontFamily: fonts.semibold, fontSize: 14, lineHeight: 19, color: colors.primary },
  pressed: { backgroundColor: colors.tint },
  times: { flexDirection: 'row', gap: 12 },
  time: { minHeight: 54, justifyContent: 'center', paddingHorizontal: space.md, borderWidth: 1.5, borderColor: colors.inputBorder, borderRadius: radius.md, backgroundColor: colors.surface },
  timeOpen: { borderColor: colors.primary, boxShadow: '0 0 0 3px rgba(197,155,39,0.35)' },
  timeError: { borderColor: colors.error },
  timeText: { fontFamily: fonts.regular, fontSize: 17, lineHeight: 23, color: colors.text, fontVariant: ['tabular-nums'] },
  panel: { gap: 10, marginTop: 4, padding: 14, borderRadius: radius.lg, backgroundColor: colors.road },
  change: { fontFamily: fonts.semibold, fontSize: 16, lineHeight: 22, color: colors.primary },
  sheet: { flex: 1, backgroundColor: colors.bg },
  search: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 54, marginHorizontal: space.lg, marginBottom: 6, paddingLeft: space.md, borderWidth: 1.5, borderColor: colors.inputBorder, borderRadius: radius.md, backgroundColor: colors.surface },
  searchInput: { flex: 1, minHeight: 52, fontFamily: fonts.regular, fontSize: 17, color: colors.text },
  sheetList: { gap: 20, paddingHorizontal: space.lg, paddingTop: 10, paddingBottom: space.xl * 2 },
});
