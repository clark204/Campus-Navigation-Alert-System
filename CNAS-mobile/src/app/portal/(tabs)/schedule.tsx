import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { DayRoad } from '@/components/day-road';
import { Paper, Row } from '@/components/pieces';
import { LoadState, useMinute } from '@/components/portal-parts';
import { Body, Button, IconButton, Screen, Title } from '@/components/ui';
import { scheduleStore, useResource } from '@/lib/portal-data';
import { campusNow, classesOn, dayLabel, formatTime, nextClass, scheduleName, weekDates, weekDays, WEEKDAYS } from '@/lib/schedule';
import { useSession } from '@/lib/session';
import type { ClassItem, Weekday } from '@/lib/types';
import { colors, fonts, type } from '@/theme';

/**
 * "My schedule" (students) or "My classes" (faculty), like the web portal (docs/schedule.md): one day at a time on a
 * road that goes down, each class as tall as it is long. Go opens directions; a press on the class edits or deletes
 * it. The last copy shows offline (portal-data.ts).
 */
export default function ScheduleScreen() {
  const { user } = useSession();
  const schedule = useResource(scheduleStore);
  const [picked, setPicked] = useState<Weekday | null>(null);
  useMinute();

  const name = scheduleName(user) ?? 'My schedule';
  const isStudent = user?.role === 'student';
  const classes = schedule.data?.classes ?? [];
  const days = weekDays(classes);
  const today = campusNow().day;
  const day = picked && days.includes(picked) ? picked : days.includes(today) ? today : days[0];
  const dates = weekDates(days);
  const shown = classesOn(classes, day);
  const next = nextClass(classes);

  const edit = (item: ClassItem) => router.push({ pathname: '/portal/class-form', params: { id: String(item.id) } });
  const add = () => router.push({ pathname: '/portal/class-form', params: classes.length > 0 ? { day } : {} });
  const importCor = () => router.push('/portal/schedule-import');

  return (
    <Screen onRefresh={() => scheduleStore.load(true)} refreshing={schedule.loading && schedule.data !== null}>
      <View style={styles.head}>
        <View style={styles.flex}>
          <Title>{name}</Title>
        </View>
        {classes.length > 0 && <IconButton icon="plus" label="Add a class" filled onPress={add} />}
      </View>

      <LoadState resource={schedule} what="schedule" onRetry={() => scheduleStore.load(true)} />

      {schedule.data && classes.length === 0 && (
        <Paper pad style={styles.empty}>
          <Text style={type.heading}>No classes yet</Text>
          <Body muted>
            {isStudent
              ? 'Your COR fills your whole week at once. You can also add your classes one at a time.'
              : 'Add the classes you teach this term, one meeting at a time. A class that meets twice a week is added twice.'}
          </Body>
          {isStudent && <Button title="Import from COR" icon="upload" onPress={importCor} />}
          <Button title={isStudent ? 'Add a class' : 'Add your first class'} variant={isStudent ? 'quiet' : 'primary'} onPress={add} />
        </Paper>
      )}

      {classes.length > 0 && (
        <>
          <View style={styles.days} accessibilityRole="tablist">
            {days.map((one) => {
              const on = one === day;
              const count = classesOn(classes, one).length;
              return (
                <Pressable
                  key={one}
                  onPress={() => setPicked(one)}
                  accessibilityRole="tab"
                  accessibilityState={{ selected: on }}
                  accessibilityLabel={`${dayLabel(one)}${one === today ? ', today' : ''}, ${count === 0 ? 'no classes' : `${count} ${count === 1 ? 'class' : 'classes'}`}`}
                  style={({ pressed }) => [styles.day, on && styles.dayOn, pressed && !on && styles.dayPressed]}>
                  <Text style={[styles.dayName, on && styles.inkOn]} maxFontSizeMultiplier={1.15}>
                    {WEEKDAYS.find((d) => d.value === one)!.short}
                  </Text>
                  <Text style={[styles.dayDate, on && styles.inkOn]} maxFontSizeMultiplier={1.15}>
                    {dates[one]}
                  </Text>
                  <View style={styles.dots}>
                    {Array.from({ length: Math.min(count, 4) }, (_, i) => (
                      <View key={i} style={[styles.dot, on && styles.dotOn]} />
                    ))}
                  </View>
                </Pressable>
              );
            })}
          </View>

          {shown.length > 0 ? (
            <DayRoad key={day} classes={shown} today={day === today} onOpen={edit} onGo={(code) => router.push({ pathname: '/navigate', params: { to: code } })} />
          ) : (
            <Paper pad style={styles.free}>
              <Text style={type.heading}>No classes on {dayLabel(day)}</Text>
              {next && (
                <Body muted>
                  Next is {next.class.subject}, {next.when === 'Now' ? 'now' : `${next.when === 'Today' || next.when === 'Tomorrow' ? next.when.toLowerCase() : next.when} at ${formatTime(next.class.starts_at)}`}.
                </Body>
              )}
            </Paper>
          )}

          {isStudent && (
            <Paper>
              <Row first icon="upload" title="Import from COR" detail={schedule.data?.term ?? 'No current term yet'} onPress={importCor} />
            </Paper>
          )}
        </>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 48 },
  empty: { gap: 14 },
  free: { gap: 4 },
  days: { flexDirection: 'row', gap: 4 },
  day: { flex: 1, minHeight: 64, alignItems: 'center', gap: 1, paddingTop: 7, paddingBottom: 6, borderRadius: 14 },
  dayOn: { backgroundColor: colors.primary },
  dayPressed: { backgroundColor: colors.tint },
  dayName: { fontFamily: fonts.semibold, fontSize: 14, lineHeight: 18, color: colors.muted },
  dayDate: { fontFamily: fonts.semibold, fontSize: 19, lineHeight: 24, color: colors.text, fontVariant: ['tabular-nums'] },
  inkOn: { color: colors.white },
  dots: { flexDirection: 'row', gap: 3, height: 5 },
  dot: { width: 5, height: 5, borderRadius: 3, backgroundColor: colors.secondary },
  dotOn: { backgroundColor: colors.amber },
});
