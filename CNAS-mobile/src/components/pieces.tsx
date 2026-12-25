import { useEffect, type ReactNode } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import Animated, { interpolateColor, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import Svg, { Circle, Line, Path } from 'react-native-svg';

import type { User } from '@/lib/types';
import { colors, floating, fonts, radius, space, type } from '@/theme';
import { Icon, type IconName } from './icon';
import { TccLogo } from './tcc-logo';

// The pieces every screen is made of (docs/superpowers/designs/mobile-app): one white card with rows in it, chips,
// switches, faces, tags, the step path and the school ID card. Buttons, fields and the page itself are in ui.tsx.

/** A white card. Rows go straight in it; anything else asks for `pad`. */
export function Paper({ children, pad, style }: { children: ReactNode; pad?: boolean; style?: StyleProp<ViewStyle> }) {
  return <View style={[styles.paper, pad && styles.pad, style]}>{children}</View>;
}

/** The small name over a card of rows. */
export function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <View style={styles.group}>
      <Text style={styles.groupTitle} accessibilityRole="header">
        {title}
      </Text>
      {children}
    </View>
  );
}

type RowProps = {
  title: string;
  detail?: string | null;
  /** An icon by name, or any small picture (a face, a kind). */
  icon?: IconName | ReactNode;
  onPress?: () => void;
  /** Instead of the arrow. */
  end?: ReactNode;
  first?: boolean;
  lit?: boolean;
  /** 0 = as long as it is. */
  lines?: number;
  label?: string;
  hint?: string;
  role?: 'button' | 'link' | 'radio';
  selected?: boolean;
};

/** One row in a card: icon, words, and an arrow when it opens something. */
export function Row({ title, detail, icon, onPress, end, first, lit, lines = 2, label, hint, role = 'button', selected }: RowProps) {
  const inside = (
    <>
      {typeof icon === 'string' ? <Icon name={icon as IconName} size={24} color={colors.primary} strokeWidth={1.9} /> : icon}
      <View style={styles.rowText}>
        <Text style={type.row} numberOfLines={lines || undefined}>
          {title}
        </Text>
        {detail ? <Text style={type.small}>{detail}</Text> : null}
      </View>
      {end !== undefined ? end : onPress ? <Icon name="chevron" size={20} color={colors.faint} strokeWidth={2.2} /> : null}
    </>
  );
  const look = [styles.row, !first && styles.line, lit && styles.lit];
  if (!onPress) return <View style={look}>{inside}</View>;
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole={role}
      accessibilityLabel={label}
      accessibilityHint={hint}
      accessibilityState={selected === undefined ? undefined : { selected }}
      style={({ pressed }) => [look, pressed && styles.pressed]}>
      {inside}
    </Pressable>
  );
}

/** A switch: maroon when on. */
export function Toggle({ value, onChange, label, disabled }: { value: boolean; onChange: (value: boolean) => void; label: string; disabled?: boolean }) {
  const on = useSharedValue(value ? 1 : 0);
  useEffect(() => {
    on.set(withTiming(value ? 1 : 0, { duration: 180 }));
  }, [value, on]);
  const track = useAnimatedStyle(() => ({ backgroundColor: interpolateColor(on.get(), [0, 1], [colors.faint, colors.primary]) }));
  const knob = useAnimatedStyle(() => ({ transform: [{ translateX: on.get() * 20 }] }));
  return (
    <Pressable
      onPress={() => onChange(!value)}
      disabled={disabled}
      hitSlop={8}
      accessibilityRole="switch"
      accessibilityLabel={label}
      accessibilityState={{ checked: value, disabled: !!disabled }}
      style={disabled && styles.faded}>
      <Animated.View style={[styles.track, track]}>
        <Animated.View style={[styles.knob, knob]} />
      </Animated.View>
    </Pressable>
  );
}

export function SwitchRow({ title, detail, value, onChange, disabled, first, icon }: { title: string; detail?: string; value: boolean; onChange: (value: boolean) => void; disabled?: boolean; first?: boolean; icon?: IconName }) {
  return <Row title={title} detail={detail} icon={icon} first={first} lines={0} end={<Toggle value={value} onChange={onChange} label={title} disabled={disabled} />} />;
}

/** A round choice. Pressed: maroon. */
export function Chip({ title, icon, on, onPress, label, role, raised, count }: { title: string; icon?: IconName; on?: boolean; onPress: () => void; label?: string; role?: 'button' | 'radio'; raised?: boolean; count?: number }) {
  const color = on ? colors.white : colors.primary;
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole={role ?? 'button'}
      accessibilityLabel={label}
      accessibilityState={on === undefined ? undefined : { selected: on }}
      style={({ pressed }) => [styles.chip, raised && styles.chipRaised, on && styles.chipOn, pressed && !on && styles.pressed]}>
      {icon && <Icon name={icon} size={19} color={color} strokeWidth={2} />}
      <Text style={[styles.chipText, { color }]}>{title}</Text>
      {count ? <Count value={count} /> : null}
    </Pressable>
  );
}

export function Chips({ children }: { children: ReactNode }) {
  return <View style={styles.chips}>{children}</View>;
}

/** Chips on one line that slides sideways, out to the edges of the screen (`edge`: the page's side space). */
export function ChipSlide({ children, edge = space.lg }: { children: ReactNode; edge?: number }) {
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      keyboardShouldPersistTaps="handled"
      style={{ marginHorizontal: -edge, flexGrow: 0 }}
      contentContainerStyle={[styles.slide, { paddingHorizontal: edge }]}>
      {children}
    </ScrollView>
  );
}

/** Two or three views of the same list, one of them open. */
export function Sides<T extends string>({ items, value, onChange }: { items: { value: T; title: string }[]; value: T; onChange: (value: T) => void }) {
  return (
    <View style={styles.sides} accessibilityRole="tablist">
      {items.map((item) => (
        <Pressable
          key={item.value}
          onPress={() => onChange(item.value)}
          accessibilityRole="tab"
          accessibilityState={{ selected: item.value === value }}
          style={[styles.side, item.value === value && styles.sideOn]}>
          <Text style={[styles.sideText, item.value === value && styles.sideTextOn]} numberOfLines={1}>
            {item.title}
          </Text>
        </Pressable>
      ))}
    </View>
  );
}

/** The gold count (red is for emergencies only, like the web's bell). */
export function Count({ value }: { value: number }) {
  return (
    <View style={styles.count}>
      <Text style={styles.countText}>{value > 99 ? '99+' : value}</Text>
    </View>
  );
}

export type TagTone = 'gold' | 'red' | 'green' | 'plain';
const TAGS: Record<TagTone, [string, string]> = {
  gold: [colors.amber, colors.onAmber],
  red: [colors.alarm, colors.white],
  green: [colors.safeTint, colors.safe],
  plain: [colors.road, '#494F55'],
};

export function Tag({ title, tone = 'gold' }: { title: string; tone?: TagTone }) {
  return (
    <View style={[styles.tag, { backgroundColor: TAGS[tone][0] }]}>
      <Text style={[styles.tagText, { color: TAGS[tone][1] }]} numberOfLines={1}>
        {title}
      </Text>
    </View>
  );
}

export type FaceRole = User['role'] | 'guest';
const FACES: Record<FaceRole, [string, string]> = {
  student: ['#F1E4E6', colors.primary],
  faculty: ['#F4E8CF', '#4D3A08'],
  staff: ['#EADFD9', '#5B4038'],
  admin: [colors.primary, colors.white],
  guest: ['#E8EAEC', '#40474D'],
};

/** A person's letters in a circle, in the colour of their role. A green dot: here now. */
export function Face({ letters, role = 'student', here, size = 44 }: { letters: string; role?: FaceRole; here?: boolean; size?: number }) {
  return (
    <View
      style={[styles.face, { width: size, height: size, borderRadius: size / 2, backgroundColor: FACES[role][0] }]}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants">
      <Text style={[styles.faceText, { color: FACES[role][1], fontSize: size * 0.34 }]} allowFontScaling={false}>
        {letters}
      </Text>
      {here && <View style={styles.here} />}
    </View>
  );
}

export type KindLevel = 'emergency' | 'warning' | 'advisory' | 'clear' | 'drill' | 'plain';
const KINDS: Record<KindLevel, [string, string]> = {
  emergency: [colors.alarmTint, colors.alarm],
  warning: [colors.warningTint, colors.warning],
  advisory: [colors.advisoryTint, colors.onAdvisoryTint],
  clear: [colors.safeTint, colors.safe],
  drill: [colors.drill, colors.hazard],
  plain: [colors.tint, colors.primary],
};

/** What kind of alert it is, in a circle in the colour of its level. */
export function Kind({ icon, level, size = 46 }: { icon: IconName; level: KindLevel; size?: number }) {
  return (
    <View style={[styles.face, { width: size, height: size, borderRadius: size / 2, backgroundColor: KINDS[level][0] }]}>
      <Icon name={icon} size={size * 0.52} color={KINDS[level][1]} strokeWidth={2} />
    </View>
  );
}

/** "Go": the gold button for directions. */
export function GoButton({ title = 'Go', onPress, label }: { title?: string; onPress: () => void; label?: string }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={label ?? title} style={({ pressed }) => [styles.go, pressed && styles.goPressed]}>
      <Icon name="go" size={18} color={colors.onAmber} strokeWidth={2.2} />
      <Text style={styles.goText}>{title}</Text>
    </Pressable>
  );
}

/** A round white button that floats over a map or a photo. */
export function RoundButton({ icon, label, onPress, color = colors.primary, on, children }: { icon?: IconName; label: string; onPress: () => void; color?: string; on?: boolean; children?: ReactNode }) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={on === undefined ? undefined : { selected: on }}
      style={({ pressed }) => [styles.round, on && { backgroundColor: color }, pressed && styles.faded]}>
      {icon ? <Icon name={icon} size={25} color={on ? colors.white : color} strokeWidth={2} /> : children}
    </Pressable>
  );
}

/** A dotted walkway, between two steps or down a list. */
export function Dots({ vertical }: { vertical?: boolean }) {
  return vertical ? (
    <Svg width={4} height="100%">
      <Line x1="2" y1="2" x2="2" y2="100%" stroke={colors.dots} strokeWidth={3} strokeDasharray="0.1 6.5" strokeLinecap="round" />
    </Svg>
  ) : (
    // Out of the row's own sizing: an Svg asks for its own width, and pushed the next steps off the screen.
    <View style={styles.dotLine}>
      <Svg width="100%" height={4} style={StyleSheet.absoluteFill}>
        <Line x1="2" y1="2" x2="100%" y2="2" stroke={colors.dots} strokeWidth={3} strokeDasharray="0.1 6.5" strokeLinecap="round" />
      </Svg>
    </View>
  );
}

/** The steps of a task as a walkway: done (maroon check), now (gold), still to come (grey). */
export function StepPath({ steps, now }: { steps: string[]; now: number }) {
  return (
    <View style={styles.way} accessible accessibilityLabel={`Step ${now + 1} of ${steps.length}: ${steps[now]}`}>
      {steps.map((step, index) => (
        <View key={step} style={[styles.wayPart, index > 0 && styles.wayGrow]}>
          {index > 0 && (
            <View style={styles.wayDots}>
              <Dots />
            </View>
          )}
          <View style={[styles.wayStop, index === now && styles.wayNow, index < now && styles.wayDone]}>
            {index < now ? <Icon name="check" size={17} color={colors.white} strokeWidth={2.8} /> : <Text style={[styles.wayNumber, index === now && { color: colors.onAmber }]}>{index + 1}</Text>}
          </View>
          <Text style={[styles.wayText, index === now && { color: colors.primary }]} numberOfLines={1}>
            {step}
          </Text>
        </View>
      ))}
    </View>
  );
}

/** The school ID: who is signed in, or the account being made. `slot`: the colour of the page behind it. */
export function IdCard({ name, number, line, slot = colors.bg }: { name: string; number?: string | null; line: string; slot?: string }) {
  return (
    <View style={styles.id}>
      <View style={[styles.idSlot, { backgroundColor: slot }]} />
      <Text style={styles.idSchool}>Tagoloan Community College</Text>
      <Text style={styles.idName}>{name}</Text>
      <View style={styles.idLine}>
        {number ? <Text style={styles.idNumber}>{number}</Text> : null}
        <Text style={[styles.idRole, !number && styles.idRoleAlone]}>{line}</Text>
      </View>
      <View style={styles.idSeal}>
        <TccLogo size={46} />
      </View>
    </View>
  );
}

/** The gold pin: a place that is picked. `there`: maroon, once you have arrived. */
export function Pin({ there, size = 44 }: { there?: boolean; size?: number }) {
  return (
    <Svg width={(size * 34) / 44} height={size} viewBox="0 0 34 44">
      <Path d="M17 42S3 27 3 16a14 14 0 0 1 28 0c0 11-14 26-14 26z" fill={there ? colors.primary : colors.amber} stroke={there ? colors.white : colors.primary} strokeWidth={3} />
      <Circle cx={17} cy={16} r={5} fill={there ? colors.amber : colors.primary} />
    </Svg>
  );
}

const styles = StyleSheet.create({
  paper: { borderWidth: 1, borderColor: colors.border, borderRadius: radius.lg, backgroundColor: colors.surface, overflow: 'hidden' },
  pad: { padding: 18 },
  group: { gap: 10 },
  groupTitle: { fontFamily: fonts.semibold, fontSize: 15, lineHeight: 20, color: colors.muted, paddingHorizontal: 4 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 66, paddingHorizontal: space.md, paddingVertical: 10 },
  rowText: { flex: 1, minWidth: 0 },
  line: { borderTopWidth: 1, borderTopColor: colors.border },
  lit: { backgroundColor: colors.lit },
  pressed: { backgroundColor: colors.tint },
  faded: { opacity: 0.6 },
  track: { width: 52, height: 32, borderRadius: 16, padding: 4 },
  knob: { width: 24, height: 24, borderRadius: 12, backgroundColor: colors.white },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  slide: { gap: 8, paddingVertical: 3 },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 48, paddingHorizontal: 16, borderRadius: 24, borderWidth: 1.5, borderColor: colors.border, backgroundColor: colors.surface },
  chipRaised: { borderColor: colors.surface, ...floating, elevation: 3 },
  chipOn: { backgroundColor: colors.primary, borderColor: colors.primary },
  chipText: { fontFamily: fonts.semibold, fontSize: 16, lineHeight: 22 },
  sides: { flexDirection: 'row', padding: 4, borderRadius: 16, backgroundColor: colors.road },
  side: { flex: 1, minHeight: 48, borderRadius: 12, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 6 },
  sideOn: { backgroundColor: colors.surface, boxShadow: '0 1px 3px rgba(61,15,24,0.18)' },
  sideText: { fontFamily: fonts.semibold, fontSize: 16, lineHeight: 22, color: '#4A5056' },
  sideTextOn: { color: colors.primary },
  count: { minWidth: 24, height: 24, borderRadius: 12, paddingHorizontal: 7, backgroundColor: colors.amber, alignItems: 'center', justifyContent: 'center' },
  countText: { fontFamily: fonts.bold, fontSize: 14, lineHeight: 18, color: colors.onAmber },
  tag: { alignSelf: 'flex-start', minHeight: 26, justifyContent: 'center', paddingHorizontal: 9, borderRadius: 8 },
  tagText: { fontFamily: fonts.semibold, fontSize: 14, lineHeight: 19 },
  face: { alignItems: 'center', justifyContent: 'center' },
  faceText: { fontFamily: fonts.semibold },
  here: { position: 'absolute', right: 0, bottom: 0, width: 13, height: 13, borderRadius: 7, borderWidth: 2, borderColor: colors.white, backgroundColor: '#12824A' },
  go: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 7, minHeight: 48, paddingHorizontal: 16, borderRadius: 12, backgroundColor: colors.amber },
  goPressed: { backgroundColor: colors.amberPressed },
  goText: { fontFamily: fonts.semibold, fontSize: 16, lineHeight: 22, color: colors.onAmber },
  round: { width: 52, height: 52, borderRadius: 26, backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center', ...floating },
  dotLine: { height: 4, alignSelf: 'stretch', overflow: 'hidden' },
  way: { flexDirection: 'row', alignItems: 'center' },
  wayPart: { flexDirection: 'row', alignItems: 'center' },
  wayGrow: { flexGrow: 1 },
  wayDots: { flex: 1, minWidth: 12, marginHorizontal: 8 },
  wayStop: { width: 30, height: 30, borderRadius: 15, backgroundColor: colors.road, alignItems: 'center', justifyContent: 'center' },
  wayNow: { backgroundColor: colors.amber },
  wayDone: { backgroundColor: colors.primary },
  wayNumber: { fontFamily: fonts.semibold, fontSize: 15, lineHeight: 20, color: colors.muted },
  wayText: { marginLeft: 8, fontFamily: fonts.semibold, fontSize: 15, lineHeight: 20, color: colors.muted },
  id: { padding: 18, paddingTop: 14, borderRadius: 18, backgroundColor: colors.primary },
  idSlot: { alignSelf: 'center', width: 52, height: 8, borderRadius: 4, marginBottom: 16 },
  idSeal: { position: 'absolute', right: 16, top: 34 },
  idSchool: { fontFamily: fonts.regular, fontSize: 14, lineHeight: 20, color: '#E9D9DC', paddingRight: 56 },
  idName: { fontFamily: fonts.semibold, fontSize: 23, lineHeight: 29, letterSpacing: -0.2, color: colors.white, marginTop: 2, paddingRight: 56 },
  idLine: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', gap: 12, marginTop: 24 },
  idNumber: { fontFamily: fonts.semibold, fontSize: 20, lineHeight: 24, letterSpacing: 0.4, color: '#F2C552', fontVariant: ['tabular-nums'] },
  idRole: { flexShrink: 1, fontFamily: fonts.regular, fontSize: 15, lineHeight: 20, color: '#F1E4E6', textAlign: 'right' },
  idRoleAlone: { textAlign: 'left' },
});
