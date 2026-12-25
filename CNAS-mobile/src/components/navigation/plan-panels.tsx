import { useEffect, useMemo, useRef, useState, type ComponentRef, type ReactNode } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';

import type { Maneuver, Navigation, Place } from '@/lib/navigation/engine';
import { metersFrom, nearestPlaces, PLACE_KINDS, searchPlaces, type PlaceKind, type SearchResult } from '@/lib/navigation/places';
import { formatDistance, formatMinutes, type Plan } from '@/lib/navigation/session';
import { colors, floating, fonts, radius, space, type } from '@/theme';
import { Icon } from '../icon';
import { Chip, ChipSlide, Dots, Paper, Row } from '../pieces';
import { Button, IconButton, KEYBOARD_BEHAVIOR } from '../ui';
import { TurnIcon } from './turn-icon';

export type HereOption = { detail: string; onPick: () => void };

type FindProps = {
  navigation: Navigation;
  /** Where the distances are counted from. */
  from: Place | null;
  /** Choosing where the trip starts: My location first, and no buildings (a building has no single spot). */
  here?: HereOption;
  kind: PlaceKind | null;
  top: number;
  bottom: number;
  onPick: (result: SearchResult) => void;
  onBack: () => void;
  onScan: () => void;
  onOpenMap: () => void;
};

/** Find a place: type a room, office or gate, or press a kind. The whole page, over the map. */
export function FindPage({ navigation, from, here, kind: firstKind, top, bottom, onPick, onBack, onScan, onOpenMap }: FindProps) {
  const input = useRef<ComponentRef<typeof TextInput>>(null);
  const [query, setQuery] = useState('');
  const [kind, setKind] = useState<PlaceKind | null>(firstKind);
  const typed = query.trim() !== '';
  const meters = useMemo(() => (from ? metersFrom(navigation, from) : new Map<string, number>()), [navigation, from]);
  const nearest = useMemo(() => nearestPlaces(navigation, meters), [navigation, meters]);
  const found = (typed ? searchPlaces(navigation, query, 60) : nearest)
    .filter((result) => !here || result.destination.place !== undefined)
    .filter((result) => !kind || result.kind === kind);
  const ask = here ? 'Where do you start?' : 'Room, office or gate';

  return (
    <View style={[styles.find, { paddingTop: top }]}>
      <View style={styles.findBar}>
        <IconButton icon="back" label="Back" size={26} onPress={onBack} />
        <View style={styles.findField}>
          <TextInput
            ref={input}
            value={query}
            onChangeText={setQuery}
            // Coming from a kind chip, the list is what they want to see, not the keyboard.
            autoFocus={!firstKind}
            placeholder={ask}
            placeholderTextColor={colors.placeholder}
            style={styles.findInput}
            returnKeyType="search"
            autoCorrect={false}
            autoCapitalize="none"
            accessibilityLabel={ask}
          />
          {typed ? (
            <IconButton
              icon="close"
              label="Clear"
              size={22}
              onPress={() => {
                setQuery('');
                input.current?.focus();
              }}
            />
          ) : (
            <IconButton icon="qr" label="Scan the QR code on a room’s door" onPress={onScan} />
          )}
        </View>
      </View>
      <KeyboardAvoidingView style={styles.flex} behavior={KEYBOARD_BEHAVIOR}>
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={[styles.findList, { paddingBottom: space.xl + bottom }]}>
          <ChipSlide>
            <Chip title="All" on={kind === null} onPress={() => setKind(null)} />
            {PLACE_KINDS.map((item) => (
              <Chip key={item.value} title={item.title} on={kind === item.value} onPress={() => setKind(kind === item.value ? null : item.value)} />
            ))}
          </ChipSlide>
          {here && (
            <Paper>
              <Row
                first
                title="My location"
                detail={here.detail}
                icon={
                  <View style={styles.hereRing}>
                    <View style={styles.hereDot} />
                  </View>
                }
                onPress={here.onPick}
              />
            </Paper>
          )}
          {found.length > 0 ? (
            <>
              {!typed && from && <Text style={styles.nearest}>Nearest to {from.name} first</Text>}
              <Paper>
                {found.map((result, index) => (
                  <Row
                    key={result.key}
                    first={index === 0}
                    title={result.title}
                    detail={result.detail}
                    icon={PLACE_KINDS.find((item) => item.value === result.kind)?.icon ?? 'pin'}
                    onPress={() => onPick(result)}
                    end={meters.has(result.key) ? <Text style={styles.meters}>{formatDistance(meters.get(result.key)!)}</Text> : null}
                  />
                ))}
              </Paper>
            </>
          ) : (
            <View style={styles.none}>
              <View>
                <Text style={type.row}>No place found</Text>
                <Text style={[type.body, { color: colors.muted }]}>Check the spelling, or look for the building on the map.</Text>
              </View>
              <Button title="Open the map" icon="map" variant="quiet" onPress={onOpenMap} />
            </View>
          )}
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
}

const QR_LABEL = 'Scan the QR code on a room’s door';
const HINT_MS = 1800;

/** On top of the route: Back, where the trip starts (press to change it), and the QR scanner (a long press names it). */
export function FromCard({ label, detail, onBack, onPress, onScan }: { label: string; detail: string | null; onBack: () => void; onPress: () => void; onScan: () => void }) {
  const [hint, setHint] = useState(false);
  useEffect(() => {
    if (!hint) return;
    const timer = setTimeout(() => setHint(false), HINT_MS);
    return () => clearTimeout(timer);
  }, [hint]);
  return (
    <View>
      <View style={styles.from}>
        <IconButton icon="back" label="Back" size={25} onPress={onBack} />
        <Pressable
          onPress={onPress}
          accessibilityRole="button"
          accessibilityLabel={`From ${label}. Change where you start.`}
          style={({ pressed }) => [styles.fromPlace, pressed && styles.pressed]}>
          <Text style={styles.fromText} numberOfLines={1}>
            <Text style={styles.fromMuted}>From </Text>
            {label}
          </Text>
          {detail ? <Text style={type.small}>{detail}</Text> : null}
        </Pressable>
        <Pressable onPress={onScan} onLongPress={() => setHint(true)} accessibilityRole="button" accessibilityLabel={QR_LABEL} style={({ pressed }) => [styles.qr, pressed && styles.pressed]}>
          <Icon name="qr" size={24} color={colors.primary} strokeWidth={2} />
        </Pressable>
      </View>
      {hint && (
        <View style={styles.qrHint} pointerEvents="none" accessibilityLiveRegion="polite">
          <Text style={styles.qrHintText}>{QR_LABEL}</Text>
        </View>
      )}
    </View>
  );
}

/** "Beta: directions may be off…" (the web's /navigate note), while the admin has it on. */
function BetaNote({ text }: { text: string | null | undefined }) {
  if (!text) return null;
  return (
    <Text style={styles.beta}>
      <Text style={styles.betaStrong}>Beta. </Text>
      {text.replace(/^Beta:\s*/, '').replace(/^./, (letter) => letter.toUpperCase())}
    </Text>
  );
}

const FLIGHTS = ['', 'one floor', 'two floors', 'three floors', 'four floors'];

type RouteCardProps = {
  title: string;
  detail: string | null;
  plan: Plan | null;
  error: string | null;
  note: string | null;
  /** The most room the photos and steps under Start may take. */
  room: number;
  onStart: () => void;
  /** Signed in (portal) with a room as destination: the star that saves it (main.js renderSave). */
  save?: { saved: boolean; message: string | null; onToggle: () => void } | null;
  betaNote?: string | null;
  /** The 360° photos on the route (street view's RoutePhotoRow); nothing when the route has none. */
  photos?: ReactNode;
};

/** The route before Start: how long it takes, Start, then the photos and steps (main.js updatePlan). */
export function RouteCard({ title, detail, plan, error, note, room, onStart, save, betaNote, photos }: RouteCardProps) {
  const last = plan?.route.nodes.at(-1)?.floor ?? 1;
  const up = plan ? last - (plan.route.nodes[0]?.floor ?? 1) : 0;
  const stairs = up === 0 ? '' : `, ${up > 0 ? 'up' : 'down'} ${FLIGHTS[Math.abs(up)] ?? `${Math.abs(up)} floors`}`;
  return (
    <>
      <View style={styles.head}>
        <View style={styles.flex}>
          <Text style={type.heading} accessibilityRole="header" numberOfLines={2}>
            {title}
          </Text>
          {detail ? <Text style={type.small}>{detail}</Text> : null}
        </View>
        {save && (
          <Chip
            title={save.message ?? (save.saved ? 'Saved' : 'Save')}
            icon="star"
            on={save.saved}
            label={save.saved ? `Remove ${title} from saved places` : `Save ${title}`}
            onPress={save.onToggle}
          />
        )}
      </View>
      {error ? (
        <Text style={styles.error}>{error}</Text>
      ) : !plan ? (
        <ActivityIndicator color={colors.primary} style={styles.spinner} />
      ) : (
        <>
          <Text style={styles.time}>
            {formatMinutes(plan.route.length)}
            <Text style={styles.far}>{`  ${formatDistance(plan.route.length)}${stairs}`}</Text>
          </Text>
          <Button title="Start" icon="go" onPress={onStart} />
          <ScrollView style={{ maxHeight: room, flexGrow: 0 }} contentContainerStyle={styles.more} nestedScrollEnabled showsVerticalScrollIndicator={false}>
            {note ? <Text style={styles.note}>{note}</Text> : null}
            {photos}
            <Steps maneuvers={plan.maneuvers} />
            <BetaNote text={betaNote} />
          </ScrollView>
        </>
      )}
    </>
  );
}

/** The whole way as a list, joined by a dotted walkway. */
function Steps({ maneuvers }: { maneuvers: Maneuver[] }) {
  return (
    <View>
      {maneuvers.map((step, index) => {
        const next = maneuvers[index + 1];
        return (
          <View key={`${step.index}-${step.type}`} style={[styles.step, next && styles.stepGap]}>
            {next && (
              <View style={styles.stepDots}>
                <Dots vertical />
              </View>
            )}
            <TurnIcon maneuver={step} size={26} color={colors.primary} />
            <Text style={styles.stepText}>
              {step.text}
              {next ? <Text style={styles.stepMeters}>{`  ${formatDistance(next.legBefore)}`}</Text> : null}
            </Text>
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  pressed: { backgroundColor: colors.tint },
  find: { ...StyleSheet.absoluteFill, backgroundColor: colors.bg },
  findBar: { flexDirection: 'row', alignItems: 'center', paddingLeft: 4, paddingRight: space.lg, paddingVertical: 6 },
  findField: { flex: 1, flexDirection: 'row', alignItems: 'center', minHeight: 54, borderWidth: 1.5, borderColor: colors.inputBorder, borderRadius: radius.md, backgroundColor: colors.surface },
  findInput: { flex: 1, minHeight: 52, paddingLeft: 14, fontFamily: fonts.regular, fontSize: 17, color: colors.text },
  findList: { paddingHorizontal: space.lg, paddingTop: 6, gap: 14 },
  nearest: { fontFamily: fonts.semibold, fontSize: 15, lineHeight: 20, color: colors.muted, paddingHorizontal: 4 },
  meters: { fontFamily: fonts.regular, fontSize: 15, lineHeight: 21, color: colors.muted, fontVariant: ['tabular-nums'] },
  hereRing: { width: 24, height: 24, borderRadius: 12, backgroundColor: 'rgba(26,115,232,0.2)', alignItems: 'center', justifyContent: 'center' },
  hereDot: { width: 14, height: 14, borderRadius: 7, borderWidth: 2, borderColor: colors.white, backgroundColor: colors.blue },
  none: { gap: 12 },
  from: { flexDirection: 'row', alignItems: 'center', minHeight: 56, paddingHorizontal: 4, borderRadius: radius.lg, backgroundColor: colors.surface, ...floating },
  fromPlace: { flex: 1, minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 6, borderRadius: radius.sm },
  fromText: { flexShrink: 1, fontFamily: fonts.semibold, fontSize: 17, lineHeight: 24, color: colors.text },
  fromMuted: { fontFamily: fonts.regular, color: colors.muted },
  qr: { width: 48, height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center' },
  qrHint: { position: 'absolute', right: 0, top: 62, borderRadius: 9, paddingHorizontal: 10, paddingVertical: 6, backgroundColor: colors.primaryHover },
  qrHintText: { fontFamily: fonts.medium, fontSize: 14, lineHeight: 19, color: colors.white },
  head: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  time: { fontFamily: fonts.bold, fontSize: 30, lineHeight: 36, letterSpacing: -0.5, color: colors.safe, fontVariant: ['tabular-nums'] },
  far: { fontFamily: fonts.regular, fontSize: 17, letterSpacing: 0, color: colors.muted },
  more: { gap: 16, paddingBottom: 4 },
  spinner: { marginVertical: space.lg },
  error: { fontFamily: fonts.medium, fontSize: 17, lineHeight: 24, color: colors.error },
  note: { fontFamily: fonts.regular, fontSize: 15, lineHeight: 21, color: colors.warning },
  beta: { fontFamily: fonts.regular, fontSize: 15, lineHeight: 21, color: colors.muted },
  betaStrong: { fontFamily: fonts.semibold, color: colors.text },
  step: { flexDirection: 'row', gap: 14 },
  stepGap: { paddingBottom: 16 },
  stepDots: { position: 'absolute', left: 11, top: 29, bottom: 3 },
  stepText: { flex: 1, paddingTop: 2, fontFamily: fonts.regular, fontSize: 16, lineHeight: 23, color: colors.text },
  stepMeters: { color: colors.muted },
});
