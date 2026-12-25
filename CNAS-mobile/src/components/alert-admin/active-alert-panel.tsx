import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';

import { alertsStore, type AlertsOverview, type ManagedAlert, type SafetyView } from '@/lib/admin';
import { useReportArrivals } from '@/lib/admin-reports';
import { alertKind, alertPlace, showsSafeButton } from '@/lib/alert-rules';
import { api, errorMessage } from '@/lib/api';
import { colors, fonts, radius, type } from '@/theme';
import { DrillStamp } from '../alert-parts';
import { alertIcon, Icon } from '../icon';
import { Button } from '../ui';
import { NoAlertLine, SendAlertButton } from './send-alert';

/** While the page is open the active alert and its "I'm safe" count refresh this often. */
const POLL_MS = 10 * 1000;
/** Who is safe and who needs help move faster: every 5 s, like the web's help panel. */
const SAFETY_POLL_MS = 5 * 1000;

/** Refresh the alerts overview now and every POLL_MS while the screen is focused. */
export function useLiveAlerts() {
  useFocusEffect(
    useCallback(() => {
      alertsStore.load(true);
      const timer = setInterval(() => alertsStore.load(true), POLL_MS);
      return () => clearInterval(timer);
    }, []),
  );
}

/**
 * Who is safe and who needs help in one alert, for the admin (GET /api/alerts/{id}/safety): every 5 seconds while the
 * screen is open, at once when an "I need help" push arrives, and after `refresh`. Nothing is asked while `id` is null.
 */
export function useSafety(id: string | null, college = '') {
  const [view, setView] = useState<SafetyView | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [arrivals, setArrivals] = useState(0);
  const refresh = useCallback(() => setArrivals((n) => n + 1), []);
  useReportArrivals(refresh);

  useFocusEffect(
    useCallback(() => {
      // Runs again when a report push arrives (arrivals), so the new answer shows at once.
      if (id === null || arrivals < 0) return;
      let stopped = false;
      const load = () =>
        api<SafetyView>(`/alerts/${id}/safety${college ? `?college=${encodeURIComponent(college)}` : ''}`).then(
          (next) => {
            if (stopped) return;
            setView(next);
            setError(null);
          },
          (failure) => !stopped && setError(errorMessage(failure)),
        );
      load();
      const timer = setInterval(load, SAFETY_POLL_MS);
      return () => {
        stopped = true;
        clearInterval(timer);
      };
    }, [id, college, arrivals]),
  );

  return { view: id === null ? null : view, error, refresh };
}

/**
 * The active alert for the people who send them, in the colour of its level: what it is, who is safe (the admin), Edit
 * (the admin) and End alert. With no active alert: Send an alert. `area` is where the pages live: /admin or /portal
 * (trusted faculty and staff).
 */
export function ActiveAlertPanel({ overview, area }: { overview: AlertsOverview | null; area: '/admin' | '/portal' }) {
  if (!overview) return <ActivityIndicator color={colors.primary} />;
  if (!overview.active) {
    return (
      <View style={styles.none}>
        <NoAlertLine />
        <SendAlertButton area={area} />
      </View>
    );
  }
  return <Live alert={overview.active} overview={overview} area={area} />;
}

const LOOKS = {
  emergency: { card: colors.alarm, words: colors.white, deep: colors.alarmDeep, clear: 'clear', solid: 'white' },
  warning: { card: colors.warning, words: colors.white, deep: '#8A2C0A', clear: 'clear', solid: 'white' },
  advisory: { card: colors.advisoryTint, words: colors.text, deep: '#E7D88F', clear: 'quiet', solid: 'primary' },
} as const;

function Live({ alert, overview, area }: { alert: ManagedAlert; overview: AlertsOverview; area: '/admin' | '/portal' }) {
  const look = LOOKS[alert.severity];
  const words = { color: look.words };
  // Only an emergency asks "I'm safe".
  const safety = showsSafeButton(alert) ? overview.safety : null;
  const id = String(alert.id);

  return (
    <View style={[styles.card, { backgroundColor: look.card }]}>
      {alert.is_drill && <DrillStamp />}
      <View style={styles.head}>
        <View style={styles.kind}>
          <Icon name={alertIcon(alert)} size={26} color={alert.severity === 'advisory' ? colors.onAdvisoryTint : look.card} strokeWidth={2.2} />
        </View>
        <View style={styles.flex}>
          <Text style={[type.heading, words]} accessibilityRole="header">
            {alert.title}
          </Text>
          <Text style={[type.small, words]}>{alertPlace(alert)}</Text>
        </View>
      </View>
      <Text style={[type.small, words]}>
        {alertKind(alert)}. Sent by {alert.sent_by ?? 'a deleted account'}.
      </Text>

      {safety && (
        <View accessible accessibilityLabel={`${safety.safe} of ${safety.total} are safe`} accessibilityLiveRegion="polite">
          <Text style={[styles.count, words]}>
            {safety.safe} of {safety.total} are safe
          </Text>
          <View style={[styles.bar, { backgroundColor: look.deep }]}>
            <View style={[styles.fill, { width: `${safety.total > 0 ? (safety.safe / safety.total) * 100 : 0}%` }]} />
          </View>
        </View>
      )}
      {safety && <Button title="See who is safe" variant={look.solid} onPress={() => router.push({ pathname: '/admin/safety', params: { id } })} />}
      <View style={styles.row}>
        {overview.can_edit && <Button title="Edit" variant={look.clear} grow onPress={() => router.push({ pathname: '/admin/edit-alert', params: { id } })} />}
        <Button title="End alert" variant={look.clear} grow onPress={() => router.push({ pathname: `${area}/end-alert`, params: { id } })} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  none: { gap: 12 },
  card: { gap: 14, padding: 18, borderRadius: radius.lg },
  head: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  kind: { width: 46, height: 46, borderRadius: 23, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.white },
  count: { fontFamily: fonts.bold, fontSize: 24, lineHeight: 30, letterSpacing: -0.3, fontVariant: ['tabular-nums'] },
  bar: { height: 10, marginTop: 8, borderRadius: 5, overflow: 'hidden' },
  fill: { height: 10, borderRadius: 5, backgroundColor: colors.white },
  row: { flexDirection: 'row', gap: 12 },
});
