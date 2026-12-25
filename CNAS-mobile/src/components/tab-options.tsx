import type { BottomTabBarProps, BottomTabNavigationOptions } from 'expo-router/js-tabs';
import { createContext, useContext, type ReactElement } from 'react';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { colors } from '@/theme';
import { Icon, type IconName } from './icon';
import { TabBar } from './tab-bar';

export { TAB_BAR_HEIGHT } from './tab-bar';

/** Shared by the three tab layouts (guests, the portal, the admin). The bar itself is tab-bar.tsx. */
export const TAB_OPTIONS: BottomTabNavigationOptions = { headerShown: false, sceneStyle: { backgroundColor: colors.bg } };

export const tabBar = (props: BottomTabBarProps) => <TabBar {...props} />;

/** One tab: its title and icon. */
export function tab(title: string, icon: IconName): BottomTabNavigationOptions {
  return {
    title,
    tabBarIcon: ({ color, size }) => <Icon name={icon} size={size} color={typeof color === 'string' ? color : colors.primary} strokeWidth={2} />,
  };
}

/** True inside a tab screen: the tab bar already sits above the phone's navigation bar there. */
const InTabsContext = createContext(false);

/** The tab navigators' `screenLayout`: marks every tab screen as being above the tab bar. */
export function tabScreenLayout({ children }: { children: ReactElement }) {
  return <InTabsContext.Provider value>{children}</InTabsContext.Provider>;
}

export const useInTabs = () => useContext(InTabsContext);

/**
 * The space a screen leaves at its bottom so nothing sits behind the phone's navigation bar (3-button bar or gesture
 * handle; Android draws edge to edge). 0 in a tab screen, where the tab bar already covers it.
 */
export function useBottomInset(): number {
  const inTabs = useContext(InTabsContext);
  const insets = useSafeAreaInsets();
  return inTabs ? 0 : insets.bottom;
}
