import type { ReactNode } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View, type StyleProp, type ViewStyle } from 'react-native';

import { colors, fonts, space } from '@/theme';
import { Icon } from './icon';
import { Dots } from './pieces';

// A conversation: Ask TCC NAV, Help & contact and the admin's concerns.

/** One message. `me`: from the person holding the phone, on the right. */
export function Say({ children, me, style }: { children: ReactNode; me?: boolean; style?: StyleProp<ViewStyle> }) {
  return (
    <View style={[styles.say, me && styles.me, style]}>
      <Text style={[styles.text, me && styles.textMe]} selectable>
        {children}
      </Text>
    </View>
  );
}

/** A conversation drawn as a walk: a dotted walkway with a stop for every answer. */
export function RouteTalk({ children }: { children: ReactNode }) {
  return (
    <View style={styles.route}>
      <View style={styles.dots}>
        <Dots vertical />
      </View>
      {children}
    </View>
  );
}

export function Stop({ children, error }: { children: ReactNode; error?: boolean }) {
  return (
    <View style={styles.stop}>
      <View style={[styles.stopDot, error && { backgroundColor: colors.alarm }]} />
      {children}
    </View>
  );
}

type WriteProps = {
  value: string;
  onChange: (text: string) => void;
  onSend: () => void;
  placeholder: string;
  label: string;
  busy?: boolean;
  maxLength: number;
  /** The keyboard's own Send key sends too (short questions). Without it, that key makes a new line. */
  sendKey?: boolean;
  onFocus?: () => void;
};

/** The box to write in, with the round Send button. Goes in a page's `foot`. */
export function WriteBar({ value, onChange, onSend, placeholder, label, busy, maxLength, sendKey, onFocus }: WriteProps) {
  const off = busy || value.trim() === '';
  return (
    <View style={styles.write}>
      <TextInput
        value={value}
        onChangeText={onChange}
        onFocus={onFocus}
        placeholder={placeholder}
        placeholderTextColor={colors.placeholder}
        accessibilityLabel={label}
        multiline
        maxLength={maxLength}
        style={styles.input}
        submitBehavior={sendKey ? 'blurAndSubmit' : 'newline'}
        returnKeyType={sendKey ? 'send' : 'default'}
        onSubmitEditing={sendKey ? onSend : undefined}
      />
      <Pressable
        onPress={onSend}
        disabled={off}
        accessibilityRole="button"
        accessibilityLabel="Send"
        accessibilityState={{ disabled: off, busy: !!busy }}
        style={({ pressed }) => [styles.send, off && !busy && styles.sendOff, pressed && styles.sendPressed]}>
        {busy ? <ActivityIndicator color={colors.white} /> : <Icon name="send" size={22} color={off ? '#6B6460' : colors.white} strokeWidth={2.2} />}
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  say: { maxWidth: '86%', alignSelf: 'flex-start', paddingHorizontal: 15, paddingVertical: 11, borderRadius: 18, borderBottomLeftRadius: 5, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  me: { alignSelf: 'flex-end', borderBottomLeftRadius: 18, borderBottomRightRadius: 5, borderColor: colors.primary, backgroundColor: colors.primary },
  text: { fontFamily: fonts.regular, fontSize: 16, lineHeight: 23, color: colors.text },
  textMe: { color: colors.white },
  route: { paddingLeft: 26, gap: 12 },
  dots: { position: 'absolute', left: 7, top: 14, bottom: 12, width: 4 },
  stop: { gap: 8 },
  stopDot: { position: 'absolute', left: -26, top: 14, width: 17, height: 17, borderRadius: 9, borderWidth: 3, borderColor: colors.bg, backgroundColor: colors.secondary },
  write: { flex: 1, flexDirection: 'row', alignItems: 'flex-end', gap: space.sm },
  input: { flex: 1, minHeight: 50, maxHeight: 132, borderWidth: 1.5, borderColor: colors.inputBorder, borderRadius: 26, backgroundColor: colors.bg, paddingHorizontal: 18, paddingTop: 12, paddingBottom: 12, fontFamily: fonts.regular, fontSize: 17, lineHeight: 23, color: colors.text },
  send: { width: 50, height: 50, borderRadius: 25, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.primary },
  sendOff: { backgroundColor: '#E8E3DD' },
  sendPressed: { backgroundColor: colors.primaryHover },
});
