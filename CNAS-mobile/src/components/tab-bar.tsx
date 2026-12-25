import type { BottomTabBarProps } from 'expo-router/js-tabs';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Line } from 'react-native-svg';

import { colors, fonts } from '@/theme';

/** The bar's height above the bottom safe area (the toasts float just above it). */
export const TAB_BAR_HEIGHT = 74;

const STOP = 36;

/**
 * The bottom tabs of guests, the portal and the admin: a walkway with a stop for each tab, and the gold pin on the one
 * that is open. Icons come from `tabBarIcon`, counts from `tabBarBadge` (tab-options.tsx).
 */
export function TabBar({ state, descriptors, emitter, navigateToTab }: BottomTabBarProps) {
  const insets = useSafeAreaInsets();
  return (
    <View style={[styles.bar, { height: TAB_BAR_HEIGHT + insets.bottom, paddingBottom: insets.bottom }]} accessibilityRole="tablist">
      {state.routes.map((route, index) => {
        const open = state.index === index;
        const { options } = descriptors[route.key];
        const title = options.title ?? route.name;
        const badge = options.tabBarBadge;
        const press = () => {
          const event = emitter.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
          if (!open && !event.defaultPrevented) navigateToTab(route.key);
        };
        return (
            <Pressable
              key={route.key}
              onPress={press}
              onLongPress={() => emitter.emit({ type: 'tabLongPress', target: route.key })}
              accessibilityRole="tab"
              accessibilityState={{ selected: open }}
              accessibilityLabel={badge ? `${title}, ${badge} new` : title}
              style={({ pressed }) => [styles.tab, pressed && styles.pressed]}>
              {index > 0 && (
                <View style={styles.way} pointerEvents="none">
                  <Svg width="100%" height={4}>
                    <Line x1="2" y1="2" x2="100%" y2="2" stroke={colors.dots} strokeWidth={3} strokeDasharray="0.1 6" strokeLinecap="round" />
                  </Svg>
                </View>
              )}
              <View style={open && styles.stopOpen}>
                {open && <View style={styles.point} />}
                <View style={[styles.stop, open && styles.stopAmber]}>
                  {options.tabBarIcon?.({ focused: open, color: open ? colors.onAmber : colors.primary, size: 21 })}
                </View>
              </View>
              <Text style={[styles.label, open && styles.labelOpen]} numberOfLines={1} maxFontSizeMultiplier={1.15}>
                {title}
              </Text>
              {badge ? (
                <View style={styles.count}>
                  <Text style={styles.countText} maxFontSizeMultiplier={1.1}>
                    {badge}
                  </Text>
                </View>
              ) : null}
            </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: { flexDirection: 'row', backgroundColor: colors.surface, borderTopWidth: 1, borderTopColor: colors.border },
  tab: { flex: 1, alignItems: 'center', paddingTop: 9, gap: 5 },
  pressed: { opacity: 0.7 },
  // From the stop before to this one: half a tab each way, less the circle and a little air.
  way: { position: 'absolute', top: 25, left: '-50%', right: '50%', height: 4, marginHorizontal: STOP / 2 + 6 },
  stop: { width: STOP, height: STOP, borderRadius: STOP / 2, backgroundColor: colors.tint, alignItems: 'center', justifyContent: 'center' },
  stopOpen: { transform: [{ translateY: -4 }] },
  stopAmber: { backgroundColor: colors.amber },
  point: { position: 'absolute', left: 9, bottom: -3, width: 18, height: 18, borderBottomRightRadius: 4, backgroundColor: colors.amber, transform: [{ rotate: '45deg' }] },
  label: { fontFamily: fonts.semibold, fontSize: 13, lineHeight: 17, color: colors.muted },
  labelOpen: { color: colors.primary },
  count: { position: 'absolute', top: 3, left: '50%', marginLeft: 8, minWidth: 23, height: 23, borderRadius: 12, borderWidth: 2, borderColor: colors.white, paddingHorizontal: 4, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center' },
  countText: { fontFamily: fonts.bold, fontSize: 12, lineHeight: 15, color: colors.white },
});
