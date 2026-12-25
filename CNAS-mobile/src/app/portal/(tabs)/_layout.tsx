import { Tabs } from 'expo-router/js-tabs';

import { TAB_OPTIONS, tab, tabBar, tabScreenLayout } from '@/components/tab-options';
import { useOpenReplies } from '@/lib/reply-push';
import { scheduleName } from '@/lib/schedule';
import { useSession } from '@/lib/session';

/**
 * The portal's tabs: Home, Schedule (not for staff: they don't teach), Map, Ask and Account. Ask
 * ("Ask TCC NAV") only shows while the server says it is on for this user (`assistant` in /api/me, ASSISTANT_ENABLED).
 */
export default function PortalLayout() {
  const { user } = useSession();
  // A tapped "The administrator replied" push opens Help & contact (lib/reply-push.ts).
  useOpenReplies();
  return (
    <Tabs tabBar={tabBar} screenOptions={TAB_OPTIONS} screenLayout={tabScreenLayout}>
      <Tabs.Screen name="index" options={tab('Home', 'home')} />
      <Tabs.Screen name="schedule" options={{ ...tab('Schedule', 'calendar'), href: scheduleName(user) ? undefined : null }} />
      <Tabs.Screen name="map" options={tab('Map', 'map')} />
      <Tabs.Screen name="ask" options={{ ...tab('Ask', 'ask'), href: user?.assistant ? undefined : null }} />
      <Tabs.Screen name="account" options={tab('Account', 'user')} />
    </Tabs>
  );
}
