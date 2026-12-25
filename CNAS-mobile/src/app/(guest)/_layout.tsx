import { router } from 'expo-router';
import { Tabs } from 'expo-router/js-tabs';

import { TAB_OPTIONS, tab, tabBar, tabScreenLayout } from '@/components/tab-options';

/**
 * The guests' tabs: Home (Welcome), Map, Alerts and Sign in. "Sign in" opens the sign-in page over the tabs, so the
 * form has the whole screen.
 */
export default function GuestTabs() {
  return (
    <Tabs tabBar={tabBar} screenOptions={TAB_OPTIONS} screenLayout={tabScreenLayout}>
      <Tabs.Screen name="index" options={tab('Home', 'home')} />
      <Tabs.Screen name="map" options={tab('Map', 'map')} />
      <Tabs.Screen name="campus-alerts" options={tab('Alerts', 'bell')} />
      <Tabs.Screen
        name="account"
        options={tab('Sign in', 'user')}
        listeners={{
          tabPress: (event) => {
            event.preventDefault();
            router.push('/sign-in');
          },
        }}
      />
    </Tabs>
  );
}
