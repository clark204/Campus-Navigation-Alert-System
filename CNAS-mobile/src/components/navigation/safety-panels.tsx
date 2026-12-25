import type { ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { showsSafeButton } from '@/lib/alert-rules';
import { floorButton, formatDistance, formatMinutes, type NavigationSession, type Plan, type SessionView } from '@/lib/navigation/session';
import { useSession } from '@/lib/session';
import type { Alert } from '@/lib/types';
import { colors, fonts, radius, space, type } from '@/theme';
import { SafeButton } from '../alert-parts';
import { Button } from '../ui';

// The route to safety (/navigate?safety=1, from an alert): the walking screen in green, with only what an emergency needs.

const awayFrom = (alert: Alert | null) => (alert?.has_location && alert.location ? `Stay away from ${alert.location}` : null);

/** Before the walk starts by itself (the phone is still finding where it is): where to go, and what to stay away from. */
export function SafetyBanner({ alert, topInset }: { alert: Alert | null; topInset: number }) {
  const away = awayFrom(alert);
  return (
    <View style={[styles.banner, { paddingTop: topInset + 14 }]}>
      <Text style={styles.title} accessibilityRole="header" accessibilityLiveRegion="polite" maxFontSizeMultiplier={1.4}>
        Walk to the evacuation area
      </Text>
      {away ? <Text style={styles.away}>{away}</Text> : null}
    </View>
  );
}

/** "I'm safe" for someone signed in during an emergency; "I'm there" for a guest, or when nobody is asked. */
export function SafeOrThere({ alert, onDone }: { alert: Alert | null; onDone: () => void }) {
  const { user } = useSession();
  return user && alert && showsSafeButton(alert) ? (
    <SafeButton alert={alert} variant="green" onDone={onDone} />
  ) : (
    <Button title="I’m there" variant="green" onPress={onDone} />
  );
}

function Trip({ time, far, onClose }: { time: string; far: string; onClose: () => void }) {
  return (
    <View style={styles.trip}>
      <View style={styles.flex}>
        <Text style={styles.time}>{time}</Text>
        <Text style={[type.body, { color: colors.muted }]}>{far} to the evacuation area</Text>
      </View>
      <Button title="Close" variant="quiet" slim onPress={onClose} />
    </View>
  );
}

type PlanProps = { alert: Alert | null; plan: Plan | null; error: string | null; from: string; note: ReactNode; onFrom: () => void; onStart: () => void; onClose: () => void };

/** While the phone's position isn't known: the way from the gate, or from the place they say they are at. */
export function SafetyPlan({ alert, plan, error, from, note, onFrom, onStart, onClose }: PlanProps) {
  return (
    <>
      {plan ? <Trip time={formatMinutes(plan.route.length)} far={formatDistance(plan.route.length)} onClose={onClose} /> : null}
      {error ? <Text style={styles.error}>{error}</Text> : null}
      {note ? <Text style={type.small}>{note}</Text> : null}
      <View style={styles.buttons}>
        <Button title={`From ${from}`} variant="quiet" slim grow onPress={onFrom} />
        {plan && <Button title="Start" icon="go" slim grow onPress={onStart} />}
      </View>
      {plan ? <SafeOrThere alert={alert} onDone={onClose} /> : <Button title="Close" variant="quiet" onPress={onClose} />}
    </>
  );
}

/** While walking. */
export function SafetyWalk({ alert, view, session, onClose }: { alert: Alert | null; view: SessionView; session: NavigationSession; onClose: () => void }) {
  return (
    <>
      <Trip time={view.eta} far={view.remaining} onClose={onClose} />
      {view.waitingAt ? (
        <Button title={floorButton(view.waitingAt)} variant="gold" icon="stairs" onPress={() => session.confirmFloor()} />
      ) : view.manual ? (
        // Without GPS each press shows the next step.
        <Button title="Next step" variant="quiet" onPress={() => session.imHere()} />
      ) : null}
      <SafeOrThere alert={alert} onDone={onClose} />
    </>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  banner: { gap: 6, paddingHorizontal: space.lg, paddingBottom: 18, backgroundColor: colors.safe, borderBottomLeftRadius: radius.sheet, borderBottomRightRadius: radius.sheet },
  title: { fontFamily: fonts.semibold, fontSize: 26, lineHeight: 32, letterSpacing: -0.2, color: colors.white },
  away: { ...type.small, color: colors.white },
  trip: { flexDirection: 'row', alignItems: 'center', gap: 16 },
  time: { fontFamily: fonts.bold, fontSize: 28, lineHeight: 33, letterSpacing: -0.4, color: colors.safe, fontVariant: ['tabular-nums'] },
  buttons: { flexDirection: 'row', gap: 10 },
  error: { fontFamily: fonts.semibold, fontSize: 17, lineHeight: 24, color: colors.alarm },
});
