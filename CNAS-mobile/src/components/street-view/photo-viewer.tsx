import { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import type { PhotoPoint } from '@/lib/campus-map';
import { colors, fonts, radius, space } from '@/theme';

import { Icon } from '../icon';
import { PhotoSphere, type SphereMessage, type SphereRequest, type SphereRoute } from './photo-sphere';

/** On a route: which way a photo faces, what it says, and the next photo on the route (null for photos off it). */
export type PhotoGuide = (id: string) => { bearing: number; text: string | null; caption: string | null; nextId: string | null } | null;

type Props = {
  /** The photo to open, facing `yaw` (a compass bearing); null keeps the viewer closed. */
  open: { id: string; yaw: number } | null;
  photos: PhotoPoint[];
  guide?: PhotoGuide;
  onClose: () => void;
};

/**
 * The full-screen 360° photo, over the map (navigation goes on underneath). The photo itself is the website's viewer
 * page (photo-sphere.tsx); the title, close button, directions and "Next spot" are the app's own. Android back closes
 * it.
 */
export function PhotoViewer({ open, photos, guide, onClose }: Props) {
  return (
    <Modal visible={open !== null} animationType="fade" onRequestClose={onClose} statusBarTranslucent navigationBarTranslucent>
      {open && <ViewerBody key={`${open.id}-${open.yaw}`} open={open} photos={photos} guide={guide} onClose={onClose} />}
    </Modal>
  );
}

type Status = 'loading' | 'shown' | 'failed';

// No answer from the page this long after it started loading (a script that never arrived, a captive portal): failed.
const READY_MS = 15000;
// The first photo still not showing this long after that (a very slow connection): failed, with Retry.
const SHOWN_MS = 60000;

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

function ViewerBody({ open, photos, guide, onClose }: Props & { open: { id: string; yaw: number } }) {
  const insets = useSafeAreaInsets();
  const byId = useMemo(() => new Map(photos.map((photo) => [photo.id, photo])), [photos]);
  const [currentId, setCurrentId] = useState(open.id);
  const [status, setStatus] = useState<Status>('loading');
  // A new WebView for each Retry, so a page that failed to load is loaded again.
  const [attempt, setAttempt] = useState(0);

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

  const received = (message: SphereMessage) => {
    if (message.type === 'ready') heard.current.ready = true;
    else if (message.type === 'shown') {
      heard.current.shown = true;
      setStatus('shown');
    } else if (message.type === 'failed') setStatus('failed');
    else if (message.type === 'node') setCurrentId(message.id);
  };

  const step = guide?.(currentId) ?? null;
  const nextId = step?.nextId ?? null;
  const goNext = () => {
    if (!nextId) return;
    setCurrentId(nextId);
    setRequest(requestFor(nextId, guide?.(nextId)?.bearing ?? 0, request.key + 1, false));
  };
  const retry = () => {
    setStatus('loading');
    setAttempt((n) => n + 1);
    setRequest(requestFor(currentId, step?.bearing ?? open.yaw, request.key + 1, true));
  };

  const name = byId.get(currentId)?.name ?? '';
  return (
    <View style={styles.screen}>
      <View style={styles.sphere}>
        <PhotoSphere key={attempt} request={request} route={route} routeKey={routeKey} onMessage={received} />
      </View>

      <View style={[styles.header, { paddingTop: insets.top + space.sm }]}>
        <View style={styles.titleBox}>
          <Text style={styles.kicker}>360° PHOTO</Text>
          <Text style={styles.title} numberOfLines={1} accessibilityRole="header">
            {name}
          </Text>
        </View>
        <Pressable onPress={onClose} accessibilityRole="button" accessibilityLabel="Close 360° photo" hitSlop={8} style={({ pressed }) => [styles.close, pressed && styles.pressed]}>
          <Icon name="close" size={22} color={colors.white} strokeWidth={2.4} />
        </Pressable>
      </View>

      {step && (step.text || step.caption) ? (
        <View style={[styles.guide, { top: insets.top + 76 }]} pointerEvents="none" accessibilityLiveRegion="polite">
          {step.text ? <Text style={styles.guideText}>{step.text}</Text> : null}
          {step.caption ? <Text style={styles.guideCaption}>{step.caption}</Text> : null}
        </View>
      ) : null}

      {status === 'loading' && (
        <View style={styles.center} pointerEvents="none">
          <ActivityIndicator size="large" color={colors.white} />
          <Text style={styles.centerText}>Loading photo…</Text>
        </View>
      )}
      {status === 'failed' && (
        <View style={styles.center}>
          <Text style={styles.centerText}>Couldn&apos;t load the photo. Check your connection.</Text>
          <Pressable onPress={retry} accessibilityRole="button" style={({ pressed }) => [styles.retry, pressed && styles.pressed]}>
            <Text style={styles.retryText}>Retry</Text>
          </Pressable>
        </View>
      )}

      <View style={[styles.footer, { paddingBottom: insets.bottom + space.md }]} pointerEvents="box-none">
        <Text style={styles.hint} numberOfLines={2}>
          {step ? 'The big arrow on the ground shows your route.' : 'Drag to look around. Tap an arrow on the ground to walk to the next photo.'}
        </Text>
        {nextId && status === 'shown' && (
          <Pressable onPress={goNext} accessibilityRole="button" accessibilityLabel="Next spot on your route" style={({ pressed }) => [styles.next, pressed && styles.pressed]}>
            <Text style={styles.nextText}>Next spot</Text>
            <Icon name="chevron" size={18} color={colors.text} strokeWidth={2.6} />
          </Pressable>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#0a0a0a' },
  sphere: { ...StyleSheet.absoluteFill },
  header: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    paddingHorizontal: space.md,
    paddingBottom: space.sm,
    backgroundColor: 'rgba(10,10,10,0.55)',
  },
  titleBox: { flex: 1, minWidth: 0 },
  kicker: { fontFamily: fonts.semibold, fontSize: 11, letterSpacing: 0.8, color: 'rgba(255,255,255,0.65)' },
  title: { fontFamily: fonts.semibold, fontSize: 17, lineHeight: 22, color: colors.white },
  close: { width: 48, height: 48, borderRadius: 24, backgroundColor: 'rgba(255,255,255,0.14)', alignItems: 'center', justifyContent: 'center' },
  pressed: { opacity: 0.75 },
  guide: { position: 'absolute', left: space.md, right: space.md, borderRadius: radius.md, backgroundColor: 'rgba(0,0,0,0.68)', paddingHorizontal: space.md, paddingVertical: 10, gap: 2 },
  guideText: { fontFamily: fonts.semibold, fontSize: 16, lineHeight: 21, color: colors.white },
  guideCaption: { fontFamily: fonts.regular, fontSize: 15, lineHeight: 20, color: 'rgba(255,255,255,0.88)' },
  center: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center', gap: space.md, padding: space.xl },
  centerText: { fontFamily: fonts.medium, fontSize: 16, lineHeight: 22, color: 'rgba(255,255,255,0.88)', textAlign: 'center' },
  retry: { minHeight: 48, minWidth: 120, borderRadius: 24, backgroundColor: colors.white, alignItems: 'center', justifyContent: 'center', paddingHorizontal: space.lg },
  retryText: { fontFamily: fonts.semibold, fontSize: 16, color: colors.text },
  footer: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    paddingHorizontal: space.md,
    paddingTop: space.sm,
    backgroundColor: 'rgba(10,10,10,0.45)',
  },
  hint: { flex: 1, fontFamily: fonts.regular, fontSize: 13, lineHeight: 18, color: 'rgba(255,255,255,0.7)' },
  next: { minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: 4, borderRadius: 24, backgroundColor: colors.white, paddingHorizontal: space.md + 2 },
  nextText: { fontFamily: fonts.semibold, fontSize: 16, color: colors.text },
});
