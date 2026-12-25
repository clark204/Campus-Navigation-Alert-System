import { router, usePathname } from 'expo-router';
import { useState, type ReactNode } from 'react';
import { KeyboardAvoidingView, Modal, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';

import { alertKind, alertPlace } from '@/lib/alert-rules';
import { useAlerts } from '@/lib/alerts';
import { useSession } from '@/lib/session';
import type { Alert } from '@/lib/types';
import { colors, fonts, space } from '@/theme';
import { DangerMap, DrillStamp, HazardTape, NeedHelpButton, NeedHelpPage, openSafetyRoute, SafeButton, useHasSafetyRoute, WhiteLink } from './alert-parts';
import { alertIcon, Icon } from './icon';
import { Button, IconButton, KEYBOARD_BEHAVIOR } from './ui';

// Big text is welcome, but the answers must stay on screen: past this the text stops growing.
const MAX_SCALE = 1.6;

/**
 * The emergency takeover (full screen, alarm and vibration until the first tap). Shown once per alert version on this
 * phone; after Dismiss the red strip (AlertStrip) stays at the top until the alert ends. A warning is a popup, an
 * advisory and the end of an alert are toasts (components/alert-toasts.tsx). Mounted once in the root layout.
 */
export function AlertOverlays() {
  const { takeover, dismissTakeover } = useAlerts();
  return (
    <Modal visible={takeover !== null} animationType="fade" statusBarTranslucent navigationBarTranslucent onRequestClose={dismissTakeover}>
      {takeover && <Takeover key={takeover.version} alert={takeover} />}
    </Modal>
  );
}

/**
 * Read in three seconds: what it is, where, and one bold line with what to do. Then the campus with the danger and the
 * way out. "I'm safe" and "I need help" are pinned to the bottom, always visible without scrolling, down to a 360 px
 * phone with large text. The rest (the full message, longer instructions) is under "More details". Guests get the way
 * out too, and a link to sign in instead of the answers. After "I need help" it turns into the help page.
 */
function Takeover({ alert }: { alert: Alert }) {
  const { sounding, silence, dismissTakeover, answerOf } = useAlerts();
  const { user } = useSession();
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const [details, setDetails] = useState(false);
  // Someone who asked for help sees their request first; Back shows the alert.
  const [onAlert, setOnAlert] = useState(false);
  const helping = !onAlert && answerOf(alert) === 'need_help';
  const hasRoute = useHasSafetyRoute(alert);
  // On a short phone the drill's words need the room: the button stays, the small map goes.
  const showMap = !details && (height >= 700 || !alert.is_drill);

  const goToSafety = () => {
    dismissTakeover();
    openSafetyRoute();
  };

  return (
    // Any touch silences the alarm, like the web.
    <KeyboardAvoidingView style={styles.takeover} behavior={KEYBOARD_BEHAVIOR} onTouchStart={silence} accessibilityViewIsModal>
      <View style={{ height: insets.top }} />
      {alert.is_drill && <HazardTape height={22} />}
      <ScrollView style={styles.flex} contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
        {helping ? (
          <>
            <View style={styles.back}>
              <IconButton icon="back" label="Back to the alert" size={26} color={colors.white} onPress={() => setOnAlert(true)} />
            </View>
            <NeedHelpPage alert={alert} />
          </>
        ) : (
          <>
            {alert.is_drill && <DrillStamp />}
            <View style={styles.head}>
              <View style={styles.kind}>
                <Icon name={alertIcon(alert)} size={30} color={colors.alarm} strokeWidth={2.2} />
              </View>
              <View style={styles.flex}>
                <Text style={styles.title} numberOfLines={3} accessibilityRole="header" maxFontSizeMultiplier={MAX_SCALE}>
                  {alert.title}
                </Text>
                <Text style={styles.place} numberOfLines={2} maxFontSizeMultiplier={MAX_SCALE}>
                  {alertPlace(alert)}
                </Text>
              </View>
            </View>

            {alert.what_to_do ? (
              <View style={styles.what}>
                <Text style={styles.whatText} maxFontSizeMultiplier={MAX_SCALE}>
                  {alert.what_to_do}
                </Text>
              </View>
            ) : null}

            {details && (
              <View style={styles.details}>
                <Text style={styles.detail}>{alert.message}</Text>
                {alert.instructions ? <Text style={styles.detail}>{alert.instructions}</Text> : null}
              </View>
            )}

            {showMap ? (
              <View style={styles.where}>
                <DangerMap alert={alert} bottom={hasRoute ? 72 : 14} />
                {hasRoute && (
                  <View style={styles.route}>
                    <Button title="Show route to safety" icon="go" variant="white" slim onPress={goToSafety} />
                  </View>
                )}
              </View>
            ) : hasRoute ? (
              <Button title="Show route to safety" icon="go" variant="white" slim onPress={goToSafety} />
            ) : null}

            {sounding && (
              <View style={styles.hint}>
                <Icon name="mute" size={20} color={colors.white} />
                <Text style={styles.hintText} maxFontSizeMultiplier={MAX_SCALE}>
                  Tap anywhere to stop the alarm
                </Text>
              </View>
            )}
          </>
        )}
      </ScrollView>

      {/* Pinned: never scrolls away. */}
      <View style={[styles.answers, { paddingBottom: insets.bottom + 6 }]}>
        {helping ? (
          <SafeButton alert={alert} variant="link" title="I’m safe now" onDone={dismissTakeover} />
        ) : user ? (
          <>
            <SafeButton alert={alert} onDone={dismissTakeover} />
            <NeedHelpButton alert={alert} onSent={() => setOnAlert(false)} />
            <View style={styles.links}>
              <WhiteLink title={details ? 'Fewer details' : 'More details'} expanded={details} onPress={() => setDetails(!details)} />
              <WhiteLink title="Dismiss" onPress={dismissTakeover} />
            </View>
          </>
        ) : (
          <>
            <Button title="Close" variant="white" onPress={dismissTakeover} />
            <View style={styles.links}>
              <WhiteLink title={details ? 'Fewer details' : 'More details'} expanded={details} onPress={() => setDetails(!details)} />
            </View>
            <WhiteLink
              title="Sign in to say you’re safe or need help"
              onPress={() => {
                dismissTakeover();
                router.push('/sign-in');
              }}
            />
          </>
        )}
      </View>
    </KeyboardAvoidingView>
  );
}

/**
 * After Dismiss: a red strip above every screen until the alert ends. The screens start below it, so it never covers a
 * title, a Back button or a turn. The Alerts page and the admin's Overview show the alert themselves. Pressing it opens the takeover again, without the alarm.
 */
export function AlertStrip({ children }: { children: ReactNode }) {
  const { pill, reopenTakeover } = useAlerts();
  // These pages already show the whole alert, with a way back to the full screen or to who is safe.
  const pathname = usePathname();
  const shown = pathname === '/admin' || pathname.endsWith('/campus-alerts');
  const insets = useSafeAreaInsets();
  return (
    <View style={styles.flex}>
      {pill && !shown && (
        <View style={[styles.stripHost, { paddingTop: insets.top + 6 }]}>
          <Pressable
            onPress={reopenTakeover}
            accessibilityRole="button"
            accessibilityLabel={`${alertKind(pill)}: ${pill.title}. Open the alert`}
            style={({ pressed }) => [styles.strip, pressed && styles.stripPressed]}>
            <Icon name={alertIcon(pill)} size={22} color={colors.white} strokeWidth={2.2} />
            <Text style={styles.stripText} numberOfLines={1} maxFontSizeMultiplier={1.3}>
              {pill.is_drill ? `Drill: ${pill.title}` : pill.title}
            </Text>
            <Icon name="chevron" size={20} color={colors.white} strokeWidth={2.4} />
          </Pressable>
        </View>
      )}
      {/* Measures the screens where they are now: below the strip there is no status bar to leave room for. */}
      <SafeAreaProvider style={styles.flex}>{children}</SafeAreaProvider>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  takeover: { flex: 1, backgroundColor: colors.alarm },
  body: { flexGrow: 1, gap: 14, paddingHorizontal: space.lg, paddingTop: 16, paddingBottom: 14 },
  back: { marginLeft: -12, marginBottom: -10 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  kind: { width: 54, height: 54, borderRadius: 27, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.white },
  title: { fontFamily: fonts.bold, fontSize: 28, lineHeight: 32, letterSpacing: -0.5, color: colors.white },
  place: { fontFamily: fonts.regular, fontSize: 17, lineHeight: 22, color: colors.white },
  what: { paddingHorizontal: space.md, paddingVertical: 14, borderRadius: 16, backgroundColor: colors.alarmDeep },
  whatText: { fontFamily: fonts.bold, fontSize: 21, lineHeight: 28, color: colors.white },
  details: { gap: 10 },
  detail: { fontFamily: fonts.regular, fontSize: 17, lineHeight: 25, color: colors.white },
  where: { flex: 1, minHeight: 150, borderRadius: 18, overflow: 'hidden', backgroundColor: colors.field },
  route: { position: 'absolute', left: 10, right: 10, bottom: 10 },
  hint: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  hintText: { flex: 1, fontFamily: fonts.medium, fontSize: 15, lineHeight: 21, color: colors.white },
  answers: { gap: 10, paddingHorizontal: space.lg, paddingTop: 14, backgroundColor: colors.alarmDeep },
  links: { flexDirection: 'row', justifyContent: 'space-between', marginTop: -6 },
  stripHost: { paddingHorizontal: 14, paddingBottom: 6, backgroundColor: colors.bg },
  strip: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 50, paddingHorizontal: space.md, borderRadius: 25, backgroundColor: colors.alarm },
  stripPressed: { backgroundColor: colors.alarmDeep },
  stripText: { flex: 1, fontFamily: fonts.semibold, fontSize: 17, lineHeight: 23, color: colors.white },
});
