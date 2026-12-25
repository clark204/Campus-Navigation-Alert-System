// The bottom card of the navigate screen opens and closes like Google Maps (the website's navigation/sheet.js): open
// as now, or closed with only the handle and a one-line summary showing, so the map gets the room. A tap or a drag on
// the handle toggles it, a tap on the map closes it (navigate-screen.tsx). The drag rule and the words come from the
// website's sheet.js, so both settle the same way.
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View, type LayoutChangeEvent } from 'react-native';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';
import Animated, { Easing, useAnimatedStyle, useReducedMotion, useSharedValue, withTiming, type SharedValue } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

import { settleOpen as settleOpenJs, sheetSummary as sheetSummaryJs, toggleLabel as toggleLabelJs } from '@nav/sheet.js';
import { colors, fonts, radius, space } from '@/theme';

const settleOpen = settleOpenJs as (drag: { wasOpen: boolean; dy: number; velocity?: number; closedOffset: number }) => boolean;
export const toggleLabel = toggleLabelJs as (open: boolean) => string;
/** The closed sheet's line, worded like the website's: "Where to?", "Entrance Gate → Library", "To Library". */
export const sheetSummary = sheetSummaryJs as (parts: { panel: 'plan' | 'nav' | 'emergency' | 'arrived'; start?: string; destination?: string; distance?: string; instruction?: string; arrived?: string }) => string;

/** What a closed sheet leaves showing above the bottom inset: the handle and one line. */
export const PEEK = 64;
const DURATION = 250;
// The handle above the content while open.
const OPEN_HANDLE = 26;

/** The white card at the bottom of a map (the arrived card and the Map tab's use it too). */
export const sheetSurface = {
  backgroundColor: colors.surface,
  borderTopLeftRadius: radius.sheet,
  borderTopRightRadius: radius.sheet,
  shadowColor: colors.primaryHover,
  shadowOpacity: 0.16,
  shadowRadius: 18,
  shadowOffset: { width: 0, height: -3 },
  elevation: 12,
} as const;

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The one line a closed sheet shows ("Entrance Gate → Library", "4 min, 230 m"). */
  summary: string;
  bottomInset: number;
  /** How far down the sheet is moved now (0 = open); the map buttons ride on it. */
  offset: SharedValue<number>;
  /** The open sheet's full height (the map keeps clear of what is showing: see visibleSheetHeight). */
  onMeasure: (height: number) => void;
  children: ReactNode;
};

/** How much of the sheet covers the map: all of it open, the handle and summary closed. */
export const visibleSheetHeight = (open: boolean, height: number, bottomInset: number) => (open ? height : Math.min(height, PEEK + bottomInset));

export function CollapsibleSheet({ open, onOpenChange, summary, bottomInset, offset, onMeasure, children }: Props) {
  const reduceMotion = useReducedMotion();
  const [height, setHeight] = useState(0);
  const closedOffset = Math.max(0, height - PEEK - bottomInset);
  const closed = useSharedValue(closedOffset);
  const isOpen = useSharedValue(open);
  const start = useSharedValue(0);

  // Slide to the state asked for (a tap, the map, a scan), and stay put at a new height (the card's content changed).
  useEffect(() => {
    closed.set(closedOffset);
    isOpen.set(open);
    const target = open ? 0 : closedOffset;
    offset.set(reduceMotion ? target : withTiming(target, { duration: DURATION, easing: Easing.out(Easing.cubic) }));
  }, [open, closedOffset, reduceMotion, offset, closed, isOpen]);

  // The gesture keeps the callback it was made with, so it reaches the current state through a ref.
  const settleRef = useRef<(dy: number, velocityPerSecond: number) => void>(() => {});
  useEffect(() => {
    settleRef.current = (dy, velocityPerSecond) => {
      const next = settleOpen({ wasOpen: open, dy, velocity: velocityPerSecond / 1000, closedOffset });
      if (next === open) offset.set(withTiming(open ? 0 : closedOffset, { duration: reduceMotion ? 0 : DURATION }));
      else onOpenChange(next);
    };
  });
  const settle = (dy: number, velocityPerSecond: number) => settleRef.current(dy, velocityPerSecond);

  // Drag the handle: the sheet follows the finger, then settles open or closed (sheet.js settleOpen).
  const pan = usePanGesture({
    activeOffsetY: [-8, 8],
    onActivate: () => {
      start.set(offset.get());
    },
    onUpdate: (event) => {
      const max = closed.get();
      offset.set(Math.min(max, Math.max(0, start.get() + event.translationY)));
    },
    onDeactivate: (event) => {
      // How far from where the drag's state rests, as sheet.js counts it.
      const rest = isOpen.get() ? 0 : closed.get();
      scheduleOnRN(settle, start.get() + event.translationY - rest, event.velocityY);
    },
  });

  const slide = useAnimatedStyle(() => ({ transform: [{ translateY: offset.get() }] }));
  const measure = (event: LayoutChangeEvent) => {
    const next = event.nativeEvent.layout.height;
    setHeight(next);
    onMeasure(next);
  };

  return (
    <Animated.View style={[sheetSurface, slide]} onLayout={measure}>
      {/* Closed, the card's content fades away under the summary; it stays laid out so the height holds. */}
      <View style={[styles.content, { paddingBottom: 18 + bottomInset }, !open && styles.hidden]} importantForAccessibility={open ? 'auto' : 'no-hide-descendants'} accessibilityElementsHidden={!open}>
        {children}
      </View>
      <GestureDetector gesture={pan}>
        <Pressable
          onPress={() => onOpenChange(!open)}
          accessibilityRole="button"
          accessibilityLabel={toggleLabel(open)}
          accessibilityHint={open ? undefined : summary}
          accessibilityState={{ expanded: open }}
          aria-expanded={open}
          hitSlop={{ top: 8, bottom: open ? 4 : 0 }}
          style={[styles.handle, open ? styles.handleOpen : [styles.handleClosed, { height: PEEK }]]}>
          <View style={styles.grip} />
          {!open && (
            <Text style={styles.summary} numberOfLines={1}>
              {summary}
            </Text>
          )}
        </Pressable>
      </GestureDetector>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: space.lg, paddingTop: OPEN_HANDLE, gap: 14 },
  hidden: { opacity: 0 },
  handle: { position: 'absolute', left: 0, right: 0, top: 0, alignItems: 'center' },
  handleOpen: { height: OPEN_HANDLE, paddingTop: 10 },
  handleClosed: { paddingTop: 10, paddingHorizontal: space.lg, gap: 9 },
  grip: { width: 40, height: 5, borderRadius: 3, backgroundColor: colors.inputBorder },
  summary: { fontFamily: fonts.semibold, fontSize: 17, color: colors.primary, textAlign: 'center' },
});
