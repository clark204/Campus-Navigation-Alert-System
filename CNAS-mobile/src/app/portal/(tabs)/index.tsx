import { router, useFocusEffect } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { AnsweredLine } from '@/components/alert-parts';
import { DayTrack } from '@/components/day-road';
import { EmergencyContacts } from '@/components/emergency-contacts';
import { Icon } from '@/components/icon';
import { Chip, ChipSlide, Count, Face, GoButton, Paper, Row } from '@/components/pieces';
import { LoadState, useMinute } from '@/components/portal-parts';
import { PushCard } from '@/components/push-card';
import { Button, Screen } from '@/components/ui';
import { alertKind } from '@/lib/alert-rules';
import { useAlerts } from '@/lib/alerts';
import { useCampusMap } from '@/lib/campus-map';
import { ordinal, prepareNavigation } from '@/lib/navigation/engine';
import { quickPlaces, routeFromGate } from '@/lib/navigation/places';
import { formatMinutes } from '@/lib/navigation/session';
import { bellStore, placesStore, scheduleStore, useResource } from '@/lib/portal-data';
import { initials } from '@/lib/roles';
import { campusNow, classesOn, formatTime, nextClass, nextDay, roomOf, scheduleName } from '@/lib/schedule';
import { useSession } from '@/lib/session';
import type { ClassItem } from '@/lib/types';
import { colors, fonts, radius, space, type } from '@/theme';

const directions = (code: string) => router.push({ pathname: '/navigate', params: { to: code } });
const openClass = (item: ClassItem) => router.push({ pathname: '/portal/class-form', params: { id: String(item.id) } });

/**
 * Portal home (students, faculty and staff): the day as a road with the next room as the biggest thing on it, then
 * where to go, the next day, and alerts, help and the emergency numbers. Staff don't teach, so they get no road
 * (docs/schedule.md).
 */
export default function PortalHome() {
  const { user, setVerifyLater } = useSession();
  const { banner, reached } = useAlerts();
  const { map } = useCampusMap();
  const schedule = useResource(scheduleStore);
  const places = useResource(placesStore);
  const bell = useResource(bellStore);
  const [refreshing, setRefreshing] = useState(false);
  useMinute();

  // Back on Home (from Help & contact, a class edit…): refresh what may have changed (each skips if it's fresh).
  useFocusEffect(
    useCallback(() => {
      bellStore.load();
      scheduleStore.load();
      placesStore.load();
    }, []),
  );
  const navigation = useMemo(() => (map ? prepareNavigation(map) : null), [map]);

  if (!user) return null;

  const refresh = async () => {
    setRefreshing(true);
    await Promise.all([bellStore.load(true), scheduleStore.load(true), placesStore.load(true)]);
    setRefreshing(false);
  };

  const now = campusNow();
  const hour = Number(now.time.slice(0, 2));
  const name = user.first_name?.trim() || user.email;
  const unread = bell.data?.unread_count ?? 0;
  const scheduleTitle = scheduleName(user);
  const classes = schedule.data?.classes ?? [];
  const tomorrow = scheduleTitle ? nextDay(classes) : null;

  // The two places saved last and the last one gone to, else rooms many people look for.
  const saved = (places.data?.saved ?? []).slice(0, 2);
  const recent = (places.data?.recent ?? []).filter((place) => !saved.some((one) => one.code === place.code)).slice(0, 1);
  const quick = saved.length + recent.length === 0 && navigation ? quickPlaces(navigation).slice(0, 3) : [];

  return (
    <Screen onRefresh={refresh} refreshing={refreshing}>
      <AnsweredLine />
      <View style={styles.hello}>
        <Pressable onPress={() => router.navigate('/portal/account')} accessibilityRole="button" accessibilityLabel="Your account" style={({ pressed }) => [styles.who, pressed && styles.pressed]}>
          <Face letters={initials(user)} role={user.role} />
          <View style={styles.flex}>
            <Text style={type.small}>{new Date().toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', timeZone: 'Asia/Manila' })}</Text>
            <Text style={styles.greeting} accessibilityRole="header">
              Good {hour < 12 ? 'morning' : hour < 18 ? 'afternoon' : 'evening'}, {name}
            </Text>
          </View>
        </Pressable>
        <Pressable
          onPress={() => router.push('/portal/notifications')}
          accessibilityRole="button"
          accessibilityLabel={unread > 0 ? `Notifications, ${unread} new` : 'Notifications'}
          style={({ pressed }) => [styles.bell, pressed && styles.pressed]}>
          <Icon name="bell" size={24} color={colors.primary} strokeWidth={2} />
          {unread > 0 && (
            <View style={styles.bellCount}>
              <Count value={unread} />
            </View>
          )}
        </Pressable>
      </View>

      {!user.email_verified && (
        <Paper>
          <Row first lit icon="mail" title="Check your email" detail={`Type the code we sent to ${user.email}`} onPress={() => setVerifyLater(false)} />
        </Paper>
      )}

      {scheduleTitle &&
        (schedule.data ? (
          <Today classes={classes} student={user.role === 'student'} walkTo={(code) => {
            const place = navigation?.placeById.get(code);
            const route = place && navigation ? routeFromGate(navigation, place) : null;
            return { floor: place?.floor ?? null, walk: route ? formatMinutes(route.length) : null };
          }} />
        ) : (
          <LoadState resource={schedule} what="schedule" onRetry={() => scheduleStore.load(true)} />
        ))}

      <PushCard compact />

      <View style={styles.where}>
        <Text style={type.heading} accessibilityRole="header">
          Where to?
        </Text>
        <Pressable
          onPress={() => router.push('/navigate')}
          accessibilityRole="button"
          accessibilityLabel="Find a room, building or office"
          style={({ pressed }) => [styles.search, pressed && styles.pressed]}>
          <Icon name="search" size={22} color={colors.primary} strokeWidth={2.2} />
          <Text style={styles.searchText} numberOfLines={1}>
            Room, building or office
          </Text>
        </Pressable>
        <ChipSlide>
          {saved.map((place) => (
            <Chip key={place.code} icon="star" title={place.name} label={`Directions to ${place.name}, a saved place`} onPress={() => directions(place.code)} />
          ))}
          {recent.map((place) => (
            <Chip key={place.code} icon="history" title={place.name} label={`Directions to ${place.name}, where you went last`} onPress={() => directions(place.code)} />
          ))}
          {quick.map((place) => (
            <Chip key={place.id} icon="go" title={place.name} label={`Directions to ${place.name}`} onPress={() => directions(place.id)} />
          ))}
          <Chip icon="walk" title="CR" label="Find the nearest CR" onPress={() => router.push({ pathname: '/navigate', params: { kind: 'cr' } })} />
        </ChipSlide>
      </View>

      {tomorrow && (
        <Paper>
          <View style={styles.dayHead}>
            <Text style={[type.row, styles.flex]} accessibilityRole="header">
              {tomorrow.when}
            </Text>
            <Button title={scheduleTitle!} variant="link" onPress={() => router.navigate('/portal/schedule')} />
          </View>
          {tomorrow.classes.map((item) => (
            <Row
              key={item.id}
              title={item.subject}
              detail={`${formatTime(item.starts_at)}, ${roomOf(item).label}`}
              end={item.room_code ? <GoButton label={`Directions to ${item.room_name}`} onPress={() => directions(item.room_code!)} /> : null}
            />
          ))}
        </Paper>
      )}

      <Paper>
        {/* Faculty and staff the admin trusts send and end alerts from here (like their portal's Emergency alerts). */}
        {user.can_send_alerts && <Row first icon="megaphone" title="Send an alert" detail="Warn the campus, or end the active alert" lines={0} onPress={() => router.push('/portal/alerts')} />}
        <Row
          first={!user.can_send_alerts}
          icon="flag"
          title="Campus alerts"
          detail={banner?.status === 'active' ? `${alertKind(banner)}: ${banner.title}` : reached ? 'Nothing active now' : reached === null ? 'Checking…' : 'Can’t check without internet'}
          onPress={() => router.push('/portal/campus-alerts')}
        />
        <Row
          icon="chat"
          title="Help & contact"
          detail={unread > 0 ? 'The administrator replied' : 'Ask the administrator a question'}
          end={unread > 0 ? <Count value={unread} /> : undefined}
          label={unread > 0 ? 'Help and contact, the administrator replied' : undefined}
          onPress={() => router.push('/portal/help')}
        />
      </Paper>

      <EmergencyContacts />
    </Screen>
  );
}

const minutesUntil = (time: string, now: string) => {
  const [a, b] = [time, now].map((text) => Number(text.slice(0, 2)) * 60 + Number(text.slice(3, 5)));
  return a - b;
};

/** Today on the road, with the next room over it. */
function Today({ classes, student, walkTo }: { classes: ClassItem[]; student: boolean; walkTo: (code: string) => { floor: number | null; walk: string | null } }) {
  if (classes.length === 0) {
    return (
      <Paper pad>
        <Text style={styles.headline} accessibilityRole="header">
          Your day starts with a schedule
        </Text>
        <Text style={[type.body, styles.under, { color: colors.muted }]}>
          {student ? 'Upload your COR and your classes stand on this road, with directions to each room.' : 'Add the classes you teach and they stand on this road, with directions to each room.'}
        </Text>
        <View style={styles.starts}>
          {student && <Button title="Import from COR" icon="upload" onPress={() => router.push('/portal/schedule-import')} />}
          <Button title={student ? 'Add a class myself' : 'Add a class'} variant={student ? 'quiet' : 'primary'} onPress={() => router.push('/portal/class-form')} />
        </View>
        <DayTrack classes={[]} onOpen={openClass} />
      </Paper>
    );
  }

  const now = campusNow();
  const today = classesOn(classes, now.day);
  const next = nextClass(classes);
  const current = next && (next.when === 'Now' || next.when === 'Today') ? next : null;
  let headline = today.length > 0 ? 'No more classes today' : 'No classes today';
  if (current?.when === 'Now') headline = `${current.class.subject} until ${formatTime(current.class.ends_at)}`;
  else if (current) {
    const minutes = minutesUntil(current.class.starts_at, now.time);
    headline = minutes < 60 ? `${current.class.subject} starts in ${minutes} min` : `${current.class.subject} at ${formatTime(current.class.starts_at)}`;
  }
  const room = current && roomOf(current.class);
  const way = current?.class.room_code ? walkTo(current.class.room_code) : null;
  const about = way ? [way.floor ? `${ordinal(way.floor)} floor` : null, way.walk ? `${way.walk} from the gate` : null].filter(Boolean).join(', ') : '';

  return (
    <Paper pad>
      <Text style={styles.headline} accessibilityRole="header">
        {headline}
      </Text>
      {room ? (
        <View style={styles.room}>
          <Icon name={room.kind === 'online' ? 'screen' : room.kind === 'tba' ? 'clock' : 'pin'} size={20} color={colors.primary} strokeWidth={2} />
          <Text style={[type.body, styles.flex]}>
            <Text style={styles.roomName}>{room.label}</Text>
            {about ? <Text style={type.small}>{`  ${about}`}</Text> : null}
          </Text>
        </View>
      ) : (
        <Text style={[type.body, styles.under, { color: colors.muted }]}>{today.length > 0 ? 'You are done for the day.' : 'The road is all yours.'}</Text>
      )}
      {current?.class.room_code ? (
        <View style={styles.starts}>
          <Button title={`Directions to ${room!.label}`} icon="go" onPress={() => directions(current.class.room_code!)} />
        </View>
      ) : null}
      <DayTrack classes={today} onOpen={openClass} />
    </Paper>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  pressed: { opacity: 0.75 },
  hello: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  who: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 12 },
  greeting: { ...type.heading, color: colors.primary },
  bell: { width: 48, height: 48, borderRadius: 24, borderWidth: 1.5, borderColor: colors.border, backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center' },
  bellCount: { position: 'absolute', top: -6, right: -6 },
  headline: { fontFamily: fonts.semibold, fontSize: 25, lineHeight: 31, letterSpacing: -0.4, color: colors.text },
  under: { marginTop: 4 },
  room: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 4 },
  roomName: { fontFamily: fonts.semibold },
  starts: { gap: space.sm, marginTop: 14 },
  where: { gap: 12 },
  search: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 54, paddingHorizontal: space.md, borderRadius: 27, borderWidth: 1.5, borderColor: colors.inputBorder, backgroundColor: colors.surface },
  searchText: { flex: 1, fontFamily: fonts.regular, fontSize: 17, lineHeight: 23, color: colors.muted },
  dayHead: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 52, paddingHorizontal: radius.md + 2 },
});
