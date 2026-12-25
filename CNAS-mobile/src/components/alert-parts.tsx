import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { ApiError, errorMessage } from '@/lib/api';
import { showsPill, showsRouteToSafety } from '@/lib/alert-rules';
import { useAlerts } from '@/lib/alerts';
import { dangerSpot, useCampusMap } from '@/lib/campus-map';
import { evacuationRing } from '@/lib/navigation/safety';
import { useToast } from '@/lib/toasts';
import type { Alert } from '@/lib/types';
import { colors, fonts, space, type } from '@/theme';
import { Icon } from './icon';
import { Spot } from './navigation/map-layers';
import { StillMap } from './still-map';
import { Button, Field } from './ui';
import { Toggle } from './pieces';

// Pieces of what people see during an alert: the takeover, the Alerts page and Home (components/alert-overlays.tsx,
// alerts-screen.tsx, the portal's Home).

/** Yellow and black stripes: shown on drills, like the web. */
export function HazardTape({ height = 12 }: { height?: number }) {
  return (
    <View style={[styles.tape, { height }]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      {Array.from({ length: 40 }, (_, i) => (
        <View key={i} style={[styles.stripe, { height: height * 2, marginTop: -height / 2, backgroundColor: i % 2 ? colors.drill : colors.hazard }]} />
      ))}
    </View>
  );
}

export function DrillStamp() {
  return (
    <View style={styles.stamp}>
      <Text style={styles.stampText} maxFontSizeMultiplier={1.4}>
        This is a drill
      </Text>
    </View>
  );
}

/** Open the green way to the evacuation area (navigate-screen.tsx, ?safety=1). */
export const openSafetyRoute = () => router.push({ pathname: '/navigate', params: { safety: '1' } });

/** True when this alert has a way to safety to show: its level asks for one, and the map has the evacuation area. */
export function useHasSafetyRoute(alert: Alert | null) {
  const { map } = useCampusMap();
  return showsRouteToSafety(alert) && map !== null && evacuationRing(map) !== null;
}

/** The real campus with the danger in red and the evacuation area in green. Doesn't move, so it never catches a scroll. */
type Danger = Pick<Alert, 'building_codes' | 'latitude' | 'longitude' | 'danger_radius_m' | 'has_location'>;
export function DangerMap({ alert, height, bottom = 14 }: { alert: Danger; height?: number; bottom?: number }) {
  const { map } = useCampusMap();
  const spot = map ? dangerSpot(map, alert) : null;
  return (
    <StillMap
      style={height ? { height } : StyleSheet.absoluteFill}
      affected={alert.building_codes}
      danger={spot}
      marks={spot ? [{ key: 'danger', at: spot.at, node: <Spot red>!</Spot> }] : undefined}
      pad={{ top: 10, right: 10, bottom, left: 10 }}
    />
  );
}

/** "I'm safe" (POST /api/alerts/{id}/safe). Once it is sent: what they said, and nothing left to press. */
export function SafeButton({ alert, variant = 'white', title = 'I’m safe', onDone }: { alert: Alert; variant?: 'white' | 'green' | 'link'; title?: string; onDone?: () => void }) {
  const { isMarkedSafe, markSafe } = useAlerts();
  const toast = useToast();
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const onRed = variant !== 'green';

  if (isMarkedSafe(alert)) {
    return (
      <View style={[styles.said, { backgroundColor: onRed ? colors.white : colors.safeTint }]} accessibilityLiveRegion="polite">
        <Icon name="check" size={22} color={colors.safe} strokeWidth={2.6} />
        <Text style={styles.saidText}>You said you’re safe</Text>
      </View>
    );
  }

  const send = async () => {
    setSending(true);
    setError(null);
    try {
      await markSafe(alert);
      onDone?.();
      toast('The administrators can see that you are safe.');
    } catch (failure) {
      setError(errorMessage(failure));
    } finally {
      setSending(false);
    }
  };

  return (
    <View style={styles.answer}>
      {variant === 'link' ? (
        <WhiteLink title={sending ? 'Sending…' : title} onPress={send} disabled={sending} />
      ) : (
        <Button title={title} icon="check" variant={variant} loading={sending} loadingTitle="Sending…" onPress={send} />
      )}
      {error && <Text style={[styles.error, onRed ? styles.errorOnRed : { color: colors.error }]}>{error}</Text>}
    </View>
  );
}

/**
 * "I need help" (POST /api/alerts/{id}/help). One press sends the request, without waiting for the phone's position;
 * then the help page (NeedHelpPage) shares the place and takes a note. It replaces an earlier "I'm safe".
 */
export function NeedHelpButton({ alert, onSent }: { alert: Alert; onSent: () => void }) {
  const { answerOf, askForHelp, shareLocation } = useAlerts();
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const send = async () => {
    if (answerOf(alert) === 'need_help') return onSent();
    setSending(true);
    setError(null);
    try {
      await askForHelp(alert, '', false);
      onSent();
      shareLocation(true);
    } catch (failure) {
      setError(errorMessage(failure));
    } finally {
      setSending(false);
    }
  };

  return (
    <View style={styles.answer}>
      <Button title={answerOf(alert) === 'need_help' ? 'See your request' : 'I need help'} icon="other" variant="clear" loading={sending} loadingTitle="Sending…" onPress={send} />
      {error && <Text style={[styles.error, styles.errorOnRed]}>{error}</Text>}
    </View>
  );
}

/**
 * After "I need help": where the request is ("Rita Reyes is on the way."), a note about where they are, and sharing the
 * phone's position (every 15 s while the app is open, lib/help-tracker.ts). The note goes until someone is on the way:
 * sending it asks again, which would take that person off the request.
 */
export function NeedHelpPage({ alert }: { alert: Alert }) {
  const { askForHelp, helpOf, sharing, shareLocation, locationDenied } = useAlerts();
  const help = helpOf(alert);
  const [note, setNote] = useState('');
  const [sentNote, setSentNote] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const waiting = !help || help.status === 'new';

  const send = async () => {
    setSending(true);
    setError(null);
    try {
      await askForHelp(alert, note, sharing);
      setSentNote(true);
    } catch (failure) {
      setError(failure instanceof ApiError ? (failure.field('note') ?? failure.message) : errorMessage(failure));
    } finally {
      setSending(false);
    }
  };

  return (
    <>
      <View accessibilityLiveRegion="polite" style={styles.words}>
        <Text style={styles.title} accessibilityRole="header" maxFontSizeMultiplier={1.6}>
          {waiting ? 'Your request is sent' : help.label}
        </Text>
        {waiting && <Text style={styles.onRed}>The administrators can see it now. You will read here when someone is on the way.</Text>}
      </View>
      {waiting &&
        (sentNote ? (
          <View style={styles.box}>
            <Text style={styles.onRed}>Your note is sent: “{note.trim()}”</Text>
          </View>
        ) : (
          <View style={styles.noteBox}>
            <Field
              label="Where are you? What happened?"
              value={note}
              onChangeText={(text) => {
                setNote(text);
                setError(null);
              }}
              placeholder="2nd floor, near the stairs. I hurt my ankle."
              multiline
              autoCorrect
              maxLength={200}
              error={error ?? undefined}
            />
            <Button title="Send the note" slim loading={sending} loadingTitle="Sending…" disabled={note.trim() === ''} onPress={send} />
          </View>
        ))}
      {help?.status !== 'helped' && (
        <>
          <View style={styles.share}>
            <View style={styles.flex}>
              <Text style={styles.shareTitle}>Share my location</Text>
              <Text style={styles.shareText}>
                {locationDenied ? 'Location is off for TCC NAV. Write where you are in the note.' : 'Only while the app is open, until you are helped'}
              </Text>
            </View>
            <View style={styles.toggle}>
              <Toggle value={sharing} onChange={shareLocation} label="Share my location" />
            </View>
          </View>
          <View style={styles.box}>
            <Text style={styles.stay}>Stay where you are if it is safe. Keep this app open.</Text>
          </View>
        </>
      )}
    </>
  );
}

/** On Home while an emergency goes on: what they answered, one press from the alert. */
export function AnsweredLine() {
  const { banner, answerOf, helpOf, reopenTakeover } = useAlerts();
  const answer = banner && showsPill(banner) ? answerOf(banner) : null;
  if (!banner || !answer) return null;
  const safe = answer === 'safe';
  return (
    <Pressable
      onPress={reopenTakeover}
      accessibilityRole="button"
      accessibilityHint="Opens the alert"
      style={({ pressed }) => [styles.line, { backgroundColor: safe ? colors.safeTint : colors.alarmTint }, pressed && styles.pressed]}>
      <Icon name={safe ? 'check' : 'other'} size={22} color={safe ? colors.safe : colors.alarm} strokeWidth={2.4} />
      <Text style={[styles.lineText, { color: safe ? colors.safe : colors.alarmDeep }]}>{safe ? 'You said you’re safe' : (helpOf(banner)?.label ?? 'You asked for help')}</Text>
    </Pressable>
  );
}

/** A plain underlined press on the red: "Dismiss", "More details". */
export function WhiteLink({ title, onPress, disabled, expanded }: { title: string; onPress: () => void; disabled?: boolean; expanded?: boolean }) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityState={expanded === undefined ? undefined : { expanded }}
      style={({ pressed }) => [styles.link, pressed && styles.pressed]}>
      <Text style={styles.linkText} maxFontSizeMultiplier={1.6}>
        {title}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  pressed: { opacity: 0.7 },
  tape: { flexDirection: 'row', overflow: 'hidden', backgroundColor: colors.hazard },
  stripe: { width: 16, transform: [{ skewX: '-40deg' }] },
  stamp: { alignSelf: 'flex-start', paddingHorizontal: 12, paddingVertical: 2, borderRadius: 8, backgroundColor: colors.hazard },
  stampText: { fontFamily: fonts.bold, fontSize: 20, lineHeight: 28, color: colors.drill },
  answer: { gap: 6 },
  said: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10, minHeight: 54, paddingHorizontal: space.md, borderRadius: 14 },
  saidText: { fontFamily: fonts.semibold, fontSize: 17, lineHeight: 23, color: colors.safe },
  error: { fontFamily: fonts.medium, fontSize: 15, lineHeight: 21 },
  errorOnRed: { color: colors.white },
  words: { gap: 4 },
  title: { fontFamily: fonts.bold, fontSize: 28, lineHeight: 34, letterSpacing: -0.5, color: colors.white },
  onRed: { ...type.body, color: colors.white },
  noteBox: { gap: 12, padding: space.md, borderRadius: 16, backgroundColor: colors.surface },
  share: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  shareTitle: { fontFamily: fonts.semibold, fontSize: 17, lineHeight: 23, color: colors.white },
  shareText: { ...type.small, color: colors.white },
  // The track is maroon when on; the white ring keeps it readable on the red.
  toggle: { padding: 2, borderRadius: 20, backgroundColor: colors.white },
  box: { paddingHorizontal: space.md, paddingVertical: 14, borderRadius: 16, backgroundColor: colors.alarmDeep },
  stay: { fontFamily: fonts.bold, fontSize: 17, lineHeight: 24, color: colors.white },
  line: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 48, paddingHorizontal: space.md, paddingVertical: 11, borderRadius: 14 },
  lineText: { flex: 1, fontFamily: fonts.semibold, fontSize: 17, lineHeight: 23 },
  link: { minHeight: 48, justifyContent: 'center', alignSelf: 'center' },
  linkText: { fontFamily: fonts.semibold, fontSize: 16, lineHeight: 22, color: colors.white, textDecorationLine: 'underline' },
});
