import { useFocusEffect } from 'expo-router';
import { Tabs } from 'expo-router/js-tabs';
import { useCallback } from 'react';

import { TAB_OPTIONS, tab, tabBar, tabScreenLayout } from '@/components/tab-options';
import { concernsStore } from '@/lib/admin';
import { useOpenReports } from '@/lib/admin-reports';
import { useResource } from '@/lib/portal-data';

/**
 * The admin's tabs: Overview, Map, Concerns (gold badge: new ones this admin hasn't opened), Accounts and Settings
 * (My account and Sign out are inside Settings). A tapped report push (a new concern, "I need help") opens its screen.
 */
export default function AdminTabs() {
  const concerns = useResource(concernsStore);
  const unread = concerns.data?.meta.unread_count ?? 0;
  useOpenReports();

  // Back on the tabs (from a concern or the dashboard): the badge catches up.
  useFocusEffect(
    useCallback(() => {
      concernsStore.load();
    }, []),
  );

  return (
    <Tabs tabBar={tabBar} screenOptions={TAB_OPTIONS} screenLayout={tabScreenLayout}>
      <Tabs.Screen name="index" options={tab('Overview', 'grid')} />
      <Tabs.Screen name="map" options={tab('Map', 'map')} />
      <Tabs.Screen name="concerns" options={{ ...tab('Concerns', 'inbox'), tabBarBadge: unread > 0 ? (unread > 9 ? '9+' : unread) : undefined }} />
      <Tabs.Screen name="accounts" options={tab('Accounts', 'users')} />
      <Tabs.Screen name="settings" options={tab('Settings', 'sliders')} />
    </Tabs>
  );
}
