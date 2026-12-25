import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';

import { DangerMap, DrillStamp, NeedHelpButton, openSafetyRoute, SafeButton, useHasSafetyRoute, WhiteLink } from '@/components/alert-parts';
import { alertIcon, Icon } from '@/components/icon';
import { Group, Kind, Paper, Row, type KindLevel } from '@/components/pieces';
import { Button, Notice, Screen, Title } from '@/components/ui';
import { alertKind, alertPlace, alertTime, showsSafeButton } from '@/lib/alert-rules';
import { useAlerts } from '@/lib/alerts';
import { api, errorMessage } from '@/lib/api';
import { isAdmin } from '@/lib/roles';
import { useSession } from '@/lib/session';
import type { Alert } from '@/lib/types';
import { colors, fonts, radius, space, type } from '@/theme';
import { PushCard } from './push-card';
import { useInTabs } from './tab-options';

/** The colour of an alert's circle: its level, or a drill's black and yellow. */
export const levelOf = (alert: Pick<Alert, 'is_drill' | 'severity'>): KindLevel => (alert.is_drill ? 'drill' : alert.severity);

const day = (iso: string) => new Date(iso).toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', timeZone: 'Asia/Manila' });

/** How long it lasted: "18 min", "4 h", "2 days". */
export function lasted(from: string, to: string) {
  const minutes = Math.max(1, Math.round((Date.parse(to) - Date.parse(from)) / 60000));
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.round(minutes / 60);
  return hours < 48 ? `${hours} h` : `${Math.round(hours / 24)} days`;
}

/** The alerts under the day they were sent, newest first. */
export function byDay<T extends { sent_at: string }>(alerts: T[]): { day: string; alerts: T[] }[] {
  const groups: { day: string; alerts: T[] }[] = [];
  for (const alert of alerts) {
    const name = day(alert.sent_at);
    if (groups.at(-1)?.day === name) groups.at(-1)!.alerts.push(alert);
    else groups.push({ day: name, alerts: [alert] });
  }
  return groups;
}

/**
 * Where this person's Alerts screen is. It lives inside each area (the guests' tabs, the portal, the admin), never at
 * the root: a root screen open to signed-in people wins the redirect after signing in (app/_layout.tsx).
 */
export function useAlertsHref() {
  const { user } = useSession();
  if (!user) return '/campus-alerts' as const;
  return isAdmin(user) ? ('/admin/campus-alerts' as const) : ('/portal/campus-alerts' as const);
}

/**
 * Alerts, for everyone (guests too): what is happening now in full, then every alert of the last 30 days by day
 * (GET /api/alerts/recent). Toasts close and notifications get swiped away; nothing is lost here. During an active
 * emergency the answers are here too, and the takeover can be opened again.
 */
export function AlertsScreen() {
  const { banner: current, reached, check } = useAlerts();
  const inTabs = useInTabs();
  const [recent, setRecent] = useState<Alert[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(
    () =>
      api<{ data: Alert[] }>('/alerts/recent').then(
        ({ data }) => {
          setRecent(data);
          setError(null);
        },
        (failure) => setError(`The list didn’t load. ${errorMessage(failure)}`),
      ),
    [],
  );
  // Again when the current alert changes: one that just ended belongs in the list.
  const version = current?.version;
  useEffect(() => {
    load();
  }, [load, version]);

  const refresh = async () => {
    setRefreshing(true);
    await Promise.all([check(), load()]);
    setRefreshing(false);
  };

  const earlier = (recent ?? []).filter((alert) => alert.id !== current?.id);

  return (
    <Screen title={inTabs ? undefined : 'Campus alerts'} onRefresh={refresh} refreshing={refreshing}>
      {inTabs && <Title>Campus alerts</Title>}

      {!current && !reached ? (
        reached === null ? (
          <ActivityIndicator color={colors.primary} />
        ) : (
          // Never "nothing active" when nobody could be asked.
          <Notice tone="error">Can’t check for alerts: TCC NAV can’t be reached. Check your internet. If something is wrong around you, follow the staff.</Notice>
        )
      ) : !current ? (
        <Calm title="Nothing active right now" text="You get a sound and a notice when there is." />
      ) : current.status === 'resolved' ? (
        <Calm title={`${alertKind(current)}: ${current.title}`} text={current.resolved_message ?? 'The alert is over.'} />
      ) : showsSafeButton(current) ? (
        <Emergency alert={current} />
      ) : (
        <Now alert={current} />
      )}

      {inTabs && <PushCard compact />}
      {error && reached ? <Notice tone="error">{error}</Notice> : null}
      {byDay(earlier).map((group) => (
        <Group key={group.day} title={group.day}>
          <Paper>
            {group.alerts.map((alert, index) => (
              <Earlier key={alert.id} alert={alert} first={index === 0} />
            ))}
          </Paper>
        </Group>
      ))}
      {recent !== null && earlier.length === 0 && <Text style={type.small}>No other alerts in the last 30 days.</Text>}
    </Screen>
  );
}

/** Green: all is well. */
export function Calm({ title, text }: { title: string; text: string }) {
  return (
    <View style={styles.calm}>
      <View style={styles.calmIcon}>
        <Icon name="check" size={25} color={colors.white} strokeWidth={2.4} />
      </View>
      <View style={styles.flex}>
        <Text style={type.row}>{title}</Text>
        <Text style={[type.small, { color: colors.onSafeTint }]}>{text}</Text>
      </View>
    </View>
  );
}

/** The emergency going on, with its answers. */
function Emergency({ alert }: { alert: Alert }) {
  const { reopenTakeover } = useAlerts();
  const { user } = useSession();
  const hasRoute = useHasSafetyRoute(alert);
  return (
    <View style={styles.live}>
      {alert.is_drill && <DrillStamp />}
      <View style={styles.head}>
        <View style={styles.liveIcon}>
          <Icon name={alertIcon(alert)} size={26} color={colors.alarm} strokeWidth={2.2} />
        </View>
        <View style={styles.flex}>
          <Text style={[type.heading, styles.white]} accessibilityRole="header">
            {alert.title}
          </Text>
          <Text style={[type.small, styles.white]}>{alertPlace(alert)}</Text>
        </View>
      </View>
      {alert.what_to_do ? <Text style={styles.liveWhat}>{alert.what_to_do}</Text> : null}
      <Text style={[type.body, styles.white]}>{alert.message}</Text>
      {alert.instructions ? <Text style={[type.body, styles.white]}>{alert.instructions}</Text> : null}
      {hasRoute && <Button title="Show route to safety" icon="go" variant="white" onPress={openSafetyRoute} />}
      {user && (
        <>
          <SafeButton alert={alert} />
          <NeedHelpButton alert={alert} onSent={reopenTakeover} />
        </>
      )}
      <WhiteLink title="Open the full-screen alert" onPress={reopenTakeover} />
    </View>
  );
}

/** A warning or an advisory going on. */
function Now({ alert }: { alert: Alert }) {
  const hasRoute = useHasSafetyRoute(alert);
  return (
    <Paper>
      <View style={styles.now}>
        <View style={styles.head}>
          <Kind icon={alertIcon(alert)} level={levelOf(alert)} />
          <View style={styles.flex}>
            <Text style={type.heading} accessibilityRole="header">
              {alert.title}
            </Text>
            <Text style={type.small}>
              {alertKind(alert)}. {alertPlace(alert)}
            </Text>
          </View>
        </View>
        {alert.what_to_do ? <Text style={styles.what}>{alert.what_to_do}</Text> : null}
        <Text style={type.body}>{alert.message}</Text>
        {alert.instructions ? <Text style={type.body}>{alert.instructions}</Text> : null}
        {hasRoute && <Button title="Show route to safety" icon="go" variant="green" onPress={openSafetyRoute} />}
      </View>
      {alert.has_location && <DangerMap alert={alert} height={180} />}
    </Paper>
  );
}

/** One alert that is over: a press shows the whole message. */
function Earlier({ alert, first }: { alert: Alert; first: boolean }) {
  const [open, setOpen] = useState(false);
  const ended = alert.resolved_at ? `Ended after ${lasted(alert.sent_at, alert.resolved_at)}${alert.resolution === 'false_alarm' ? ', false alarm' : alert.severity === 'advisory' ? '' : ', all clear'}` : 'Still active';
  return (
    <View>
      <Row
        first={first}
        icon={<Kind icon={alertIcon(alert)} level={levelOf(alert)} />}
        title={alert.title}
        detail={`${alertTime(alert.sent_at)}. ${ended}`}
        hint={open ? 'Closes the message' : 'Shows the message'}
        end={<Icon name={open ? 'up' : 'down'} size={20} color={colors.faint} strokeWidth={2.2} />}
        onPress={() => setOpen(!open)}
      />
      {open && (
        <View style={styles.message}>
          {alert.what_to_do ? <Text style={styles.what}>{alert.what_to_do}</Text> : null}
          <Text style={type.body}>{alert.message}</Text>
          {alert.instructions ? <Text style={type.body}>{alert.instructions}</Text> : null}
          {alert.resolved_message ? <Text style={[type.body, { color: colors.safe }]}>{alert.resolved_message}</Text> : null}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  white: { color: colors.white },
  calm: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: space.md, borderRadius: radius.lg, backgroundColor: colors.safeTint },
  calmIcon: { width: 46, height: 46, borderRadius: 23, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.safe },
  head: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  live: { gap: 14, padding: 18, borderRadius: radius.lg, backgroundColor: colors.alarm },
  liveIcon: { width: 46, height: 46, borderRadius: 23, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.white },
  liveWhat: { fontFamily: fonts.bold, fontSize: 19, lineHeight: 26, color: colors.white },
  now: { gap: 12, padding: 18 },
  what: { fontFamily: fonts.semibold, fontSize: 17, lineHeight: 24, color: colors.text },
  message: { gap: 8, paddingHorizontal: space.md, paddingBottom: space.md },
});
