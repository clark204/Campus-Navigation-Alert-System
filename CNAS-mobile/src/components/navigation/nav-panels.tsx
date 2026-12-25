import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, { useAnimatedStyle, type SharedValue } from 'react-native-reanimated';
import Svg, { Path } from 'react-native-svg';

import { HEADING_FORCES, ordinal } from '@/lib/navigation/engine';
import { floorButton, type NavigationSession, type SessionView } from '@/lib/navigation/session';
import { colors, floating, fonts, radius, space, type } from '@/theme';
import { Icon } from '../icon';
import { RoundButton } from '../pieces';
import { Button } from '../ui';
import { TurnIcon } from './turn-icon';

/** The instruction at the top: what to do next and how far, readable in sunlight, and what comes after. `safe`: green, the route to safety. */
export function InstructionBanner({ view, topInset, safe }: { view: SessionView; topInset: number; safe?: boolean }) {
  // For the first meters after the start or a turn: the building to face.
  const then = view.facing.face ?? (view.after ? `Then ${view.after.replace(/^[A-Z](?=[a-z])/, (letter) => letter.toLowerCase())}` : null);
  return (
    <View style={[styles.banner, safe && { backgroundColor: colors.safe }, { paddingTop: topInset + 12 }]}>
      <View style={styles.turn}>
        <TurnIcon maneuver={view.next} size={54} color={colors.amber} />
        <Text style={styles.distance}>{view.distance}</Text>
      </View>
      <View style={styles.words}>
        <Text style={styles.instruction} accessibilityLiveRegion="polite" accessibilityRole="header" maxFontSizeMultiplier={1.3}>
          {view.next.text}
        </Text>
        {then ? (
          <Text style={[styles.then, safe && { color: colors.white }]} numberOfLines={2}>
            {then}
          </Text>
        ) : null}
      </View>
    </View>
  );
}

/** Wrong way, rerouting, and why the dot can't follow (manual mode), under the banner. */
export function NavNotes({ view }: { view: SessionView }) {
  return (
    <View style={styles.notes} pointerEvents="none">
      {(view.wrongWay || view.facing.turnAround) && (
        <View style={[styles.noteBar, styles.wrong]} accessibilityLiveRegion="assertive">
          <Icon name="back" size={20} color={colors.white} strokeWidth={2.6} />
          <Text style={styles.wrongText}>{view.wrongWay ? 'You’re going the wrong way. Turn around.' : 'Turn around. Your route is behind you.'}</Text>
        </View>
      )}
      {view.rerouteNote && (
        <View style={[styles.noteBar, styles.reroute]} accessibilityLiveRegion="polite">
          <Text style={styles.rerouteText}>{view.rerouteNote}</Text>
        </View>
      )}
      {view.note && (
        <View style={[styles.noteBar, styles.manual]}>
          <Text style={styles.manualText}>{view.note}</Text>
        </View>
      )}
      {view.floor > 1 && (
        <View style={styles.floor}>
          <Text style={styles.floorText}>{ordinal(view.floor)} floor</Text>
        </View>
      )}
    </View>
  );
}

/** "Which way am I facing?" is on: the next tap on a building sets the heading. */
export function PickHint({ onCancel }: { onCancel: () => void }) {
  return (
    <View style={styles.pickHint} accessibilityLiveRegion="polite">
      <Text style={styles.pickHintText}>Tap the building in front of you</Text>
      <Pressable onPress={onCancel} accessibilityRole="button" hitSlop={8} style={({ pressed }) => [styles.pickCancel, pressed && styles.pressed]}>
        <Text style={styles.pickCancelText}>Cancel</Text>
      </Pressable>
    </View>
  );
}

/** A compass needle showing where north is on the (maybe turned) map. What a press does is the screen's: `label`. */
export function CompassButton({ rotation, label, onPress }: { rotation: SharedValue<number>; label: string; onPress: () => void }) {
  // The map's turn is north's direction on screen.
  const style = useAnimatedStyle(() => ({ transform: [{ rotate: `${rotation.get()}deg` }] }));
  return (
    <RoundButton label={label} onPress={onPress}>
      <Animated.View style={style}>
        <Svg width={26} height={26} viewBox="0 0 26 26">
          <Path d="M13 2 17.5 13h-9z" fill={colors.alarm} />
          <Path d="M13 24 8.5 13h9z" fill="#B9B2AB" />
        </Svg>
      </Animated.View>
    </RoundButton>
  );
}

/** What is in front of the person and where the destination is, or how to say which way they face. */
function FacingRow({ view, picking, onPick }: { view: SessionView; picking: boolean; onPick: () => void }) {
  const { ahead, side, unknown } = view.facing;
  const text = ahead ? `In front of you: ${ahead.label}` : unknown ? 'Walk a few steps, or say what is in front of you.' : side;
  return (
    <View style={styles.facing}>
      <View style={styles.words} accessibilityLiveRegion="polite">
        {text ? <Text style={styles.facingText}>{text}</Text> : null}
        {ahead && side ? <Text style={type.small}>{side}</Text> : null}
      </View>
      <Pressable
        onPress={onPick}
        accessibilityRole="button"
        accessibilityLabel="Which way am I facing?"
        accessibilityState={{ selected: picking }}
        style={({ pressed }) => [styles.pick, picking && styles.pickOn, pressed && styles.pressed]}>
        <Icon name="eye" size={20} color={picking ? colors.white : colors.primary} strokeWidth={2} />
        <Text style={[styles.pickText, picking && { color: colors.white }]}>Which way?</Text>
      </Pressable>
    </View>
  );
}

type BottomProps = { view: SessionView; session: NavigationSession; onEnd: () => void; picking: boolean; onPick: () => void };

/** Time and distance left, where this leg leads, what is in front, and the one button that fits the moment. */
export function NavBottom({ view, session, onEnd, picking, onPick }: BottomProps) {
  const stairs = view.waitingAt;
  return (
    <>
      <View style={styles.trip}>
        <View style={styles.words}>
          <Text style={styles.eta}>{view.eta}</Text>
          <Text style={[type.body, { color: colors.muted }]} numberOfLines={2}>
            {[view.remaining, view.legLabel.replace(' · ', ', ')].filter(Boolean).join(' ')}
          </Text>
        </View>
        <Pressable onPress={onEnd} accessibilityRole="button" accessibilityLabel="End navigation" style={({ pressed }) => [styles.end, pressed && styles.endPressed]}>
          <Text style={styles.endText}>End</Text>
        </Pressable>
      </View>
      {!stairs && <FacingRow view={view} picking={picking} onPick={onPick} />}
      {stairs ? (
        <Button title={floorButton(stairs)} variant="gold" icon="stairs" onPress={() => session.confirmFloor()} />
      ) : (
        // Without GPS each press shows the next step; with it, the dot moves up to the instruction shown.
        <Button title={view.manual ? 'Next' : 'I’m here'} onPress={() => session.imHere()} />
      )}
    </>
  );
}

/** Development builds only: the web's ?debug=1 rows and the fake GPS walk, for testing away from campus. */
export function DebugPanel({ view, session }: { view: SessionView; session: NavigationSession }) {
  const [open, setOpen] = useState(false);
  const d = view.debug;
  if (!open) {
    return (
      <Pressable onPress={() => setOpen(true)} style={styles.debugToggle} accessibilityRole="button" accessibilityLabel="Show the debug panel">
        <Text style={styles.debugToggleText}>debug</Text>
      </Pressable>
    );
  }
  const rows = [
    ['location', d.location],
    ['accuracy', d.accuracy === null ? '-' : `${Math.round(d.accuracy)} m (best ${d.best === null ? '-' : Math.round(d.best)} m, limit 25)`],
    ['gps', d.gps ? `${d.gps.used ? 'used' : d.gps.reason || 'not used'}${d.gps.speed !== null ? `, ${d.gps.speed.toFixed(1)} m/s` : ', no speed'}` : '-'],
    ['heading', view.heading.value === null ? 'unknown' : `${Math.round(view.heading.value)}° (${view.heading.source})`],
    ['compass', d.compass],
    ['in front', d.ahead],
    ['dot from', d.source],
    ['off route', `${d.offRoute.toFixed(1)} m (limit 10), ${d.offRouteStreak} fixes, ${d.reroutes} reroutes`],
    ['steps', `${d.steps}${d.stepSensor ? '' : ' (no sensor yet)'}`],
  ];
  return (
    <View style={styles.debug}>
      {rows.map(([key, value]) => (
        <Text key={key} style={styles.debugRow}>
          <Text style={styles.debugKey}>{key}: </Text>
          {value}
        </Text>
      ))}
      <View style={styles.debugButtons}>
        <DebugButton label={d.simulating ? 'Real GPS' : 'Simulate'} onPress={() => session.setSimulating(!d.simulating)} />
        {d.simulating && <DebugButton label="Walk route" onPress={() => session.simulateWalk()} />}
        {d.simulating && <DebugButton label="Walk off" onPress={() => session.simulateWalkOff()} />}
        <DebugButton label="+1 step" onPress={() => session.applyStep()} />
        {/* Check the walk with and without a compass: force one heading source, or fake a compass. */}
        <DebugButton
          label={`heading: ${d.force}`}
          onPress={() => session.setHeadingForce(HEADING_FORCES[(HEADING_FORCES.indexOf(d.force) + 1) % HEADING_FORCES.length])}
        />
        <DebugButton label={d.fakeCompass ? 'Fake compass: on' : 'Fake compass: off'} onPress={() => session.setFakeCompass(!d.fakeCompass)} />
        <DebugButton label="Hide" onPress={() => setOpen(false)} />
      </View>
    </View>
  );
}

function DebugButton({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} style={styles.debugButton} accessibilityRole="button">
      <Text style={styles.debugButtonText}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  words: { flex: 1, minWidth: 0 },
  pressed: { opacity: 0.8 },
  banner: { flexDirection: 'row', alignItems: 'flex-start', gap: 18, paddingHorizontal: space.lg, paddingBottom: 14, backgroundColor: colors.primary, borderBottomLeftRadius: radius.sheet, borderBottomRightRadius: radius.sheet },
  turn: { minWidth: 56 },
  distance: { fontFamily: fonts.bold, fontSize: 32, lineHeight: 38, letterSpacing: -0.6, color: colors.amber, fontVariant: ['tabular-nums'] },
  instruction: { paddingTop: 4, fontFamily: fonts.semibold, fontSize: 25, lineHeight: 30, letterSpacing: -0.2, color: colors.white },
  then: { marginTop: 8, fontFamily: fonts.regular, fontSize: 15, lineHeight: 21, color: '#EBD6DA' },
  notes: { paddingHorizontal: 14, paddingTop: 10, gap: 10, alignItems: 'flex-start' },
  noteBar: { flexDirection: 'row', alignItems: 'center', gap: 10, borderRadius: radius.md, paddingHorizontal: 16, paddingVertical: 11, alignSelf: 'stretch' },
  wrong: { backgroundColor: colors.alarm },
  wrongText: { flex: 1, fontFamily: fonts.semibold, fontSize: 17, lineHeight: 23, color: colors.white },
  reroute: { alignSelf: 'center', backgroundColor: colors.primaryHover, borderRadius: 24 },
  rerouteText: { fontFamily: fonts.semibold, fontSize: 15, lineHeight: 21, color: colors.white },
  manual: { backgroundColor: colors.lit },
  manualText: { flex: 1, fontFamily: fonts.regular, fontSize: 15, lineHeight: 21, color: '#3A2A05' },
  floor: { alignSelf: 'flex-end', borderRadius: 24, paddingHorizontal: 14, paddingVertical: 8, backgroundColor: colors.amber },
  floorText: { fontFamily: fonts.semibold, fontSize: 16, lineHeight: 21, color: colors.onAmber },
  pickHint: { alignSelf: 'center', flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 10, paddingLeft: 18, paddingRight: 4, borderRadius: 26, backgroundColor: colors.primary, ...floating },
  pickHintText: { fontFamily: fonts.semibold, fontSize: 16, lineHeight: 22, color: colors.white },
  pickCancel: { minHeight: 48, paddingHorizontal: 14, justifyContent: 'center' },
  pickCancelText: { fontFamily: fonts.semibold, fontSize: 16, lineHeight: 22, color: colors.amber },
  facing: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  facingText: { fontFamily: fonts.medium, fontSize: 16, lineHeight: 22, color: colors.text },
  pick: { flexDirection: 'row', alignItems: 'center', gap: 7, minHeight: 48, paddingHorizontal: 14, borderRadius: 24, borderWidth: 1.5, borderColor: colors.border, backgroundColor: colors.surface },
  pickOn: { borderColor: colors.primary, backgroundColor: colors.primary },
  pickText: { fontFamily: fonts.semibold, fontSize: 15, lineHeight: 20, color: colors.primary },
  trip: { flexDirection: 'row', alignItems: 'center', gap: 16 },
  eta: { fontFamily: fonts.bold, fontSize: 28, lineHeight: 33, letterSpacing: -0.4, color: colors.safe, fontVariant: ['tabular-nums'] },
  end: { minHeight: 48, justifyContent: 'center', paddingHorizontal: 20, borderRadius: radius.md, borderWidth: 1.5, borderColor: colors.border, backgroundColor: colors.surface },
  endPressed: { backgroundColor: colors.errorTint },
  endText: { fontFamily: fonts.semibold, fontSize: 16, lineHeight: 22, color: colors.alarm },
  debugToggle: { position: 'absolute', left: space.sm, bottom: 0, paddingHorizontal: 8, paddingVertical: 4, borderRadius: 6, backgroundColor: 'rgba(0,0,0,0.55)' },
  debugToggleText: { fontFamily: fonts.medium, fontSize: 12, color: colors.white },
  debug: { position: 'absolute', left: space.sm, right: space.sm, bottom: 0, padding: space.sm, borderRadius: radius.sm, backgroundColor: 'rgba(0,0,0,0.78)', gap: 2 },
  debugRow: { fontFamily: fonts.regular, fontSize: 12, color: colors.white },
  debugKey: { fontFamily: fonts.semibold, color: colors.secondary },
  debugButtons: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 4 },
  debugButton: { paddingHorizontal: 10, paddingVertical: 6, borderRadius: 6, backgroundColor: colors.secondary },
  debugButtonText: { fontFamily: fonts.semibold, fontSize: 13, color: colors.primary },
});
