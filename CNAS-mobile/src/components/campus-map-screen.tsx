import { router } from 'expo-router';
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { ActivityIndicator, BackHandler, Pressable, ScrollView, StyleSheet, Text, View, type LayoutChangeEvent } from 'react-native';
import Animated, { FadeIn, FadeOut, useSharedValue } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Circle } from 'react-native-svg';

import { useAlerts } from '@/lib/alerts';
import { incidentPoint, useCampusMap, type CampusMap } from '@/lib/campus-map';
import { buildingAt, namedBuildings, ordinal, prepareNavigation, type Fix } from '@/lib/navigation/engine';
import { watchLocation } from '@/lib/navigation/location';
import { PLACE_KINDS, quickPlaces, roomsIn } from '@/lib/navigation/places';
import { checkHere } from '@/lib/navigation/session';
import { placesStore } from '@/lib/portal-data';
import { isAdmin } from '@/lib/roles';
import { useSession } from '@/lib/session';
import { buildCoverage, coverageLines, facingAlong, photoAtTap, streetViewAvailable } from '@/lib/street-view';
import { colors, floating, fonts, space, type } from '@/theme';
import { Icon } from './icon';
import { sheetSurface } from './navigation/collapsible-sheet';
import { DangerSpot, UserDot } from './navigation/map-layers';
import { CompassButton } from './navigation/nav-panels';
import { TALL_BEARING } from './navigation/navigate-screen';
import { Chip, ChipSlide, GoButton, Paper, RoundButton, Sides } from './pieces';
import { PhotoViewer } from './street-view/photo-viewer';
import { STREET_VIEW_BLUE, StreetViewLayer } from './street-view/street-view-layer';
import { Button, IconButton } from './ui';
import { useMapFrame, ZoomableMap, type CameraTarget } from './zoomable-map';

// Space the search and chips, and the card at the bottom take before they are measured.
const TOP_SPACE = 130;
const CARD_SPACE = 130;
const NOTE_MS = 2500;
// How much of the campus shows around a building that is picked: its outline, this many times bigger.
const AROUND = 1.9;
const CARD_SHARE = 0.55;

/**
 * The Map tab, for guests, the portal and the admin alike: the real campus map, flat, turned to fill a tall phone.
 * Search and the kinds open the finder of app/navigate.tsx; a tap on a building lists its rooms by floor, each with
 * Go; the blue button lights the walkways that have 360° photos. The compass turns north up.
 */
export function CampusMapScreen() {
  const { map, loading, retry } = useCampusMap();
  const [size, setSize] = useState<{ width: number; height: number } | null>(null);

  const onLayout = (event: LayoutChangeEvent) => {
    const { width, height } = event.nativeEvent.layout;
    setSize((current) => (current?.width === width && current?.height === height ? current : { width, height }));
  };

  return (
    <View style={styles.screen} onLayout={onLayout}>
      {map && size ? (
        <BrowseMap map={map} width={size.width} height={size.height} />
      ) : (
        <View style={styles.empty}>
          {loading ? (
            <ActivityIndicator color={colors.primary} size="large" />
          ) : (
            <>
              <Text style={[type.body, styles.center]}>The map hasn’t loaded yet. Check your internet connection.</Text>
              <Button title="Try again" variant="quiet" onPress={retry} />
            </>
          )}
        </View>
      )}
    </View>
  );
}

const go = (to: string) => router.push({ pathname: '/navigate', params: { to } });

function BrowseMap({ map, width, height }: { map: CampusMap; width: number; height: number }) {
  const insets = useSafeAreaInsets();
  const topInset = insets.top;
  const { banner } = useAlerts();
  const { user } = useSession();
  const frame = useMapFrame(map, width, height, topInset + TOP_SPACE, CARD_SPACE);
  const navigation = useMemo(() => prepareNavigation(map), [map]);
  const named = useMemo(() => namedBuildings(map.nav.buildings, map.nav.landmarks), [map]);

  // Saved places when there are any, else rooms many people look for.
  const canSave = user !== null && !isAdmin(user);
  const saved = useSyncExternalStore(placesStore.subscribe, placesStore.get).data?.saved;
  useEffect(() => {
    if (canSave) placesStore.load();
  }, [canSave]);
  const starred = canSave ? (saved ?? []).flatMap((place) => navigation.placeById.get(place.code) ?? []) : [];
  const chips = starred.length > 0 ? starred : quickPlaces(navigation);

  // ---------- What the bottom card shows
  const [picked, setPicked] = useState<string | null>(null);
  const [streetView, setStreetView] = useState(false);
  const [topHeight, setTopHeight] = useState(topInset + TOP_SPACE);
  const [cardHeight, setCardHeight] = useState(CARD_SPACE);
  const building = named.find((item) => item.id === picked) ?? null;

  // The phone's Back closes a building or street view first.
  const opened = building !== null || streetView;
  useEffect(() => {
    if (!opened) return;
    const listener = BackHandler.addEventListener('hardwareBackPress', () => {
      setPicked(null);
      setStreetView(false);
      return true;
    });
    return () => listener.remove();
  }, [opened]);

  const [note, setNote] = useState<string | null>(null);
  const noteTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => clearTimeout(noteTimer.current ?? undefined), []);
  const say = (text: string) => {
    setNote(text);
    clearTimeout(noteTimer.current ?? undefined);
    noteTimer.current = setTimeout(() => setNote(null), NOTE_MS);
  };

  // ---------- Where am I: the phone is asked only when the button is pressed.
  const [locating, setLocating] = useState(false);
  const [fix, setFix] = useState<Fix | null>(null);
  const [centered, setCentered] = useState(0);
  const waiting = useRef(false);
  useEffect(() => {
    if (!locating) return;
    let stop = () => {};
    let cancelled = false;
    watchLocation(
      (next) => {
        setFix(next);
        const check = checkHere(navigation, next);
        if (!waiting.current || (!check.ok && check.reason !== 'far')) return;
        waiting.current = false;
        if (check.ok) setCentered((n) => n + 1);
        else say('You don’t seem to be on campus');
      },
      () => {},
    ).then((result) => {
      if (cancelled) return result.stop();
      stop = result.stop;
      if (result.status === 'on') return;
      waiting.current = false;
      setLocating(false);
      say(result.status === 'denied' ? 'Allow location for TCC NAV in your phone’s settings' : 'Turn on your phone’s location first');
    });
    return () => {
      cancelled = true;
      stop();
    };
  }, [locating, navigation]);
  const here = checkHere(navigation, fix);
  const locate = () => {
    if (here.ok) {
      setCentered((n) => n + 1);
      return;
    }
    waiting.current = true;
    setLocating(true);
    say('Finding where you are…');
  };

  // ---------- Street view (CNAS-web navigation/street-view.js): only the walkways between photos people can see light
  // up; a tap on one opens the nearest photo. Worked out once per map; the browse map shows the ground floor only.
  const street = useMemo(() => {
    if (!streetViewAvailable(map.photos)) return null;
    const coverage = buildCoverage(navigation, map.photos);
    return { coverage, lines: coverageLines(coverage, 1) };
  }, [map, navigation]);
  const [photo, setPhoto] = useState<{ id: string; yaw: number } | null>(null);
  const showStreetView = streetView && street !== null;

  // ---------- Camera
  const [northUp, setNorthUp] = useState(false);
  const rotation = useSharedValue(0);
  const bearing = northUp ? 0 : TALL_BEARING;
  const campus = useMemo(() => map.buildings.filter((item) => item.type === 'campus').flatMap((item) => item.ring), [map]);
  const everything = campus.length > 0 ? campus : map.buildings.flatMap((item) => item.ring);

  if (!frame) return null;
  const incident = incidentPoint(map, frame.projection, banner);

  let camera: CameraTarget = { key: `all-${bearing}-${topHeight}-${showStreetView}`, fit: everything, bearing };
  if (building) {
    const [cx, cy] = building.center;
    const around = building.ring.map(([x, y]): [number, number] => [cx + (x - cx) * AROUND, cy + (y - cy) * AROUND]);
    camera = { key: `building-${building.id}-${bearing}-${cardHeight}`, fit: around, bearing };
  } else if (centered > 0 && here.ok) camera = { key: `here-${centered}-${bearing}`, center: here.coord, pixelsPerMeter: 6, bearing };

  const tap = (position: [number, number], metersPerPixel: number) => {
    if (showStreetView) {
      const hit = photoAtTap(street.coverage, position, metersPerPixel);
      if (hit) setPhoto({ id: hit.id, yaw: facingAlong(street.coverage, hit.id, bearing) });
      else say('No photo here');
      return;
    }
    setCentered(0);
    setPicked(buildingAt(named, position, { toleranceMeters: Math.min(6, metersPerPixel * 12) })?.id ?? null);
  };

  return (
    <>
      <ZoomableMap
        map={map}
        frame={frame}
        camera={camera}
        viewport={{ top: topHeight, bottom: cardHeight }}
        lit={building?.id ?? null}
        rotatable
        rotation={rotation}
        onTap={tap}
        overlay={
          <>
            {incident?.radius ? (
              <Svg style={StyleSheet.absoluteFill} width={width} height={height} viewBox={frame.viewBox.join(' ')} pointerEvents="none">
                <Circle cx={incident.x} cy={incident.y} r={incident.radius} fill={colors.alarm} fillOpacity={0.18} stroke={colors.alarm} strokeWidth={0.8} />
              </Svg>
            ) : null}
            {showStreetView && <StreetViewLayer frame={frame} lines={street.lines} />}
          </>
        }>
        {incident && <DangerSpot frame={frame} coord={frame.projection.unproject([incident.x, incident.y])} />}
        {here.ok && <UserDot frame={frame} coord={here.coord} heading={null} />}
      </ZoomableMap>

      <View style={[styles.top, { paddingTop: topInset + 8 }]} pointerEvents="box-none" onLayout={(event) => setTopHeight(event.nativeEvent.layout.height)}>
        <View style={styles.search}>
          <Pressable
            onPress={() => router.push('/navigate')}
            accessibilityRole="button"
            accessibilityLabel="Where are you going? Find a room, office or gate and get walking directions"
            style={({ pressed }) => [styles.searchText, pressed && styles.pressed]}>
            <Icon name="search" size={22} color={colors.primary} strokeWidth={2.2} />
            <Text style={styles.searchWords} numberOfLines={1}>
              Where are you going?
            </Text>
          </Pressable>
          <IconButton icon="qr" label="Scan a TCC NAV QR code" onPress={() => router.push({ pathname: '/navigate', params: { scan: '1' } })} />
        </View>
        {!building && !showStreetView && (
          <ChipSlide edge={14}>
            {PLACE_KINDS.map((item) => (
              <Chip key={item.value} raised title={item.title} icon={item.icon} label={`Show ${item.title}`} onPress={() => router.push({ pathname: '/navigate', params: { kind: item.value } })} />
            ))}
          </ChipSlide>
        )}
        {note && (
          <Animated.View entering={FadeIn.duration(180)} exiting={FadeOut.duration(150)} style={styles.note} pointerEvents="none" accessibilityLiveRegion="polite">
            <Text style={styles.noteText}>{note}</Text>
          </Animated.View>
        )}
      </View>

      <View style={[styles.side, { bottom: cardHeight + 14 }]} pointerEvents="box-none">
        {street && (
          <RoundButton
            icon="sphere"
            label="360° photos of the walkways"
            color={STREET_VIEW_BLUE}
            on={showStreetView}
            onPress={() => {
              setPicked(null);
              setStreetView((on) => !on);
            }}
          />
        )}
        <CompassButton rotation={rotation} label={northUp ? 'Turn the map to fill the screen' : 'Turn north up'} onPress={() => setNorthUp((on) => !on)} />
        <RoundButton icon="locate" label="Where am I" onPress={locate} />
      </View>

      <View style={styles.card} onLayout={(event) => setCardHeight(event.nativeEvent.layout.height)}>
        {building ? (
          <BuildingCard key={building.id} map={map} buildingId={building.id} name={building.label} maxHeight={height * CARD_SHARE} onClose={() => setPicked(null)} />
        ) : showStreetView ? (
          <View style={styles.streetRow}>
            <View style={styles.blueLine} />
            <Text style={[type.body, styles.flex]}>Tap a blue walkway to look from there.</Text>
            <Button title="Close" variant="quiet" slim onPress={() => setStreetView(false)} />
          </View>
        ) : (
          <>
            <Text style={type.heading} accessibilityRole="header">
              Tap a building or search
            </Text>
            <ChipSlide>
              {chips.map((place) => (
                <Chip key={place.id} title={place.name} icon={starred.length > 0 ? 'star' : 'go'} label={`Directions to ${place.name}`} onPress={() => go(place.id)} />
              ))}
            </ChipSlide>
          </>
        )}
      </View>

      {street && <PhotoViewer open={photo} map={map} onClose={() => setPhoto(null)} />}
    </>
  );
}

/** A building that was tapped: its rooms, one floor at a time, each with Go. */
function BuildingCard({ map, buildingId, name, maxHeight, onClose }: { map: CampusMap; buildingId: string; name: string; maxHeight: number; onClose: () => void }) {
  const rooms = useMemo(() => roomsIn(prepareNavigation(map), buildingId), [map, buildingId]);
  const floors = [...new Set(rooms.map((room) => room.floor))];
  const [floor, setFloor] = useState(floors[0] ?? 1);
  const total = Number(map.nav.buildings.features.find((feature) => feature.properties.id === buildingId)?.properties.floors ?? 1);
  const count = `${total > 1 ? `${total} floors, ` : ''}${rooms.length} ${rooms.length === 1 ? 'room' : 'rooms'}`;
  return (
    <>
      <View style={styles.head}>
        <View style={styles.flex}>
          <Text style={type.heading} accessibilityRole="header">
            {name}
          </Text>
          <Text style={type.small}>{rooms.length > 0 ? count : 'Its rooms are not on the map yet'}</Text>
        </View>
        <IconButton icon="close" label={`Close ${name}`} onPress={onClose} />
      </View>
      {floors.length > 1 && <Sides items={floors.map((value) => ({ value: String(value), title: `${ordinal(value)} floor` }))} value={String(floor)} onChange={(value) => setFloor(Number(value))} />}
      {rooms.length > 0 && (
        <ScrollView style={{ flexGrow: 0, maxHeight: maxHeight - (floors.length > 1 ? 170 : 100) }} showsVerticalScrollIndicator={false}>
          <Paper>
            {rooms
              .filter((room) => room.floor === floor)
              .map((room, index) => (
                <View key={room.id} style={[styles.room, index > 0 && styles.roomLine]}>
                  <Text style={[type.row, styles.flex]}>{room.name}</Text>
                  <GoButton label={`Directions to ${room.name}`} onPress={() => go(room.id)} />
                </View>
              ))}
          </Paper>
        </ScrollView>
      )}
    </>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.field, overflow: 'hidden' },
  flex: { flex: 1, minWidth: 0 },
  empty: { flex: 1, justifyContent: 'center', padding: space.xl, gap: space.md },
  center: { textAlign: 'center' },
  pressed: { opacity: 0.7 },
  top: { position: 'absolute', left: 0, right: 0, top: 0, paddingHorizontal: 14, paddingBottom: 6, gap: 7 },
  search: { flexDirection: 'row', alignItems: 'center', minHeight: 54, paddingRight: 4, borderRadius: 27, backgroundColor: colors.surface, ...floating },
  searchText: { flex: 1, minHeight: 54, flexDirection: 'row', alignItems: 'center', gap: 10, paddingLeft: 16 },
  searchWords: { flexShrink: 1, fontFamily: fonts.regular, fontSize: 17, lineHeight: 23, color: colors.muted },
  note: { alignSelf: 'center', marginTop: 4, borderRadius: 24, paddingHorizontal: 16, paddingVertical: 9, backgroundColor: colors.primaryHover },
  noteText: { fontFamily: fonts.semibold, fontSize: 15, lineHeight: 21, color: colors.white, textAlign: 'center' },
  side: { position: 'absolute', right: 14, gap: 10 },
  card: { ...sheetSurface, position: 'absolute', left: 0, right: 0, bottom: 0, gap: 12, paddingHorizontal: space.lg, paddingTop: 18, paddingBottom: 16 },
  head: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  room: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 62, paddingLeft: 16, paddingRight: 8, paddingVertical: 6 },
  roomLine: { borderTopWidth: 1, borderTopColor: colors.border },
  streetRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  blueLine: { width: 24, height: 7, borderRadius: 4, backgroundColor: STREET_VIEW_BLUE },
});
