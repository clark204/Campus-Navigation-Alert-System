import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import type { ConcernPage, DashboardStats } from '@/lib/admin';
import { useCampusMap } from '@/lib/campus-map';
import { prepareNavigation } from '@/lib/navigation/engine';
import { colors, fonts, space, type } from '@/theme';
import { Icon, type IconName } from '../icon';
import { Spot } from '../navigation/map-layers';
import { Paper, Row } from '../pieces';
import { StillMap, type MapMark } from '../still-map';
import { Student, useWalk } from '../student';

// The administrator's overview, the same numbers as the website's (CNAS-web AdminAnalytics): what to check, the week on
// the road, and where people go.

/** How long something has waited: "40 min", "5 hours", "2 days". */
export function waited(iso: string | null, now = Date.now()): string {
  if (!iso) return '';
  const minutes = Math.max(1, Math.floor((now - new Date(iso).getTime()) / 60000));
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} ${hours === 1 ? 'hour' : 'hours'}`;
  const days = Math.floor(hours / 24);
  return `${days} ${days === 1 ? 'day' : 'days'}`;
}

type Check = { key: string; icon: IconName; title: string; detail: string; urgent?: boolean; open: () => void };

/** "Things to check": what is wrong first, then concerns, the last alert's answers, who alerts reach, and new accounts. */
export function ThingsToCheck({ stats, concerns }: { stats: DashboardStats; concerns: ConcernPage | null }) {
  const open = stats.concerns.open;
  // The open concerns come newest first: the last one is the oldest when they all fit on the first page.
  const oldest = concerns && concerns.meta.last_page === 1 ? concerns.data.at(-1) : undefined;
  const last = stats.alerts.last;
  const reach = stats.reach.phones + stats.reach.browsers;
  const status = () => router.push('/admin/system-status');

  const checks: (Check | false | null | undefined)[] = [
    stats.jobs_warning ? { key: 'jobs', icon: 'bolt', title: 'Alerts and emails may not be going out', detail: stats.jobs_warning, urgent: true, open: status } : null,
    stats.term_warning
      ? {
          key: 'term',
          icon: 'calendar',
          title: stats.term_warning.kind === 'closed' ? 'Students can’t register' : 'Is the school term still right?',
          detail: stats.term_warning.message,
          urgent: stats.term_warning.kind === 'closed',
          open: () => router.push('/admin/academic-term'),
        }
      : null,
    {
      key: 'concerns',
      icon: 'inbox',
      title: open === 0 ? 'No concerns to answer' : `${open} ${open === 1 ? 'concern' : 'concerns'} to answer`,
      detail: open > 0 && oldest ? `The oldest has waited ${waited(oldest.sent_at)}` : `${stats.concerns.last_30} came in the last 30 days`,
      open: () => router.navigate('/admin/concerns'),
    },
    last && {
      key: 'last',
      icon: 'check',
      title: `${last.answered} of ${last.accounts} answered the last ${last.is_drill ? 'drill' : 'emergency'}`,
      detail: `${last.title}, ${new Date(last.sent_at).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'Asia/Manila' })}`,
      open: () => router.push('/admin/alert-history'),
    },
    { key: 'reach', icon: 'bell', title: `${reach} phones and browsers get alerts`, detail: `${stats.reach.phones} with the app, ${stats.reach.browsers} on the website`, open: status },
    {
      key: 'accounts',
      icon: 'users',
      title: `${stats.accounts.total} ${stats.accounts.total === 1 ? 'account' : 'accounts'}`,
      detail: stats.accounts.this_week === 0 ? 'No new ones this week' : `${stats.accounts.this_week} new this week`,
      open: () => router.navigate('/admin/accounts'),
    },
  ];

  return (
    <Paper>
      <Text style={[type.row, styles.head]} accessibilityRole="header">
        Things to check
      </Text>
      {checks.map((check) =>
        check ? (
          <Row
            key={check.key}
            icon={<Icon name={check.icon} size={24} color={check.urgent ? colors.alarm : colors.primary} strokeWidth={1.9} />}
            lit={check.key === 'term' || check.key === 'jobs'}
            lines={0}
            title={check.title}
            detail={check.detail}
            onPress={check.open}
          />
        ) : null,
      )}
    </Paper>
  );
}

const ROAD_TALL = 124;
const dayName = (date: string, style: 'short' | 'long') => new Date(`${date}T00:00:00`).toLocaleDateString('en-US', { weekday: style });

/** The last seven days standing on a road, today in gold with the student. Press a day for the website and the app apart. */
export function WeekRoad({ stats }: { stats: DashboardStats }) {
  const days = stats.sign_ins.days.slice(-7);
  const [picked, setPicked] = useState<number | null>(null);
  const walk = useWalk('week', 1.6);
  const totals = days.map((day) => day.web + day.app);
  const most = Math.max(1, ...totals);
  const today = totals.at(-1) ?? 0;
  const day = picked === null ? null : days[picked];
  const count = (value: number) => `${value} ${value === 1 ? 'sign in' : 'sign ins'}`;

  return (
    <Paper pad>
      <Text style={type.heading} accessibilityRole="header">
        {count(today)} today
      </Text>
      <Text style={type.small} accessibilityLiveRegion="polite">
        {day
          ? `${picked === days.length - 1 ? 'Today' : dayName(day.date, 'long')}: ${day.web} on the website, ${day.app} in the app`
          : `${count(stats.sign_ins.last_7)} in 7 days, by ${stats.sign_ins.people_7} ${stats.sign_ins.people_7 === 1 ? 'person' : 'people'}`}
      </Text>
      <View style={styles.week}>
        <View style={styles.road} />
        {days.map((each, index) => {
          const now = index === days.length - 1;
          const total = totals[index];
          return (
            <Pressable
              key={each.date}
              onPress={() => setPicked(picked === index ? null : index)}
              accessibilityRole="button"
              accessibilityState={{ selected: picked === index }}
              accessibilityLabel={`${now ? 'Today' : dayName(each.date, 'long')}, ${count(total)}`}
              style={styles.day}>
              {!now && <Text style={styles.dayCount} maxFontSizeMultiplier={1.2}>{total}</Text>}
              <View style={[styles.bar, { height: Math.max(3, (total / most) * ROAD_TALL) }, now && styles.barNow, picked === index && styles.barPicked]} />
              <Text style={[styles.dayName, now && styles.dayNow]} maxFontSizeMultiplier={1.15}>
                {now ? 'Today' : dayName(each.date, 'short')}
              </Text>
            </Pressable>
          );
        })}
        <View style={[styles.walker, { left: `${(100 / 14) * 13 * (0.6 + 0.4 * walk.share)}%` }]} pointerEvents="none">
          <Student height={62} strides={walk.share * 3} pace={walk.pace} />
        </View>
      </View>
    </Paper>
  );
}

/** Where people go: the most asked for rooms, with the same numbers on the campus map. */
export function WherePeopleGo({ places }: { places: DashboardStats['places']['started'] }) {
  const { map } = useCampusMap();
  const top = useMemo(() => places.slice(0, 5), [places]);
  const spots = useMemo(() => {
    if (!map) return [];
    const navigation = prepareNavigation(map);
    return top.flatMap((place, index): MapMark[] => {
      const found = navigation.placeById.get(place.code);
      const node = found && navigation.graph.nodes.get(found.nodeId);
      return node ? [{ key: place.code, at: node.coord, node: <Spot gold>{String(index + 1)}</Spot> }] : [];
    });
  }, [map, top]);

  return (
    <Paper>
      <View style={styles.title}>
        <Text style={type.heading} accessibilityRole="header">
          Where people go
        </Text>
        <Text style={type.small}>{top.length > 0 ? 'Most asked for directions' : 'No one has asked for directions to a room yet.'}</Text>
      </View>
      {spots.length > 0 && <StillMap style={styles.map} fit={spots.map((spot) => spot.at)} pad={{ top: 34, right: 34, bottom: 34, left: 34 }} marks={spots} />}
      {top.map((place, index) => (
        <Row
          key={place.code}
          icon={
            <View style={styles.spot}>
              <Spot gold>{String(index + 1)}</Spot>
            </View>
          }
          title={place.name}
          end={
            <Text style={styles.times}>
              {place.count} {place.count === 1 ? 'time' : 'times'}
            </Text>
          }
        />
      ))}
    </Paper>
  );
}

const styles = StyleSheet.create({
  head: { paddingHorizontal: space.md, paddingVertical: 14 },
  title: { paddingHorizontal: 18, paddingTop: 16, paddingBottom: 12 },
  map: { height: 190 },
  spot: { width: 30, height: 30, alignItems: 'center', justifyContent: 'center' },
  times: { ...type.small, fontVariant: ['tabular-nums'] },
  week: { flexDirection: 'row', gap: 5, height: 208, marginTop: 14 },
  road: { position: 'absolute', left: 0, right: 0, bottom: 26, height: 11, borderRadius: 9, backgroundColor: colors.amber },
  day: { flex: 1, alignItems: 'center', justifyContent: 'flex-end', paddingBottom: 37 },
  dayCount: { fontFamily: fonts.semibold, fontSize: 16, lineHeight: 22, color: colors.text, fontVariant: ['tabular-nums'] },
  bar: { width: '100%', borderTopLeftRadius: 9, borderTopRightRadius: 9, borderBottomLeftRadius: 2, borderBottomRightRadius: 2, backgroundColor: colors.primary },
  barNow: { backgroundColor: colors.amber },
  barPicked: { borderWidth: 3, borderColor: colors.secondary },
  // Wider than its bar: "Today" needs a little more.
  dayName: { position: 'absolute', bottom: 0, left: -8, right: -8, textAlign: 'center', fontFamily: fonts.regular, fontSize: 13, lineHeight: 18, color: colors.muted },
  dayNow: { fontFamily: fonts.semibold, color: colors.primary },
  walker: { position: 'absolute', bottom: 28, width: 38, marginLeft: -19, alignItems: 'center' },
});
