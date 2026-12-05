import { Image } from 'expo-image';
import { useMemo } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import Animated, { FadeIn, FadeOut } from 'react-native-reanimated';

import type { PhotoPoint } from '@/lib/campus-map';
import { formatDistance, type Plan } from '@/lib/navigation/session';
import { createRouteGuide, type RouteGuide, type RouteSpot } from '@/lib/street-view';
import { colors, fonts, radius, space } from '@/theme';

import { Icon } from '../icon';
import { PhotoCachePage } from './photo-cache-page';
import type { CacheCommand } from './photo-sphere-shared';
import type { PhotoGuide } from './photo-viewer';
import { STREET_VIEW_BLUE } from './street-view-layer';

/**
 * The 360° photos on the route being previewed or walked (CNAS-web route-panoramas.js), worked out again for every new
 * route: a new plan comes with each reroute too.
 */
export function useRouteGuide(photos: PhotoPoint[], plan: Plan | null): RouteGuide {
  return useMemo(() => {
    const guide = createRouteGuide(photos);
    guide.setRoute(plan?.route ?? null, plan?.maneuvers ?? [], plan?.to.name);
    return guide;
  }, [photos, plan]);
}

/**
 * The viewer's guide on the route (the web's main.js routeGuide): which way each photo faces, what it says, the next
 * photo. The photo offered while walking shows the instruction being followed now.
 */
export function viewerGuide(guide: RouteGuide, offeredId: string | null, nowText: string | null): PhotoGuide {
  return (id) => {
    const spot = guide.spot(id);
    if (!spot) return null;
    const text = id === offeredId && nowText ? nowText : spot.text;
    return { bearing: spot.bearing, text, caption: spot.caption, nextId: guide.nextAfter(id)?.id ?? null };
  };
}

/** The route card's row of photos on the way; nothing when the route has none. */
export function RoutePhotoRow({ spots, onOpen }: { spots: RouteSpot[]; onOpen: (spot: RouteSpot) => void }) {
  if (!spots.length) return null;
  return (
    <View style={styles.row}>
      <Text style={styles.rowTitle}>See the way · {spots.length === 1 ? '1 photo' : `${spots.length} photos`}</Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.rowList}>
        {spots.map((spot) => (
          <Pressable
            key={spot.id}
            onPress={() => onOpen(spot)}
            accessibilityRole="button"
            accessibilityLabel={`360° photo: ${spot.point.name}, ${formatDistance(spot.along)} along the route`}
            style={({ pressed }) => [styles.photo, pressed && styles.pressed]}>
            <Image source={{ uri: spot.point.thumb }} style={styles.thumb} contentFit="cover" transition={150} accessibilityIgnoresInvertColors />
            <Text style={styles.photoName} numberOfLines={1}>
              {spot.point.name}
            </Text>
          </Pressable>
        ))}
      </ScrollView>
    </View>
  );
}

/** While walking, the photo coming up (from 30 m before it to 5 m past it): tap to look around there. */
export function SeeSpotButton({ spot, onPress }: { spot: RouteSpot; onPress: () => void }) {
  return (
    <Animated.View key={spot.id} entering={FadeIn.duration(200)} exiting={FadeOut.duration(150)} style={styles.seeBox}>
      <Pressable
        onPress={onPress}
        accessibilityRole="button"
        accessibilityLabel={`See this spot: 360° photo of ${spot.point.name}`}
        style={({ pressed }) => [styles.see, pressed && styles.pressed]}>
        <Image source={{ uri: spot.point.thumb }} style={styles.seeThumb} contentFit="cover" accessibilityIgnoresInvertColors />
        <View style={styles.seeTextBox}>
          <Text style={styles.seeTitle}>See this spot</Text>
          <Text style={styles.seeName} numberOfLines={1}>
            {spot.point.name}
          </Text>
        </View>
        <Icon name="chevron" size={18} color={STREET_VIEW_BLUE} strokeWidth={2.6} />
      </Pressable>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  row: { gap: 6 },
  rowTitle: { fontFamily: fonts.semibold, fontSize: 14, color: colors.muted },
  rowList: { gap: space.sm, paddingRight: space.sm },
  photo: { width: 96, gap: 3 },
  thumb: { width: 96, height: 48, borderRadius: radius.sm, backgroundColor: colors.border },
  photoName: { fontFamily: fonts.medium, fontSize: 12, color: colors.muted },
  pressed: { opacity: 0.8 },
  seeBox: { alignSelf: 'flex-start', marginTop: space.sm, marginHorizontal: space.md },
  see: {
    minHeight: 52,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    paddingLeft: 6,
    paddingRight: space.md,
    paddingVertical: 6,
    borderRadius: 26,
    backgroundColor: colors.surface,
    shadowColor: '#000',
    shadowOpacity: 0.16,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 },
    elevation: 5,
  },
  seeThumb: { width: 60, height: 40, borderRadius: 20, backgroundColor: colors.border },
  seeTextBox: { maxWidth: 200 },
  seeTitle: { fontFamily: fonts.semibold, fontSize: 15, color: STREET_VIEW_BLUE },
  seeName: { fontFamily: fonts.regular, fontSize: 13, color: colors.muted },
});

// A key that changes with the list of photos (a new route, a reroute), so each list is sent once.
function listKey(ids: string[]) {
  let hash = 0;
  for (const char of ids.join(',')) hash = (hash * 31 + char.charCodeAt(0)) | 0;
  return hash;
}

/**
 * Downloads the route's photos into this phone's photo cache as soon as there is a route, so "See the way" and "See
 * this spot" open at once: the website's photo page, hidden (photo-cache-page.tsx), which skips photos already kept
 * and downloads nothing on Data Saver. Shown only while the viewer is closed: the viewer downloads the way ahead itself.
 */
export function RoutePhotoDownload({ spots }: { spots: RouteSpot[] }) {
  const ids = spots.map((spot) => spot.id);
  const key = listKey(ids);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const command = useMemo<CacheCommand | null>(() => (ids.length ? { key, type: 'prefetch', ids } : null), [key]);
  if (!command) return null;
  return <PhotoCachePage command={command} />;
}
