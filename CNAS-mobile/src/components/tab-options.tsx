import type { BottomTabNavigationOptions } from 'expo-router/js-tabs';
import { createContext, useContext, type ReactElement } from 'react';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { colors, fonts } from '@/theme';
import { Icon, type IconName } from './icon';

/**
 * The bottom tab bar shared by the admin and portal layouts: white, maroon for the open tab, large labels. Sized by
 * hand because Instrument Sans is taller than the system font, which the default bar height clips.
 */
/** The bar's height above the bottom safe area (the toasts float just above it). */
export const TAB_BAR_HEIGHT = 64;

export function useTabBarOptions(): BottomTabNavigationOptions {
  const insets = useSafeAreaInsets();
  return {
    headerShown: false,
    tabBarActiveTintColor: colors.primary,
    tabBarInactiveTintColor: colors.muted,
    tabBarStyle: { backgroundColor: colors.surface, borderTopColor: colors.border, height: TAB_BAR_HEIGHT + insets.bottom, paddingTop: 6, paddingBottom: insets.bottom + 6 },
    tabBarLabelStyle: { fontFamily: fonts.semibold, fontSize: 12, lineHeight: 16 },
    sceneStyle: { backgroundColor: colors.bg },
  };
}

/** One tab: its title and icon (thicker when open). */
export function tab(title: string, icon: IconName): BottomTabNavigationOptions {
  return {
    title,
    tabBarIcon: ({ color, focused }) => (
      <Icon name={icon} size={24} color={typeof color === 'string' ? color : colors.primary} strokeWidth={focused ? 2.4 : 1.9} />
    ),
  };
}

/** True inside a tab screen: the tab bar already sits above the phone's navigation bar there. */
const InTabsContext = createContext(false);

/** The tab navigators' `screenLayout`: marks every tab screen as being above the tab bar. */
export function tabScreenLayout({ children }: { children: ReactElement }) {
  return <InTabsContext.Provider value>{children}</InTabsContext.Provider>;
}

/**
 * The space a screen leaves at its bottom so nothing sits behind the phone's navigation bar (3-button bar or gesture
 * handle; Android draws edge to edge). 0 in a tab screen, where the tab bar already covers it.
 */
export function useBottomInset(): number {
  const inTabs = useContext(InTabsContext);
  const insets = useSafeAreaInsets();
  return inTabs ? 0 : insets.bottom;
}
