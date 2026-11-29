import { router } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Linking, Modal, Pressable, Share, StyleSheet, Text, View } from 'react-native';
import { useSharedValue } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import type { CampusMap, PhotoPoint } from '@/lib/campus-map';
import { SITE_URL } from '@/lib/config';
import { namedBuildings, prepareNavigation } from '@/lib/navigation/engine';
import { isAdmin } from '@/lib/roles';
import { useSession } from '@/lib/session';
import { buildCoverage, facingAlong, photoPlaceName, photoReportText, photoShareUrl, REPORT_TOPIC, takenLabel, viewCone } from '@/lib/street-view';
import { colors, fonts, radius, space } from '@/theme';

import { Icon, type IconName } from '../icon';
import { PhotoSphere, type SphereMessage, type SphereRequest, type SphereRoute } from './photo-sphere';
import { STREET_VIEW_BLUE } from './street-view-layer';
import { ViewerMap, type ViewerRoute } from './viewer-map';

export type { ViewerRoute } from './viewer-map';

/** On a route: which way a photo faces, what it says, and the next photo on the route (null for photos off it). */
export type PhotoGuide = (id: string) => { bearing: number; text: string | null; caption: string | null; nextId: string | null } | null;

type Props = {
  /** The photo to open, facing `yaw` (a compass bearing); null keeps the viewer closed. */
  open: { id: string; yaw: number } | null;
  map: CampusMap;
  guide?: PhotoGuide;
  /** While navigating: the route and destination pin on the viewer's map. */
  route?: ViewerRoute | null;
  onClose: () => void;
};

/**
 * The street view screen, like Google Maps' street view: the 360° photo on the top 55% (the website's viewer page,
 * photo-sphere.tsx), the campus map below it (viewer-map.tsx: lit walkways, the photo spot and a cone turning with
 * the photo, the route while navigating) and a small sheet with the place name, the date and Share. The photo has a
 * pill with the place and month, ⋮ (Share, Report a problem), ✕, and an expand button that gives it the whole screen.
 * Navigation goes on underneath. Android back closes the menu, else the viewer.
 */
export function PhotoViewer({ open, map, guide, route, onClose }: Props) {
  const [menuOpen, setMenuOpen] = useState(false);
  const close = () => {
    setMenuOpen(false);
    onClose();
  };
  const back = () => (menuOpen ? setMenuOpen(false) : close());
  return (
    <Modal visible={open !== null} animationType="fade" onRequestClose={back} statusBarTranslucent navigationBarTranslucent>
      {open && <ViewerBody key={`${open.id}-${open.yaw}`} open={open} map={map} guide={guide} route={route} onClose={close} menuOpen={menuOpen} setMenuOpen={setMenuOpen} />}
    </Modal>
  );
}

type Status = 'loading' | 'shown' | 'failed';

// No answer from the page this long after it started loading (a script that never arrived, a captive portal): failed.
const READY_MS = 15000;
// The first photo still not showing this long after that (a very slow connection): failed, with Retry.
const SHOWN_MS = 60000;
// The cone is redrawn when the view widens or narrows by this much (its turn needs no redraw).
const CONE_STEP = 5;

/** The route on the photos as the page needs it: each photo's arrow and the next photo, from the guide. */
function routeFor(photos: PhotoPoint[], guide: PhotoGuide | undefined): SphereRoute {
  const arrows: Record<string, number> = {};
  const next: Record<string, string> = {};
  for (const photo of photos) {
    const step = guide?.(photo.id);
    if (!step) continue;
    arrows[photo.id] = step.bearing;
    if (step.nextId) next[photo.id] = step.nextId;
  }
  return { arrows, next };
}

type BodyProps = Omit<Props, 'open'> & { open: { id: string; yaw: number }; menuOpen: boolean; setMenuOpen: (open: boolean) => void };

function ViewerBody({ open, map, guide, route: mapRoute, onClose, menuOpen, setMenuOpen }: BodyProps) {
  const insets = useSafeAreaInsets();
  const { user } = useSession();
  const photos = map.photos;
  // The name each photo goes by (the nearest building students know) and the month it was taken.
  const places = useMemo(() => {
    const named = namedBuildings(map.nav.buildings, map.nav.landmarks);
    return new Map(photos.map((photo, i) => [photo.id, { photo, place: photoPlaceName(photo, named, i), month: takenLabel(photo.taken) }]));
  }, [map, photos]);
  const coverage = useMemo(() => buildCoverage(prepareNavigation(map), photos), [map, photos]);
  const [currentId, setCurrentId] = useState(open.id);
  const [status, setStatus] = useState<Status>('loading');
  const [expanded, setExpanded] = useState(false);
  const [sheetOpen, setSheetOpen] = useState(true);
  const [note, setNote] = useState<string | null>(null);
  // A new WebView for each Retry, so a page that failed to load is loaded again.
  const [attempt, setAttempt] = useState(0);
  // Where the photo looks: the cone turns on the UI thread; its width only re-renders in steps.
  const coneBearing = useSharedValue(viewCone(open.yaw).bearing);
  const [coneWidth, setConeWidth] = useState(60);
  const lastYaw = useRef(open.yaw);

  // The route now: a reroute changes it while the viewer is open, and the page is told (routeKey).
  const route = routeFor(photos, guide);
  const routeKey = JSON.stringify(route);
  const requestFor = (id: string, yaw: number, key: number, restart: boolean): SphereRequest => ({ id, yaw, key, restart, ...route });
  const [request, setRequest] = useState<SphereRequest>(() => requestFor(open.id, open.yaw, 0, true));

  // Never a spinner forever: each load (and each Retry) must hear from the page in time.
  const heard = useRef({ ready: false, shown: false });
  useEffect(() => {
    heard.current = { ready: false, shown: false };
    const timers = [
      setTimeout(() => !heard.current.ready && setStatus('failed'), READY_MS),
      setTimeout(() => !heard.current.shown && setStatus('failed'), READY_MS + SHOWN_MS),
    ];
    return () => timers.forEach(clearTimeout);
  }, [attempt]);

  const noteTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => clearTimeout(noteTimer.current ?? undefined), []);
  const say = (text: string) => {
    setNote(text);
    clearTimeout(noteTimer.current ?? undefined);
    noteTimer.current = setTimeout(() => setNote(null), 2200);
  };

  const received = (message: SphereMessage) => {
    if (message.type === 'ready') heard.current.ready = true;
    else if (message.type === 'shown') {
      heard.current.shown = true;
      setStatus('shown');
    } else if (message.type === 'failed') setStatus('failed');
    else if (message.type === 'node') setCurrentId(message.id);
    else if (message.type === 'view') {
      const cone = viewCone(message.yaw, message.fov);
      lastYaw.current = cone.bearing;
      coneBearing.set(cone.bearing);
      const width = Math.round(cone.width / CONE_STEP) * CONE_STEP;
      setConeWidth((current) => (current === width ? current : width));
    }
  };

  const step = guide?.(currentId) ?? null;
  const nextId = step?.nextId ?? null;
  const moveTo = (id: string, yaw: number) => {
    setCurrentId(id);
    setRequest(requestFor(id, yaw, request.key + 1, false));
  };
  const goNext = () => nextId && moveTo(nextId, guide?.(nextId)?.bearing ?? 0);
  // A tap on a lit walkway on the map: on the route, facing the way it goes; else along the walkway, the way closer to
  // where the photo looks now.
  const pick = (photo: PhotoPoint) => moveTo(photo.id, guide?.(photo.id)?.bearing ?? facingAlong(coverage, photo.id, lastYaw.current));
  const retry = () => {
    setStatus('loading');
    setAttempt((n) => n + 1);
    setRequest(requestFor(currentId, step?.bearing ?? open.yaw, request.key + 1, true));
  };

  const current = places.get(currentId);
  const place = current?.place ?? '';
  const month = current?.month ?? null;

  const share = async () => {
    setMenuOpen(false);
    const url = photoShareUrl(SITE_URL, currentId, lastYaw.current);
    try {
      await Share.share({ title: `${place} · 360° photo`, message: url, url });
    } catch {
      say('Couldn’t share the link');
    }
  };
  // Help & contact with the message started: the portal's screen when signed in, the website's form for guests.
  // Admins manage the photos themselves, so they get no Report.
  const canReport = !isAdmin(user);
  const report = () => {
    setMenuOpen(false);
    const message = photoReportText(place, currentId);
    if (user) {
      onClose();
      router.push({ pathname: '/portal/help', params: { topic: REPORT_TOPIC, message } });
    } else {
      Linking.openURL(`${SITE_URL}/?${new URLSearchParams({ topic: REPORT_TOPIC, message })}#feedback`).catch(() => say('Couldn’t open the website'));
    }
  };

  const hint = step ? 'The big arrow on the ground shows your route.' : 'Drag the photo to look around. Tap a white arrow to walk, or a blue line on the map to jump there.';
  return (
    <View style={styles.screen}>
      <View style={[styles.photo, expanded && styles.photoFull]}>
        <PhotoSphere key={attempt} request={request} route={route} routeKey={routeKey} onMessage={received} />

        {status === 'loading' && (
          <View style={styles.center} pointerEvents="none">
            <ActivityIndicator size="large" color={colors.white} />
            <Text style={styles.centerText}>Loading photo…</Text>
          </View>
        )}
        {status === 'failed' && (
          <View style={[styles.center, styles.failed]}>
            <Text style={styles.centerText}>Couldn&apos;t load the photo. Check your connection.</Text>
            <Pressable onPress={retry} accessibilityRole="button" style={({ pressed }) => [styles.retry, pressed && styles.pressed]}>
              <Text style={styles.retryText}>Retry</Text>
            </Pressable>
          </View>
        )}

        <View style={[styles.top, { paddingTop: insets.top + space.sm }]} pointerEvents="box-none">
          <View style={styles.pill} accessibilityRole="header" accessibilityLabel={month ? `${place}, photo taken ${month}` : place}>
            <Text style={styles.pillName} numberOfLines={1}>
              {place}
            </Text>
            {month ? <Text style={styles.pillDate}>{month}</Text> : null}
          </View>
          <View style={styles.topButtons}>
            <RoundButton icon="more" label="More options" onPress={() => setMenuOpen(!menuOpen)} expanded={menuOpen} />
            <RoundButton icon="close" label="Close 360° photo" onPress={onClose} />
          </View>
        </View>

        {expanded && step && (step.text || step.caption) ? (
          <View style={[styles.guideFloat, { top: insets.top + 72 }]} pointerEvents="none" accessibilityLiveRegion="polite">
            {step.text ? <Text style={styles.guideFloatText}>{step.text}</Text> : null}
            {step.caption ? <Text style={styles.guideFloatCaption}>{step.caption}</Text> : null}
          </View>
        ) : null}

        {note && (
          <View style={styles.note} pointerEvents="none" accessibilityLiveRegion="polite">
            <Text style={styles.noteText}>{note}</Text>
          </View>
        )}

        {expanded && nextId && status === 'shown' && (
          <View style={[styles.nextFloat, { bottom: insets.bottom + space.md }]} pointerEvents="box-none">
            <NextButton onPress={goNext} light />
          </View>
        )}
        <View style={[styles.expand, { bottom: expanded ? insets.bottom + space.md : space.md }]}>
          <RoundButton
            icon={expanded ? 'shrink' : 'expand'}
            label={expanded ? 'Show the map again' : 'Show the photo full screen'}
            onPress={() => setExpanded(!expanded)}
            pressed={expanded}
          />
        </View>

        {menuOpen && (
          <>
            <Pressable style={StyleSheet.absoluteFill} onPress={() => setMenuOpen(false)} accessibilityLabel="Close the menu" />
            <View style={[styles.menu, { top: insets.top + space.sm + 52 }]} accessibilityRole="menu">
              <MenuItem icon="share" label="Share link to this spot" onPress={share} />
              {canReport && <MenuItem icon="flag" label="Report a problem with this photo" onPress={report} />}
            </View>
          </>
        )}
      </View>

      {!expanded && (
        <View style={styles.lower}>
          {current && <ViewerMap map={map} coverage={coverage} photo={current.photo} coneBearing={coneBearing} coneWidth={coneWidth} route={mapRoute} onPick={pick} />}
          <View style={[styles.sheet, { paddingBottom: insets.bottom + space.sm }]}>
            <Pressable
              onPress={() => setSheetOpen(!sheetOpen)}
              accessibilityRole="button"
              accessibilityLabel={sheetOpen ? 'Hide photo details' : 'Show photo details'}
              accessibilityState={{ expanded: sheetOpen }}
              hitSlop={8}
              style={styles.handleBox}>
              <View style={styles.handle} />
            </Pressable>
            <View style={styles.sheetRow}>
              <View style={styles.flex}>
                <Text style={styles.sheetName} numberOfLines={1}>
                  {place}
                </Text>
                {sheetOpen && month ? <Text style={styles.sheetDate}>Photo taken {month}</Text> : null}
              </View>
              <Pressable onPress={share} accessibilityRole="button" accessibilityLabel="Share link to this spot" hitSlop={4} style={({ pressed }) => [styles.shareButton, pressed && styles.pressed]}>
                <Icon name="share" size={20} color={STREET_VIEW_BLUE} strokeWidth={2.2} />
              </Pressable>
            </View>
            {sheetOpen && (
              <>
                {step && (step.text || step.caption) ? (
                  <View style={styles.guide} accessibilityLiveRegion="polite">
                    {step.text ? <Text style={styles.guideText}>{step.text}</Text> : null}
                    {step.caption ? <Text style={styles.guideCaption}>{step.caption}</Text> : null}
                  </View>
                ) : null}
                <View style={styles.sheetFoot}>
                  <Text style={styles.hint} numberOfLines={3}>
                    {hint}
                  </Text>
                  {nextId && status === 'shown' && <NextButton onPress={goNext} />}
                </View>
              </>
            )}
          </View>
        </View>
      )}
    </View>
  );
}

function RoundButton({ icon, label, onPress, expanded, pressed: on }: { icon: IconName; label: string; onPress: () => void; expanded?: boolean; pressed?: boolean }) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={expanded === undefined ? (on === undefined ? undefined : { selected: on }) : { expanded }}
      hitSlop={6}
      style={({ pressed }) => [styles.round, pressed && styles.pressed]}>
      <Icon name={icon} size={icon === 'more' ? 24 : 21} color={colors.white} strokeWidth={icon === 'more' ? 3.6 : 2.4} />
    </Pressable>
  );
}

function MenuItem({ icon, label, onPress }: { icon: IconName; label: string; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="menuitem" style={({ pressed }) => [styles.menuItem, pressed && styles.menuItemPressed]}>
      <Icon name={icon} size={20} color={colors.muted} strokeWidth={2.2} />
      <Text style={styles.menuText}>{label}</Text>
    </Pressable>
  );
}

function NextButton({ onPress, light = false }: { onPress: () => void; light?: boolean }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel="Next spot on your route" style={({ pressed }) => [styles.next, light && styles.nextLight, pressed && styles.pressed]}>
      <Text style={[styles.nextText, light && styles.nextTextLight]}>Next spot</Text>
      <Icon name="chevron" size={18} color={light ? colors.text : colors.white} strokeWidth={2.6} />
    </Pressable>
  );
}

const DARK = 'rgba(23,23,23,0.68)';

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#0a0a0a' },
  flex: { flex: 1, minWidth: 0 },
  photo: { flex: 55, overflow: 'hidden' },
  photoFull: { flex: 1 },
  lower: { flex: 45, backgroundColor: colors.surface },
  pressed: { opacity: 0.75 },
  top: { position: 'absolute', left: 0, right: 0, top: 0, flexDirection: 'row', alignItems: 'flex-start', gap: space.sm, paddingHorizontal: 12 },
  pill: { flexShrink: 1, minWidth: 0, borderRadius: 16, backgroundColor: DARK, paddingHorizontal: 14, paddingVertical: 8 },
  pillName: { fontFamily: fonts.semibold, fontSize: 16, lineHeight: 21, color: colors.white },
  pillDate: { fontFamily: fonts.regular, fontSize: 13, lineHeight: 17, color: 'rgba(255,255,255,0.75)' },
  topButtons: { marginLeft: 'auto', flexDirection: 'row', gap: space.sm },
  round: { width: 44, height: 44, borderRadius: 22, backgroundColor: DARK, alignItems: 'center', justifyContent: 'center' },
  expand: { position: 'absolute', right: 12 },
  menu: {
    position: 'absolute',
    right: 12,
    width: 270,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
    paddingVertical: 4,
    shadowColor: '#000',
    shadowOpacity: 0.25,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
    elevation: 10,
  },
  menuItem: { minHeight: 52, flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: space.md },
  menuItemPressed: { backgroundColor: colors.bg },
  menuText: { flex: 1, fontFamily: fonts.medium, fontSize: 16, lineHeight: 21, color: colors.text },
  guideFloat: { position: 'absolute', left: 12, right: 12, borderRadius: radius.md, backgroundColor: DARK, paddingHorizontal: space.md, paddingVertical: 10, gap: 2 },
  guideFloatText: { fontFamily: fonts.semibold, fontSize: 16, lineHeight: 21, color: colors.white },
  guideFloatCaption: { fontFamily: fonts.regular, fontSize: 15, lineHeight: 20, color: 'rgba(255,255,255,0.88)' },
  note: { position: 'absolute', bottom: 72, alignSelf: 'center', borderRadius: 18, backgroundColor: 'rgba(23,23,23,0.88)', paddingHorizontal: space.md, paddingVertical: 8 },
  noteText: { fontFamily: fonts.semibold, fontSize: 14, color: colors.white },
  nextFloat: { position: 'absolute', left: 0, right: 0, alignItems: 'center' },
  center: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center', gap: space.md, padding: space.xl },
  failed: { backgroundColor: '#0a0a0a' },
  centerText: { fontFamily: fonts.medium, fontSize: 16, lineHeight: 22, color: 'rgba(255,255,255,0.88)', textAlign: 'center' },
  retry: { minHeight: 48, minWidth: 120, borderRadius: 24, backgroundColor: colors.white, alignItems: 'center', justifyContent: 'center', paddingHorizontal: space.lg },
  retryText: { fontFamily: fonts.semibold, fontSize: 16, color: colors.text },
  sheet: {
    borderTopLeftRadius: radius.lg,
    borderTopRightRadius: radius.lg,
    marginTop: -radius.lg,
    backgroundColor: colors.surface,
    paddingHorizontal: space.md,
    shadowColor: '#000',
    shadowOpacity: 0.16,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: -3 },
    elevation: 10,
  },
  handleBox: { alignSelf: 'stretch', alignItems: 'center', paddingTop: 8, paddingBottom: 6 },
  handle: { width: 40, height: 4, borderRadius: 2, backgroundColor: colors.border },
  sheetRow: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  sheetName: { fontFamily: fonts.semibold, fontSize: 19, lineHeight: 25, color: colors.text },
  sheetDate: { fontFamily: fonts.regular, fontSize: 15, lineHeight: 20, color: colors.muted },
  shareButton: { width: 44, height: 44, borderRadius: 22, borderWidth: 1, borderColor: colors.border, alignItems: 'center', justifyContent: 'center' },
  guide: { marginTop: space.sm, borderRadius: radius.sm, backgroundColor: colors.bg, paddingHorizontal: 12, paddingVertical: 8, gap: 2 },
  guideText: { fontFamily: fonts.semibold, fontSize: 15, lineHeight: 20, color: colors.text },
  guideCaption: { fontFamily: fonts.regular, fontSize: 14, lineHeight: 19, color: colors.muted },
  sheetFoot: { flexDirection: 'row', alignItems: 'center', gap: space.md, marginTop: space.sm },
  hint: { flex: 1, fontFamily: fonts.regular, fontSize: 13, lineHeight: 18, color: colors.muted },
  next: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 4, borderRadius: 22, backgroundColor: colors.primary, paddingHorizontal: space.md },
  nextLight: { backgroundColor: colors.white, minHeight: 48, paddingHorizontal: space.md + 4 },
  nextText: { fontFamily: fonts.semibold, fontSize: 16, color: colors.white },
  nextTextLight: { color: colors.text },
});
