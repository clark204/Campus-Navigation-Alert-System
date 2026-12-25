import { router } from 'expo-router';
import { useCallback } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { ThingsToCheck, WeekRoad, WherePeopleGo } from '@/components/admin/analytics';
import { ActiveAlertPanel, useLiveAlerts, useSafety } from '@/components/alert-admin/active-alert-panel';
import { HelpRequestsSection } from '@/components/alert-admin/help-requests';
import { Face } from '@/components/pieces';
import { LoadState } from '@/components/portal-parts';
import { PushCard } from '@/components/push-card';
import { Screen } from '@/components/ui';
import { alertsStore, concernsStore, dashboardStore } from '@/lib/admin';
import { showsSafeButton } from '@/lib/alert-rules';
import { useLiveRefresh } from '@/lib/live-refresh';
import { useResource } from '@/lib/portal-data';
import { initials } from '@/lib/roles';
import { campusNow } from '@/lib/schedule';
import { useSession } from '@/lib/session';
import { colors, type } from '@/theme';

/**
 * The administrator's overview, one thing after another (GET /api/admin/dashboard, the website overview's numbers): the
 * active alert with who needs help, or Send an alert; the things to check; the week on the road; where people go. The
 * last copy shows offline. Pull down to refresh.
 */
export default function AdminOverview() {
  const { user } = useSession();
  const overview = useResource(alertsStore);
  const concerns = useResource(concernsStore);
  const dashboard = useResource(dashboardStore);
  useLiveAlerts();
  // The numbers and the concerns badge: on focus, every 15 s while open and in the foreground, and when the app comes
  // back (the active alert has its own, faster live view: useLiveAlerts and useSafety).
  const live = useLiveRefresh(useCallback(() => Promise.all([dashboardStore.load(true), concernsStore.load(true)]), []));
  const active = overview.data?.active ?? null;
  const { view, refresh: refreshSafety } = useSafety(showsSafeButton(active) ? String(active!.id) : null);
  if (!user) return null;

  const stats = dashboard.data;
  const hour = Number(campusNow().time.slice(0, 2));
  const refresh = () => Promise.all([alertsStore.load(true), live.refresh()]);
  const name = user.first_name?.trim();

  return (
    <Screen onRefresh={refresh} refreshing={live.refreshing}>
      <Pressable onPress={() => router.push('/admin/account')} accessibilityRole="button" accessibilityLabel="Your account" style={({ pressed }) => [styles.hello, pressed && styles.pressed]}>
        <Face letters={initials(user)} role="admin" />
        <View style={styles.flex}>
          <Text style={type.small}>{new Date().toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', timeZone: 'Asia/Manila' })}</Text>
          <Text style={styles.greeting} accessibilityRole="header">
            Good {hour < 12 ? 'morning' : hour < 18 ? 'afternoon' : 'evening'}
            {name ? `, ${name}` : ''}
          </Text>
        </View>
      </Pressable>

      <LoadState resource={overview} what="alerts" onRetry={refresh} />
      {(overview.data || !overview.error) && <ActiveAlertPanel overview={overview.data} area="/admin" />}
      {active && view && <HelpRequestsSection alert={active} requests={view.help_requests ?? []} onChanged={refreshSafety} />}

      <PushCard compact />

      {/* Offline, the line above already says it. */}
      {!overview.error && <LoadState resource={dashboard} what="numbers" onRetry={() => dashboardStore.load(true)} />}
      {stats && (
        <>
          <ThingsToCheck stats={stats} concerns={concerns.data} />
          <WeekRoad stats={stats} />
          <WherePeopleGo places={stats.places.started} />
        </>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  pressed: { opacity: 0.7 },
  hello: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  greeting: { ...type.heading, color: colors.primary },
});
