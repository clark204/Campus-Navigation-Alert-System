import { useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import Animated, { useAnimatedStyle, useReducedMotion, useSharedValue, withDelay, withRepeat, withSequence, withTiming } from 'react-native-reanimated';

import { colors, fonts, radius, type } from '@/theme';

const LENGTH = 6;

/**
 * The 6-digit code from an email, one box for each number. One text input lies over the boxes, so the keyboard, paste
 * and the phone's own "code from your messages" work as always. `onDone` runs by itself after the sixth number.
 */
export function CodeField({ value, onChange, onDone, error }: { value: string; onChange: (code: string) => void; onDone: (code: string) => void; error?: string }) {
  const input = useRef<React.ComponentRef<typeof TextInput>>(null);
  const [focused, setFocused] = useState(false);
  const change = (text: string) => {
    const code = text.replace(/[^\d]/g, '').slice(0, LENGTH);
    onChange(code);
    if (code.length === LENGTH && code !== value) onDone(code);
  };
  return (
    <View style={styles.field}>
      <Pressable onPress={() => input.current?.focus()} accessible={false}>
        <View style={styles.boxes} pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          {Array.from({ length: LENGTH }, (_, index) => {
            const now = focused && index === Math.min(value.length, LENGTH - 1);
            return (
              <View key={index} style={[styles.box, now && styles.now, !!error && styles.wrong]}>
                {value[index] ? <Text style={styles.number}>{value[index]}</Text> : now ? <Caret /> : null}
              </View>
            );
          })}
        </View>
        <TextInput
          ref={input}
          value={value}
          onChangeText={change}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          autoFocus
          keyboardType="number-pad"
          autoComplete="one-time-code"
          textContentType="oneTimeCode"
          maxLength={LENGTH}
          returnKeyType="done"
          caretHidden
          accessibilityLabel="Code from the email, 6 numbers"
          accessibilityHint={error}
          style={styles.input}
        />
      </Pressable>
      {error ? (
        <Text style={styles.error} accessibilityLiveRegion="polite">
          {error}
        </Text>
      ) : null}
    </View>
  );
}

function Caret() {
  const reduced = useReducedMotion();
  const shown = useSharedValue(1);
  useEffect(() => {
    if (!reduced) shown.set(withRepeat(withSequence(withDelay(550, withTiming(0, { duration: 1 })), withDelay(550, withTiming(1, { duration: 1 }))), -1));
  }, [reduced, shown]);
  const style = useAnimatedStyle(() => ({ opacity: shown.get() }));
  return <Animated.View style={[styles.caret, style]} />;
}

const styles = StyleSheet.create({
  field: { gap: 8 },
  boxes: { flexDirection: 'row', gap: 8 },
  box: { flex: 1, height: 62, borderWidth: 1.5, borderColor: colors.inputBorder, borderRadius: radius.md, backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center' },
  now: { borderColor: colors.primary, boxShadow: '0 0 0 3px rgba(197,155,39,0.35)' },
  wrong: { borderColor: colors.error },
  number: { fontFamily: fonts.semibold, fontSize: 28, lineHeight: 34, color: colors.text },
  caret: { width: 2, height: 28, backgroundColor: colors.primary },
  // Over the boxes and see-through: it takes the taps and the typing, the boxes show the numbers.
  input: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, opacity: 0.011, ...type.body, color: 'transparent', fontSize: 24 },
  error: { fontFamily: fonts.medium, fontSize: 15, lineHeight: 21, color: colors.error },
});
