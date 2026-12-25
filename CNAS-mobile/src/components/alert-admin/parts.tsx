import { Pressable, StyleSheet, Text, View } from 'react-native';

import type { AlertTypeOption, SeverityOption } from '@/lib/admin';
import type { AlertSeverity } from '@/lib/types';
import { colors, fonts, radius, space, type } from '@/theme';
import { Icon } from '../icon';
import { Paper } from '../pieces';

// Pieces of the alert screens for the admin and trusted senders (send, edit).

/** The six kinds as tiles with their picture. */
export function KindPicker({ types, value, onChange }: { types: AlertTypeOption[]; value: string; onChange: (type: AlertTypeOption) => void }) {
  return (
    <View style={styles.kinds} accessibilityRole="radiogroup">
      {types.map((option) => {
        const on = option.value === value;
        return (
          <Pressable
            key={option.value}
            onPress={() => onChange(option)}
            accessibilityRole="radio"
            accessibilityState={{ selected: on }}
            accessibilityLabel={option.label}
            style={({ pressed }) => [styles.kind, on && styles.kindOn, pressed && !on && styles.pressed]}>
            <View style={[styles.circle, on && styles.circleOn]}>
              <Icon name={option.value} size={24} color={on ? colors.white : colors.alarm} strokeWidth={2} />
            </View>
            <Text style={[styles.kindText, on && { color: colors.alarmDeep }]} numberOfLines={2} maxFontSizeMultiplier={1.3}>
              {option.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

/** How each level looks on a phone (components/alert-overlays.tsx, alert-toasts.tsx). */
const SHOWS: Record<AlertSeverity, { text: string; color: string; place: object }> = {
  emergency: { text: 'Full screen, with an alarm', color: colors.alarm, place: { top: 0, right: 0, bottom: 0, left: 0 } },
  warning: { text: 'Popup, with a chime', color: colors.warning, place: { right: 2, bottom: 2, left: 2, height: 18 } },
  advisory: { text: 'Message that closes by itself, no sound', color: '#B58900', place: { right: 2, bottom: 5, left: 2, height: 9 } },
};

/** The three levels: when to choose it (the server's own words), and a small phone with how it looks. */
export function LevelPicker({ levels, value, onChange }: { levels: SeverityOption[]; value: AlertSeverity; onChange: (level: AlertSeverity) => void }) {
  return (
    <Paper>
      <View accessibilityRole="radiogroup">
        {[...levels].reverse().map((level, index) => {
          const on = level.value === value;
          const shows = SHOWS[level.value];
          return (
            <Pressable
              key={level.value}
              onPress={() => onChange(level.value)}
              accessibilityRole="radio"
              accessibilityState={{ selected: on }}
              accessibilityLabel={`${level.label}. ${level.description} ${shows.text}`}
              style={({ pressed }) => [styles.level, index > 0 && styles.line, on && styles.levelOn, pressed && styles.pressed]}>
              <View style={styles.phone}>
                <View style={[styles.screen, shows.place, { backgroundColor: shows.color }]} />
              </View>
              <View style={styles.flex}>
                <Text style={type.row}>{level.label}</Text>
                <Text style={type.small}>{level.description}</Text>
                {on && <Text style={styles.shows}>{shows.text}</Text>}
              </View>
              <View style={[styles.radio, on && styles.radioOn]}>{on && <View style={styles.dot} />}</View>
            </Pressable>
          );
        })}
      </View>
    </Paper>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  pressed: { backgroundColor: colors.tint },
  kinds: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  kind: { flexGrow: 1, flexBasis: '30%', minHeight: 100, alignItems: 'center', justifyContent: 'center', gap: 6, padding: 8, borderRadius: 16, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  kindOn: { borderColor: colors.alarm, backgroundColor: colors.alarmTint },
  circle: { width: 46, height: 46, borderRadius: 23, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.alarmTint },
  circleOn: { backgroundColor: colors.alarm },
  kindText: { fontFamily: fonts.semibold, fontSize: 15, lineHeight: 20, color: colors.text, textAlign: 'center' },
  level: { flexDirection: 'row', alignItems: 'center', gap: 14, minHeight: 74, paddingHorizontal: space.md, paddingVertical: 12 },
  line: { borderTopWidth: 1, borderTopColor: colors.border },
  levelOn: { backgroundColor: colors.lit },
  phone: { width: 28, height: 46, borderRadius: 6, borderWidth: 2, borderColor: colors.drill, overflow: 'hidden', backgroundColor: colors.bg },
  screen: { position: 'absolute', borderRadius: 2 },
  shows: { ...type.small, fontFamily: fonts.semibold, color: colors.text },
  radio: { width: 26, height: 26, borderRadius: 13, borderWidth: 2, borderColor: colors.faint, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.surface },
  radioOn: { borderColor: colors.primary },
  dot: { width: 13, height: 13, borderRadius: radius.sm, backgroundColor: colors.primary },
});
