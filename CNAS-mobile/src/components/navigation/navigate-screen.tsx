import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { ActivityIndicator, Keyboard, Pressable, StyleSheet, Text, View, type LayoutChangeEvent } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useCampusMap, type CampusMap } from '@/lib/campus-map';
import { floorParts, GPS_MAX_ACCURACY, MAP_UP_DEFAULT, prepareNavigation, type Fix, type MapUp, type Navigation, type Place } from '@/lib/navigation/engine';
import { watchLocation, type LocationStatus } from '@/lib/navigation/location';
import { placeDestination, placeDetail, titleCase, type Destination, type SearchResult } from '@/lib/navigation/places';
import { checkHere, hereStart, NavigationSession, placeStart, planRoute, type Plan, type Start } from '@/lib/navigation/session';
import { voice } from '@/lib/navigation/voice';
import { placesStore, recordRecentPlace, toggleSavedPlace } from '@/lib/portal-data';
import { isAdmin } from '@/lib/roles';
import { useSession } from '@/lib/session';
import { readJson, writeJson } from '@/lib/storage';
import { colors, fonts, space, type } from '@/theme';
import { usePillSpace } from '../alert-overlays';
import { Icon } from '../icon';
import { PhotoViewer, type ViewerRoute } from '../street-view/photo-viewer';
import { RoutePhotoDownload, RoutePhotoRow, SeeSpotButton, useRouteGuide, viewerGuide } from '../street-view/route-photos';
import { useMapFrame, ZoomableMap, type CameraTarget } from '../zoomable-map';
import { AheadHighlight, DestinationPin, EdgeArrow, RouteLayer, SAFE_COLOR, StartDot, UserDot } from './map-layers';
import { CollapsibleSheet, sheetSummary, visibleSheetHeight } from './collapsible-sheet';
import { ArrivedSheet, DebugPanel, InstructionBanner, MapButton, MapUpToggle, NavBottom, NavNotes, NorthButton, PickHint } from './nav-panels';
import { QrGlyph, RouteCard, SearchField, SearchResults, StartChip, SuggestionCard } from './plan-panels';
import { QrScanner } from './qr-scanner';

// Zoom while following the dot. The web's FOLLOW_ZOOM (19.3) is about 8 px per meter on campus; a bit less here,
// since the drawn map is scaled up rather than redrawn.
const FOLLOW_PIXELS_PER_METER = 7;
// Where the campus first fits: below the search field and chip, above the bottom card.
const PLAN_TOP = 128;
const PLAN_BOTTOM = 230;
// The web's default start (?from= missing): the Entrance Gate.
const DEFAULT_START = 'p1';
// "Facing up" or "North up" while walking, remembered (the web's cnas.nav.mapUp).
const MAP_UP_KEY = 'cnas.nav.mapUp';
// Facing up: the dot sits this share of the free height below the middle (the web's FACING_UP_OFFSET / 2).
const FACING_UP_BELOW = 0.15;
const FACING_NOTE_MS = 2500;
// The round map buttons on the right edge: the edge arrow stays clear of them.
const MAP_BUTTONS_WIDTH = 52 + space.md;

type StartChoice = { kind: 'here' } | { kind: 'place'; place: Place };
type Searching = 'to' | 'from' | null;
type Planned = { plan: Plan | null; error: string | null; note: string | null; key: number };

const noopSubscribe = () => () => {};

/**
 * Walking directions on campus, like /navigate on the website: pick a destination by the names students know, see
 * the route, then follow the moving dot with voice directions. Start is My location (when GPS is precise enough and
 * on campus), a picked place, or a CNAS QR code. Route params: ?to=<place id>&from=<place id> (the QR links).
 */
export function NavigateScreen() {
  const { map, loading, retry } = useCampusMap();
  const navigation = useMemo(() => (map ? prepareNavigation(map) : null), [map]);
  const [size, setSize] = useState<{ width: number; height: number } | null>(null);

  const onLayout = (event: LayoutChangeEvent) => {
    const { width, height } = event.nativeEvent.layout;
    setSize((current) => (current?.width === width && current?.height === height ? current : { width, height }));
  };

  return (
    <View style={styles.screen} onLayout={onLayout}>
      {map && navigation && size ? (
        <Navigator map={map} navigation={navigation} width={size.width} height={size.height} />
      ) : (
        <View style={styles.empty}>
          {loading ? (
            <ActivityIndicator color={colors.primary} size="large" />
          ) : (
            <>
              <Text style={[type.body, styles.center]}>The map hasn’t loaded yet. Check your internet connection.</Text>
              <Pressable onPress={retry} accessibilityRole="button" style={styles.retry}>
                <Text style={styles.retryText}>Try again</Text>
              </Pressable>
            </>
          )}
          <BackButton />
        </View>
      )}
    </View>
  );
}

function BackButton() {
  const insets = useSafeAreaInsets();
  return (
    <Pressable
      onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))}
      accessibilityRole="button"
      accessibilityLabel="Back"
      style={({ pressed }) => [styles.back, { top: insets.top + space.sm }, pressed && styles.pressed]}>
      <Icon name="back" size={24} color={colors.primary} strokeWidth={2.4} />
    </Pressable>
  );
}

type NavigatorProps = { map: CampusMap; navigation: Navigation; width: number; height: number };

function Navigator({ map, navigation, width, height }: NavigatorProps) {
  const insets = useSafeAreaInsets();
  // During an emergency the red pill floats under the status bar: the instruction card and the search row start
  // below it, so it never covers the turn instruction.
  const topInset = insets.top + usePillSpace();
  const params = useLocalSearchParams<{ from?: string; to?: string }>();
  const frame = useMapFrame(map, width, height, insets.top + PLAN_TOP, PLAN_BOTTOM);
  const { user } = useSession();
  // Saved and recent places are the portal's (students, faculty and staff), not the admin's or a guest's.
  const canSave = user !== null && !isAdmin(user);
  const places = useSyncExternalStore(placesStore.subscribe, placesStore.get);
  const savedCodes = useMemo(() => new Set((places.data?.saved ?? []).map((place) => place.code)), [places.data]);
  const [saveMessage, setSaveMessage] = useState<string | null>(null);
  useEffect(() => {
    if (canSave) placesStore.load();
  }, [canSave]);

  // ---------- Planning. A plan is made when the start or destination is chosen, and once more when My location
  // becomes usable while the route starts at the gate. Not on every fix: a plan from My location splits a walkway
  // in the graph, like a reroute.
  const [startChoice, setStartChoice] = useState<StartChoice>(() => {
    const from = params.from ? navigation.placeById.get(params.from) : undefined;
    return from ? { kind: 'place', place: from } : { kind: 'here' };
  });
  const [destination, setDestination] = useState<Destination | null>(() => {
    const to = params.to ? navigation.placeById.get(params.to) : undefined;
    return to ? placeDestination(to) : null;
  });
  const [searching, setSearching] = useState<Searching>(null);
  const [query, setQuery] = useState('');
  const [planned, setPlanned] = useState<Planned | null>(null);
  const [scanning, setScanning] = useState(false);
  const [session, setSession] = useState<NavigationSession | null>(null);
  const view = useSyncExternalStore(session ? session.subscribe : noopSubscribe, () => session?.view ?? null);

  // ---------- Location, for the whole screen: "My location" before Start, the dot after.
  const [fix, setFix] = useState<Fix | null>(null);
  const [location, setLocation] = useState<LocationStatus>('waiting');
  const sessionRef = useRef<NavigationSession | null>(null);
  // What the location callback needs (it is set up once): the latest fix and status, and whether the plan is
  // waiting for My location (it starts at the gate for now).
  const latest = useRef<{ fix: Fix | null; location: LocationStatus; waitingForHere: boolean; replan: () => void }>({
    fix: null,
    location: 'waiting',
    waitingForHere: false,
    replan: () => {},
  });
  useEffect(() => {
    let stop = () => {};
    let cancelled = false;
    watchLocation(
      (next) => {
        latest.current.fix = next;
        setFix(next);
        sessionRef.current?.applyFix(next);
        if (latest.current.waitingForHere && !sessionRef.current && checkHere(navigation, next).ok) latest.current.replan();
      },
      () => {},
    ).then((result) => {
      if (cancelled) return result.stop();
      stop = result.stop;
      latest.current.location = result.status;
      setLocation(result.status);
      sessionRef.current?.setLocation(result.status);
    });
    return () => {
      cancelled = true;
      stop();
    };
  }, [navigation]);
  const here = checkHere(navigation, fix);

  // My location when it is precise enough and on campus, else the Entrance Gate with a note why.
  const fallback = navigation.placeById.get(DEFAULT_START) ?? navigation.places.find((p) => p.kind === 'gate') ?? null;
  const resolveStart = (choice: StartChoice): { start: Start | null; note: string | null; waitingForHere: boolean } => {
    if (choice.kind === 'place') return { start: placeStart(choice.place), note: null, waitingForHere: false };
    const check = checkHere(navigation, latest.current.fix);
    if (check.ok) return { start: hereStart(navigation, check.coord), note: null, waitingForHere: false };
    const status = latest.current.location;
    const canWait = status !== 'denied' && status !== 'off';
    if (!fallback) return { start: null, note: null, waitingForHere: canWait };
    const gate = fallback.name;
    const why = !canWait
      ? `Location is off for TCC NAV, so the route starts at ${gate}.`
      : check.reason === 'imprecise' && check.accuracy !== null
        ? `Your location is only accurate to about ${Math.round(check.accuracy)} m here (it needs ${GPS_MAX_ACCURACY} m), so the route starts at ${gate} for now.`
        : check.reason === 'far'
          ? `You don’t seem to be on campus, so the route starts at ${gate}.`
          : `Finding your location… For now the route starts at ${gate}.`;
    return { start: placeStart(fallback), note: `${why} Tap “From” to change it.`, waitingForHere: canWait && check.reason !== 'far' };
  };

  const planKey = useRef(0);
  const makePlan = (choice: StartChoice, to: Destination | null) => {
    latest.current.waitingForHere = false;
    if (!to) {
      setPlanned(null);
      return;
    }
    const { start, note, waitingForHere } = resolveStart(choice);
    latest.current.waitingForHere = waitingForHere;
    planKey.current++;
    if (!start) {
      setPlanned({ plan: null, error: 'No walkway was found near you.', note: null, key: planKey.current });
      return;
    }
    const result = planRoute(navigation, start, to);
    setPlanned('plan' in result ? { plan: result.plan, error: null, note, key: planKey.current } : { plan: null, error: result.error, note, key: planKey.current });
  };
  const choose = (choice: StartChoice, to: Destination | null) => {
    setStartChoice(choice);
    setDestination(to);
    makePlan(choice, to);
  };
  // The location callback (and the first plan below) plan with what is chosen now.
  useEffect(() => {
    latest.current.replan = () => makePlan(startChoice, destination);
  });
  // A destination from ?to= is planned once the screen is up.
  const firstPlan = useRef(false);
  useEffect(() => {
    if (firstPlan.current) return;
    firstPlan.current = true;
    if (destination) latest.current.replan();
  }, [destination]);

  const pick = (result: SearchResult) => {
    Keyboard.dismiss();
    if (searching === 'from') {
      const place = result.destination.place;
      if (place) choose({ kind: 'place', place }, destination);
    } else {
      choose(startChoice, result.destination);
    }
    setSearching(null);
    setQuery('');
  };

  // ---------- Navigating
  const [following, setFollowing] = useState(true);
  const [recenter, setRecenter] = useState(0);
  // "Facing up" turns the map with the person while walking; browsing is always north up.
  const [mapUp, setMapUpState] = useState<MapUp>(MAP_UP_DEFAULT);
  useEffect(() => {
    readJson<MapUp>(MAP_UP_KEY, MAP_UP_DEFAULT).then((value) => setMapUpState(value === 'north' ? 'north' : 'facing'));
  }, []);
  const setMapUp = (value: MapUp) => {
    setMapUpState(value);
    writeJson(MAP_UP_KEY, value);
    setFollowing(true);
    setRecenter((n) => n + 1);
  };
  // "Which way am I facing?": the next tap on a building sets the heading.
  const [picking, setPicking] = useState(false);
  const [facingNote, setFacingNote] = useState<string | null>(null);
  const noteTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const showFacingNote = (text: string) => {
    setFacingNote(text);
    if (noteTimer.current) clearTimeout(noteTimer.current);
    noteTimer.current = setTimeout(() => setFacingNote(null), FACING_NOTE_MS);
  };
  const tapBuilding = (position: [number, number]) => {
    const building = sessionRef.current?.faceBuilding(position) ?? null;
    if (!building) {
      showFacingNote('Tap a building to say which one is in front of you');
      return;
    }
    setPicking(false);
    showFacingNote(`Facing ${building.label}`);
    setFollowing(true);
  };
  // The map's turn (degrees clockwise), shared with the north needle so it follows the map exactly.
  const mapRotation = useSharedValue(0);

  const begin = () => {
    if (!planned?.plan || !destination) return;
    let plan = planned.plan;
    // From My location, start from where the person is now, not where they were when the route was drawn.
    if (plan.from.kind === 'here') {
      const check = checkHere(navigation, latest.current.fix);
      const start = check.ok ? hereStart(navigation, check.coord) : null;
      const fresh = start ? planRoute(navigation, start, destination) : null;
      if (fresh && 'plan' in fresh) plan = fresh.plan;
    }
    latest.current.waitingForHere = false;
    // Start puts a room at the top of Recent (best effort, never in the way).
    if (canSave && destination.place?.kind === 'room') recordRecentPlace(destination.place.id);
    const next = new NavigationSession(navigation, plan, location);
    sessionRef.current = next;
    setSession(next);
    setFollowing(true);
  };

  const closeSession = () => {
    sessionRef.current?.stop();
    sessionRef.current = null;
    setSession(null);
    setPicking(false);
  };
  // End: back to the route preview, from where the person is now (main.js backToPlan).
  const end = () => {
    session?.finish(false);
    closeSession();
    makePlan(startChoice, destination);
  };
  const done = () => {
    closeSession();
    choose(startChoice, null);
  };
  useEffect(() => () => sessionRef.current?.stop(), []);

  const muted = useSyncExternalStore(
    (listener) => voice.subscribe(listener),
    () => voice.muted,
  );

  const scan = (result: { from: Place | null; to: Place | null }) => {
    setScanning(false);
    setSheetOpen(true);
    const at = result.from ?? result.to;
    if (session && view && !view.ended) {
      if (at) session.scanAt(at);
      return;
    }
    // A code names where it is posted (?from=); one that only names a destination (?to=) is a trip to it.
    const from: StartChoice = result.from ? { kind: 'place', place: result.from } : startChoice;
    choose(from, result.to ? placeDestination(result.to) : destination);
  };

  // ---------- 360° photos on the route (the web's route-panoramas.js wiring in main.js): a row of them on the route
  // card, "See this spot" while walking. The viewer opens over the map and navigation goes on underneath.
  const photoPlan = view && !view.ended ? view.plan : (planned?.plan ?? null);
  const routePhotos = useRouteGuide(map.photos, photoPlan);
  // `offered`: opened from "See this spot", so that photo shows the instruction being followed now.
  const [photo, setPhoto] = useState<{ id: string; yaw: number; offered: boolean } | null>(null);

  // ---------- Layout and camera
  const [topHeight, setTopHeight] = useState(insets.top + PLAN_TOP);
  const [sheetHeight, setSheetHeight] = useState(PLAN_BOTTOM);
  const measureTop = (event: LayoutChangeEvent) => setTopHeight(event.nativeEvent.layout.height);
  const measureBottom = (event: LayoutChangeEvent) => setSheetHeight(event.nativeEvent.layout.height);
  // The bottom card opens and closes (collapsible-sheet.tsx), for this visit only. Closed, the map takes the room and
  // the map buttons ride down with it (sheetOffset).
  const [sheetOpen, setSheetOpen] = useState(true);
  const sheetOffset = useSharedValue(0);
  const ridesSheet = useAnimatedStyle(() => ({ transform: [{ translateY: sheetOffset.get() }] }));
  // Waiting at the stairs needs the "I'm on floor 2" button: the card opens for it.
  const waitingAt = view?.waitingAt ?? null;
  useEffect(() => {
    if (waitingAt) setSheetOpen(true);
  }, [waitingAt]);

  if (!frame) return null;
  const walking = view !== null && !view.ended;
  const plan = walking ? view.plan : planned?.plan ?? null;
  // What covers the bottom of the map: the arrived card always whole, the others as open or closed.
  const bottomHeight = view?.arrived && !walking ? sheetHeight : visibleSheetHeight(sheetOpen, sheetHeight, insets.bottom);

  // Facing up turns the map so the heading points up, with the dot a bit below the middle; with the heading unknown
  // (or North up) north stays at the top. The session only reports a heading that moved 2° or more.
  const turned = walking && mapUp === 'facing' && view.heading.value !== null;
  const bearing = turned ? view.heading.value! : 0;
  let camera: CameraTarget | null = null;
  if (walking) {
    if (view.hold) camera = { key: `hold-${view.lineKey}`, fit: view.hold.coords };
    else if (following)
      camera = {
        key: `follow-${recenter}-${view.dot.join(',')}-${Math.round(bearing)}-${sheetOpen}`,
        center: view.dot,
        pixelsPerMeter: FOLLOW_PIXELS_PER_METER,
        duration: 450,
        bearing,
        below: turned ? FACING_UP_BELOW : 0,
      };
  } else if (planned?.plan) {
    camera = { key: `plan-${planned.key}-${sheetOpen}`, fit: planned.plan.route.line.geometry.coordinates, bearing: 0 };
  }

  const offeredSpot = walking ? routePhotos.offer({ progress: view.progress, next: view.next, manual: Boolean(view.manual) }) : null;
  const photoGuide = viewerGuide(routePhotos, photo?.offered ? photo.id : null, walking ? view.next.text : null);

  const routeColor = plan?.to.kind === 'evacuation' ? SAFE_COLOR : undefined;
  let overlay = null;
  if (walking) {
    overlay = (
      <>
        {view.facing.ahead && <AheadHighlight frame={frame} ring={view.facing.ahead.ring} />}
        <RouteLayer map={map} frame={frame} parts={[view.line]} drawKey={`walk-${view.lineKey}`} color={routeColor} floor={view.floor} />
      </>
    );
  } else if (planned?.plan) {
    const parts = floorParts(planned.plan.route);
    const destinationFloor = planned.plan.route.nodes.at(-1)?.floor ?? 1;
    overlay = <RouteLayer map={map} frame={frame} parts={parts.ground} upper={parts.upper} drawKey={`plan-${planned.key}`} color={routeColor} floor={destinationFloor} />;
  }

  // The route on the street view screen's map: the rest of the leg while walking (with its pin), the whole ground
  // route in the preview.
  let viewerRoute: ViewerRoute | null = null;
  if (walking) viewerRoute = { parts: [view.line], color: routeColor, destination: view.pin ?? null };
  else if (planned?.plan)
    viewerRoute = { parts: floorParts(planned.plan.route).ground, color: routeColor, destination: planned.plan.to.showPin !== false ? planned.plan.route.nodes.at(-1)!.coord : null };

  const floor = walking ? view.floor : (planned?.plan?.route.nodes.at(-1)?.floor ?? 1);
  const startLabel = startChoice.kind === 'place' ? startChoice.place.name : planned?.plan?.from.kind === 'place' && destination ? planned.plan.from.name : 'My location';
  const hereDetail = here.ok
    ? `Accurate to about ${Math.round(fix?.coords.accuracy ?? 0)} m`
    : location === 'denied' || location === 'off'
      ? 'Location is off for TCC NAV'
      : here.reason === 'imprecise'
        ? `Only accurate to about ${Math.round(here.accuracy ?? 0)} m yet`
        : here.reason === 'far'
          ? 'You don’t seem to be on campus'
          : 'Finding your location…';

  // ---------- Saved places (signed in to the portal, a room as destination): the star, like the web's Save.
  const saveRoom = canSave && destination?.place?.kind === 'room' ? destination.place : null;
  const saveButton = saveRoom
    ? {
        saved: savedCodes.has(saveRoom.id),
        message: saveMessage,
        onToggle: () => {
          setSaveMessage(null);
          toggleSavedPlace({ code: saveRoom.id, name: saveRoom.name, location: placeDetail(navigation, saveRoom) }).catch(() => {
            setSaveMessage(savedCodes.has(saveRoom.id) ? 'Couldn’t remove' : 'Couldn’t save');
            setTimeout(() => setSaveMessage(null), 3000);
          });
        },
      }
    : null;

  return (
    <>
      <ZoomableMap
        map={map}
        frame={frame}
        overlay={overlay}
        camera={camera}
        viewport={{ top: topHeight, bottom: bottomHeight }}
        walkwayOpacity={floor > 1 ? 0.3 : 1}
        rotatable
        rotation={mapRotation}
        // A tap on the map closes the bottom card, like Google Maps (while picking, it says which building is ahead).
        onTap={walking && picking ? tapBuilding : sheetOpen && !searching ? () => setSheetOpen(false) : undefined}
        onUserMove={() => walking && setFollowing(false)}>
        {!walking && plan && <StartDot frame={frame} coord={plan.route.nodes[0].coord} />}
        {!walking && plan && plan.to.showPin !== false && <DestinationPin frame={frame} coord={plan.route.nodes.at(-1)!.coord} dropKey={planned?.key ?? 0} />}
        {walking && view.pin && <DestinationPin frame={frame} coord={view.pin} dropKey={view.pinKey} />}
        {walking ? (
          <UserDot frame={frame} coord={view.dot} heading={view.heading.value} />
        ) : here.ok ? (
          <UserDot frame={frame} coord={here.coord} heading={null} />
        ) : null}
        {walking && view.target && (
          <EdgeArrow
            frame={frame}
            coord={view.target}
            box={{ top: topHeight, bottom: bottomHeight, right: MAP_BUTTONS_WIDTH }}
            label={view.waitingAt || view.legLabel.startsWith('to the stairs') ? 'The stairs are this way' : 'Your destination is this way'}
          />
        )}
      </ZoomableMap>

      {walking ? (
        <>
          <View style={styles.top} onLayout={measureTop}>
            <InstructionBanner view={view} topInset={topInset} />
            <NavNotes view={view} />
            {offeredSpot && !picking && (
              <SeeSpotButton spot={offeredSpot} onPress={() => setPhoto({ id: offeredSpot.id, yaw: offeredSpot.bearing, offered: true })} />
            )}
            {picking && <PickHint onCancel={() => setPicking(false)} />}
            {facingNote && (
              <View style={styles.facingNote} pointerEvents="none" accessibilityLiveRegion="polite">
                <Text style={styles.facingNoteText}>{facingNote}</Text>
              </View>
            )}
          </View>
          <Animated.View style={[styles.mapButtons, { bottom: sheetHeight + space.md }, ridesSheet]}>
            <MapUpToggle mapUp={mapUp} onToggle={() => setMapUp(mapUp === 'facing' ? 'north' : 'facing')} />
            <NorthButton rotation={mapRotation} onPress={() => setMapUp('north')} />
            <MapButton label={muted ? 'Unmute voice' : 'Mute voice'} active={muted} onPress={() => voice.setMuted(!muted)}>
              <Icon name={muted ? 'mute' : 'volume'} size={24} color={colors.primary} strokeWidth={2.2} />
            </MapButton>
            <MapButton label="Scan a TCC NAV QR code where you are" onPress={() => setScanning(true)}>
              <QrGlyph />
            </MapButton>
            {!following && (
              <MapButton
                label="Follow my location again"
                onPress={() => {
                  setFollowing(true);
                  setRecenter((n) => n + 1);
                }}>
                <Icon name="locate" size={24} color={colors.primary} strokeWidth={2.2} />
              </MapButton>
            )}
          </Animated.View>
          <View style={styles.bottom}>
            <CollapsibleSheet
              open={sheetOpen}
              onOpenChange={setSheetOpen}
              summary={[view.eta, view.remaining].filter(Boolean).join(' · ') || 'Directions'}
              bottomInset={insets.bottom}
              offset={sheetOffset}
              onMeasure={setSheetHeight}>
              <NavBottom view={view} session={session!} bottomInset={insets.bottom} onEnd={end} picking={picking} onPick={() => setPicking((on) => !on)} />
            </CollapsibleSheet>
          </View>
          {__DEV__ && (
            <View style={[styles.debugBox, { bottom: bottomHeight + space.sm }]}>
              <DebugPanel view={view} session={session!} />
            </View>
          )}
        </>
      ) : view?.arrived ? (
        <View style={styles.bottom} onLayout={measureBottom}>
          <ArrivedSheet text={view.arrived} bottomInset={insets.bottom} onDone={done} />
        </View>
      ) : (
        <>
          <View style={[styles.top, styles.planTop, { paddingTop: topInset + space.sm }]} onLayout={measureTop}>
            <View style={styles.searchRow}>
              <Pressable
                onPress={() => {
                  if (searching) {
                    Keyboard.dismiss();
                    setSearching(null);
                    setQuery('');
                  } else if (router.canGoBack()) router.back();
                  else router.replace('/');
                }}
                accessibilityRole="button"
                accessibilityLabel={searching ? 'Close search' : 'Back'}
                style={({ pressed }) => [styles.roundButton, pressed && styles.pressed]}>
                <Icon name="back" size={24} color={colors.primary} strokeWidth={2.4} />
              </Pressable>
              <SearchField
                value={searching ? query : searching === null && destination ? destination.name : ''}
                placeholder={searching === 'from' ? 'Start from…' : 'Where to?'}
                onChangeText={setQuery}
                onFocus={() => {
                  // Typing a place opens the bottom card too, so the route shows once one is picked.
                  setSheetOpen(true);
                  if (!searching) {
                    setSearching('to');
                    setQuery('');
                  }
                }}
                onClear={() => {
                  setQuery('');
                  if (!searching) choose(startChoice, null);
                }}
              />
            </View>
            {!searching && (
              <StartChip
                label={startLabel}
                detail={startChoice.kind === 'here' && here.ok && fix ? `±${Math.round(fix.coords.accuracy)} m` : null}
                onPress={() => {
                  setSearching('from');
                  setQuery('');
                }}
                onScan={() => setScanning(true)}
              />
            )}
            {searching && (
              <SearchResults
                navigation={navigation}
                query={query}
                onPick={pick}
                here={searching === 'from' ? { label: 'My location', detail: hereDetail, available: here.ok } : undefined}
                onPickHere={
                  searching === 'from'
                    ? () => {
                        Keyboard.dismiss();
                        choose({ kind: 'here' }, destination);
                        setSearching(null);
                        setQuery('');
                      }
                    : undefined
                }
              />
            )}
          </View>
          {!searching && (
            <View style={styles.bottom}>
              <CollapsibleSheet
                open={sheetOpen}
                onOpenChange={setSheetOpen}
                summary={sheetSummary({ panel: 'plan', start: startLabel, destination: destination ? titleCase(destination.name) : '' })}
                bottomInset={insets.bottom}
                offset={sheetOffset}
                onMeasure={setSheetHeight}>
              {destination ? (
                <RouteCard
                  title={titleCase(destination.name)}
                  detail={destination.place ? placeDetail(navigation, destination.place) : null}
                  plan={planned?.plan ?? null}
                  error={planned?.error ?? null}
                  note={planned?.note ?? null}
                  bottomInset={insets.bottom}
                  onStart={begin}
                  onClose={() => choose(startChoice, null)}
                  save={saveButton}
                  betaNote={map.betaNote}
                  photos={<RoutePhotoRow spots={routePhotos.spots} onOpen={(spot) => setPhoto({ id: spot.id, yaw: spot.bearing, offered: false })} />}
                />
              ) : (
                <SuggestionCard
                  navigation={navigation}
                  bottomInset={insets.bottom}
                  betaNote={map.betaNote}
                  onBrowse={(building) => {
                    setSearching('to');
                    setQuery(building);
                  }}
                />
              )}
              </CollapsibleSheet>
            </View>
          )}
        </>
      )}

      <QrScanner
        navigation={navigation}
        visible={scanning}
        hint={walking ? 'Scan the code where you are: the dot moves there.' : 'Scan the code where you are to start from there.'}
        onClose={() => setScanning(false)}
        onScan={scan}
      />

      {!photo && <RoutePhotoDownload spots={routePhotos.spots} />}
      <PhotoViewer open={photo ? { id: photo.id, yaw: photo.yaw } : null} map={map} guide={photoGuide} route={viewerRoute} onClose={() => setPhoto(null)} />
    </>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#d5e8c3', overflow: 'hidden' },
  empty: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: space.xl, gap: space.md },
  center: { textAlign: 'center' },
  retry: { minHeight: 44, justifyContent: 'center' },
  retryText: { fontFamily: fonts.semibold, fontSize: 17, color: colors.primary, textDecorationLine: 'underline' },
  back: { position: 'absolute', left: space.md, width: 48, height: 48, borderRadius: 24, backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center' },
  pressed: { opacity: 0.8 },
  top: { position: 'absolute', left: 0, right: 0, top: 0 },
  planTop: { paddingHorizontal: space.md, gap: space.sm },
  searchRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  roundButton: {
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOpacity: 0.14,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 3 },
    elevation: 6,
  },
  bottom: { position: 'absolute', left: 0, right: 0, bottom: 0 },
  mapButtons: { position: 'absolute', right: space.md, gap: space.sm, alignItems: 'flex-end' },
  facingNote: { alignSelf: 'center', marginTop: space.sm, backgroundColor: colors.text, borderRadius: 20, paddingHorizontal: space.md, paddingVertical: 8 },
  facingNoteText: { fontFamily: fonts.semibold, fontSize: 15, color: colors.white },
  debugBox: { position: 'absolute', left: 0, right: 80 },
});
