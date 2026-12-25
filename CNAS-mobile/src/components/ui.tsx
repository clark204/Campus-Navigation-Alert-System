import { router } from 'expo-router';
import { useState, type ComponentRef, type ReactNode, type Ref } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  type TextInputProps,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { colors, fonts, radius, space, type } from '@/theme';
import { Icon, type IconName } from './icon';
import { useBottomInset } from './tab-options';

/**
 * KeyboardAvoidingView's behavior everywhere: "padding" on both platforms. Since Android draws edge to edge, the
 * window doesn't resize for the keyboard, so without it the keyboard covers the inputs (Expo keyboard guide).
 */
export const KEYBOARD_BEHAVIOR = 'padding' as const;

/** Space after a scrolling screen's last item, above the navigation bar (or the tab bar). */
const SCROLL_END = space.xl;

type ScreenProps = {
  children: ReactNode;
  /** A page opened from another one: Back and this name in the bar at the top. Tab screens leave it out. */
  title?: string;
  onBack?: () => void;
  /** On the right of the bar, across from the title. */
  action?: ReactNode;
  /** Above the scrolling part, under the bar. */
  top?: ReactNode;
  /** Fixed at the bottom: the page's main button. It stays above the keyboard. */
  foot?: ReactNode;
  onRefresh?: () => void;
  refreshing?: boolean;
  scrollRef?: Ref<ComponentRef<typeof ScrollView>>;
};

/**
 * A scrolling screen that keeps fields above the keyboard. `onRefresh` adds pull to refresh.
 *
 * Android draws edge to edge (SDK 58): the window no longer shrinks for the keyboard, so KEYBOARD_BEHAVIOR is
 * "padding" on both platforms, and the end of the scroll keeps clear of the phone's navigation bar (useBottomInset;
 * 0 in a tab screen, where the tab bar already does).
 */
export function Screen({ children, title, onBack, action, top, foot, onRefresh, refreshing = false, scrollRef }: ScreenProps) {
  const bottomInset = useBottomInset();
  return (
    <SafeAreaView style={styles.safe} edges={['top', 'left', 'right']}>
      {title !== undefined && <Bar title={title} onBack={onBack} action={action} />}
      {top}
      <KeyboardAvoidingView style={styles.flex} behavior={KEYBOARD_BEHAVIOR}>
        <ScrollView
          ref={scrollRef}
          style={styles.flex}
          contentContainerStyle={[styles.scroll, title === undefined && styles.scrollTab, { paddingBottom: SCROLL_END + (foot ? 0 : bottomInset) }]}
          keyboardShouldPersistTaps="handled"
          refreshControl={onRefresh ? <RefreshControl refreshing={refreshing} onRefresh={onRefresh} colors={[colors.primary]} tintColor={colors.primary} /> : undefined}>
          {children}
        </ScrollView>
        {foot ? <Foot>{foot}</Foot> : null}
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

export const goBack = () => (router.canGoBack() ? router.back() : router.replace('/'));

/** Back and the page's name, at the top of a page opened from another one. */
export function Bar({ title, onBack, action }: { title: string; onBack?: () => void; action?: ReactNode }) {
  return (
    <View style={styles.bar}>
      <IconButton icon="back" label="Back" onPress={onBack ?? goBack} size={26} />
      <Text style={styles.barTitle} numberOfLines={1} accessibilityRole="header">
        {title}
      </Text>
      {action}
    </View>
  );
}

/** The buttons fixed at the bottom of a page, clear of the phone's navigation bar. */
export function Foot({ children }: { children: ReactNode }) {
  const bottomInset = useBottomInset();
  return <View style={[styles.foot, { paddingBottom: 14 + bottomInset }]}>{children}</View>;
}

/** A round 48 dp button that is only an icon. */
export function IconButton({ icon, label, onPress, size = 24, color = colors.primary, filled, dark }: { icon: IconName; label: string; onPress: () => void; size?: number; color?: string; filled?: boolean; /** On maroon or red. */ dark?: boolean }) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={({ pressed }) => [styles.iconButton, filled && styles.iconButtonFilled, pressed && (filled ? styles.primaryPressed : dark ? styles.darkPressed : styles.tinted)]}>
      <Icon name={icon} size={size} color={filled ? colors.white : color} strokeWidth={2.2} />
    </Pressable>
  );
}

export function Title({ children }: { children: ReactNode }) {
  return (
    <Text style={type.title} accessibilityRole="header">
      {children}
    </Text>
  );
}

export function Body({ children, muted }: { children: ReactNode; muted?: boolean }) {
  return <Text style={[type.body, muted && { color: colors.muted }]}>{children}</Text>;
}

type ButtonProps = {
  title: string;
  onPress: () => void;
  /** gold: directions. quiet: white with a line. white and clear: on maroon or red. */
  variant?: 'primary' | 'gold' | 'quiet' | 'link' | 'danger' | 'green' | 'white' | 'clear';
  icon?: IconName;
  loading?: boolean;
  loadingTitle?: string;
  disabled?: boolean;
  /** Links only: centered under the screen's main button (the closing "Create an account" kind of link). */
  center?: boolean;
  /** 48 dp high instead of 54. */
  slim?: boolean;
  /** Shares a row with other buttons. */
  grow?: boolean;
};

const BUTTON_TEXT: Record<NonNullable<ButtonProps['variant']>, string> = {
  primary: colors.white,
  gold: colors.onAmber,
  quiet: colors.primary,
  link: colors.primary,
  danger: colors.white,
  green: colors.white,
  white: colors.primary,
  clear: colors.white,
};

export function Button({ title, onPress, variant = 'primary', icon, loading, loadingTitle, disabled, center, slim, grow }: ButtonProps) {
  const off = disabled || loading;
  const link = variant === 'link';
  // A button that can't be pressed yet is grey; one that is busy keeps its colour.
  const grey = disabled && !loading && !link;
  const textColor = grey ? '#6B6460' : BUTTON_TEXT[variant];
  return (
    <Pressable
      onPress={onPress}
      disabled={off}
      accessibilityRole="button"
      accessibilityState={{ disabled: !!off, busy: !!loading }}
      style={({ pressed }) => [
        link ? styles.link : styles.button,
        link && center && styles.linkCenter,
        !link && slim && styles.slim,
        grow && styles.flex,
        !link && styles[variant],
        pressed && styles[`${variant}Pressed`],
        grey && styles.disabled,
        link && off && styles.faded,
      ]}>
      {loading ? <ActivityIndicator color={textColor} /> : icon ? <Icon name={icon} size={22} color={textColor} strokeWidth={2.2} /> : null}
      <Text style={[link ? styles.linkText : styles.buttonText, !link && slim && styles.slimText, { color: textColor }]}>{loading && loadingTitle ? loadingTitle : title}</Text>
    </Pressable>
  );
}

type FieldProps = TextInputProps & { label: string; error?: string; hint?: string; password?: boolean; code?: boolean };

export function Field({ label, error, hint, password, code, style, onFocus, onBlur, ...input }: FieldProps) {
  const [shown, setShown] = useState(false);
  const [focused, setFocused] = useState(false);
  return (
    <View style={styles.field}>
      <Text style={type.label}>{label}</Text>
      <View>
        <TextInput
          placeholderTextColor={colors.placeholder}
          autoCorrect={false}
          {...input}
          onFocus={(event) => {
            setFocused(true);
            onFocus?.(event);
          }}
          onBlur={(event) => {
            setFocused(false);
            onBlur?.(event);
          }}
          secureTextEntry={password && !shown}
          accessibilityLabel={label}
          accessibilityHint={error}
          style={[styles.input, input.multiline && styles.inputTall, code && styles.code, password && styles.inputWithToggle, focused && styles.inputFocused, !!error && styles.inputError, style]}
        />
        {password && (
          <Pressable
            onPress={() => setShown((value) => !value)}
            accessibilityRole="button"
            accessibilityLabel={shown ? 'Hide password' : 'Show password'}
            style={styles.toggle}
            hitSlop={8}>
            <Icon name={shown ? 'eyeOff' : 'eye'} size={22} color={colors.muted} />
          </Pressable>
        )}
      </View>
      {error ? <Text style={styles.error}>{error}</Text> : hint ? <Text style={type.small}>{hint}</Text> : null}
    </View>
  );
}

/** A message box: red for errors, green for success, plain for information. */
export function Notice({ tone = 'info', children }: { tone?: 'error' | 'success' | 'info'; children: ReactNode }) {
  return (
    <View
      accessibilityLiveRegion="polite"
      style={[styles.notice, tone === 'error' && styles.noticeError, tone === 'success' && styles.noticeSuccess]}>
      <Text style={[type.body, styles.noticeText, tone === 'error' && { color: colors.error }, tone === 'success' && { color: colors.onSafeTint }]}>
        {children}
      </Text>
    </View>
  );
}

export function Checkbox({ checked, onChange, children, error }: { checked: boolean; onChange: (value: boolean) => void; children: ReactNode; error?: string }) {
  return (
    <View style={styles.field}>
      <Pressable
        onPress={() => onChange(!checked)}
        accessibilityRole="checkbox"
        accessibilityState={{ checked }}
        style={styles.checkRow}>
        <View style={[styles.box, checked && styles.boxOn, !!error && !checked && styles.inputError]}>
          {checked && <Icon name="check" size={18} color={colors.white} strokeWidth={3} />}
        </View>
        <Text style={[type.body, styles.flex, styles.checkText]}>{children}</Text>
      </Pressable>
      {error && <Text style={styles.error}>{error}</Text>}
    </View>
  );
}

/** A read-only detail on one line: its name on the left, the value on the right (student ID, college…). */
export function Detail({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.detail}>
      <Text style={styles.detailLabel}>{label}</Text>
      <Text style={styles.detailValue}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.bg },
  flex: { flex: 1 },
  scroll: { paddingHorizontal: space.lg, paddingTop: space.sm, gap: 20 },
  scrollTab: { paddingTop: 14 },
  bar: { flexDirection: 'row', alignItems: 'center', gap: 4, minHeight: 56, paddingHorizontal: space.sm, backgroundColor: colors.bg },
  barTitle: { flex: 1, fontFamily: fonts.semibold, fontSize: 20, lineHeight: 26, letterSpacing: -0.2, color: colors.primary },
  foot: { flexDirection: 'row', gap: 10, paddingHorizontal: space.lg, paddingTop: 12, borderTopWidth: 1, borderTopColor: colors.border, backgroundColor: colors.surface },
  iconButton: { width: 48, height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center' },
  iconButtonFilled: { backgroundColor: colors.primary },
  tinted: { backgroundColor: colors.tint },
  darkPressed: { backgroundColor: 'rgba(255,255,255,0.18)' },
  button: {
    minHeight: 54,
    borderRadius: radius.md,
    paddingHorizontal: 18,
    paddingVertical: 8,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
  },
  slim: { minHeight: 48, paddingHorizontal: 14 },
  primary: { backgroundColor: colors.primary },
  primaryPressed: { backgroundColor: colors.primaryHover },
  gold: { backgroundColor: colors.amber },
  goldPressed: { backgroundColor: colors.amberPressed },
  quiet: { borderWidth: 1.5, borderColor: colors.border, backgroundColor: colors.surface },
  quietPressed: { backgroundColor: colors.tint },
  danger: { backgroundColor: colors.alarm },
  dangerPressed: { backgroundColor: colors.alarmDeep },
  green: { backgroundColor: colors.safe },
  greenPressed: { backgroundColor: '#0B5029' },
  white: { backgroundColor: colors.white },
  whitePressed: { backgroundColor: colors.tint },
  clear: { borderWidth: 2, borderColor: colors.white },
  clearPressed: { opacity: 0.75 },
  linkPressed: { opacity: 0.7 },
  faded: { opacity: 0.55 },
  disabled: { backgroundColor: '#E8E3DD', borderColor: '#E8E3DD' },
  buttonText: { flexShrink: 1, fontFamily: fonts.semibold, fontSize: 17, lineHeight: 22, textAlign: 'center' },
  slimText: { fontSize: 16 },
  link: { minHeight: 48, justifyContent: 'center', alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: 8 },
  linkCenter: { alignSelf: 'center' },
  linkText: { fontFamily: fonts.semibold, fontSize: 16, lineHeight: 22, textDecorationLine: 'underline', textDecorationColor: colors.secondary },
  field: { gap: 6 },
  input: {
    minHeight: 54,
    borderWidth: 1.5,
    borderColor: colors.inputBorder,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
    paddingHorizontal: space.md,
    fontFamily: fonts.regular,
    fontSize: 17,
    color: colors.text,
  },
  inputTall: { minHeight: 116, paddingVertical: 12, lineHeight: 24, textAlignVertical: 'top' },
  inputWithToggle: { paddingRight: 52 },
  inputFocused: { borderColor: colors.primary, boxShadow: '0 0 0 3px rgba(197,155,39,0.35)' },
  code: { fontFamily: fonts.semibold, fontSize: 28, letterSpacing: 12, textAlign: 'center', minHeight: 64 },
  inputError: { borderColor: colors.error },
  toggle: { position: 'absolute', right: 0, top: 0, bottom: 0, width: 52, alignItems: 'center', justifyContent: 'center' },
  error: { fontFamily: fonts.medium, fontSize: 15, lineHeight: 21, color: colors.error },
  notice: { borderRadius: radius.md, padding: space.md, backgroundColor: colors.road },
  noticeText: { fontSize: 16, lineHeight: 23 },
  noticeError: { backgroundColor: colors.errorTint },
  noticeSuccess: { backgroundColor: colors.safeTint },
  checkRow: { flexDirection: 'row', gap: 12, alignItems: 'flex-start', minHeight: 48, paddingVertical: 4 },
  checkText: { fontSize: 16, lineHeight: 23 },
  box: {
    width: 28,
    height: 28,
    borderRadius: 8,
    borderWidth: 2,
    borderColor: colors.faint,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  boxOn: { backgroundColor: colors.primary, borderColor: colors.primary },
  detail: { flexDirection: 'row', justifyContent: 'space-between', gap: space.md },
  detailLabel: { fontFamily: fonts.regular, fontSize: 16, lineHeight: 23, color: colors.muted },
  detailValue: { flex: 1, fontFamily: fonts.semibold, fontSize: 16, lineHeight: 23, color: colors.text, textAlign: 'right' },
});
