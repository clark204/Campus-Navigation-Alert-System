import { createContext, useContext, useEffect, useMemo, useRef, type ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { GestureDetector, usePanGesture, usePinchGesture, useSimultaneousGestures, useTapGesture } from 'react-native-gesture-handler';
import Animated, { Easing, useAnimatedStyle, useDerivedValue, useSharedValue, withTiming, type SharedValue } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

import { useAlerts } from '@/lib/alerts';
import { affectedCodes, buildingLabel, centroid, projectionFor, type CampusMap, type Projection } from '@/lib/campus-map';
import { colors, fonts } from '@/theme';
import { CampusSvg } from './campus-svg';

export const MIN_SCALE = 1;
export const MAX_SCALE = 6;
const SIDE_PADDING = 16;

type Point = { x: number; y: number };
type Position = [number, number];

/** How the campus fits the screen: pixels per meter at zoom 1 and the SVG viewBox (projected meters). */
export type MapFrame = {
  projection: Projection;
  k: number;
  viewBox: [number, number, number, number];
  /** [longitude, latitude] → screen point at zoom 1. */
  toScreen: (position: Position) => Point;
  /** Projected meters → screen point at zoom 1. */
  metersToScreen: (point: [number, number]) => Point;
  width: number;
  height: number;
  top: number;
  bottom: number;
};

/** The campus box in the middle of the free area between `top` and `bottom`. */
export function useMapFrame(map: CampusMap, width: number, height: number, top: number, bottom: number): MapFrame | null {
  const projection = useMemo(() => projectionFor(map), [map]);
  return useMemo(() => {
    if (!projection) return null;
    const { box } = projection;
    const boxW = Math.max(box.maxX - box.minX, 1);
    const boxH = Math.max(box.maxY - box.minY, 1);
    const areaW = width - SIDE_PADDING * 2;
    const areaH = Math.max(height - top - bottom, 120);
    const k = Math.min(areaW / boxW, areaH / boxH);
    const left = SIDE_PADDING + (areaW - boxW * k) / 2;
    const topPx = top + (areaH - boxH * k) / 2;
    const viewBox: [number, number, number, number] = [box.minX - left / k, box.minY - topPx / k, width / k, height / k];
    const metersToScreen = ([x, y]: [number, number]) => ({ x: (x - viewBox[0]) * k, y: (y - viewBox[1]) * k });
    return { projection, k, viewBox, toScreen: (p: Position) => metersToScreen(projection.project(p)), metersToScreen, width, height, top, bottom };
  }, [projection, width, height, top, bottom]);
}

/**
 * Where the camera goes, animated, each time `key` changes:
 * - center: this point (lng/lat) in the middle of the free area, at `pixelsPerMeter` zoom
 * - fit: these points all in view
 * `bearing` (degrees, the compass direction shown at the top) turns the map, the short way round; left out, the map
 * keeps its turn. `below` moves the centered point down by that share of the free height (0.15: a bit below the
 * middle, to show more of what is ahead).
 */
export type CameraTarget =
  | { key: string | number; center: Position; pixelsPerMeter: number; duration?: number; bearing?: number; below?: number }
  | { key: string | number; fit: Position[]; duration?: number; bearing?: number };

/**
 * The map's transform, as a pivot: the zoom-1 point (cx, cy) shows at the screen point (px, py), at `scale`, turned by
 * `rotation` degrees clockwise. tx/ty are derived from them: a screen point is half + t + scale · R(rotation) · (p - half),
 * which is what the map view's transform (translate, rotate, scale about its middle) draws. Animating the pivot and the
 * turn together keeps the followed dot still while the map turns around it.
 */
type Transform = {
  scale: SharedValue<number>;
  rotation: SharedValue<number>;
  tx: SharedValue<number>;
  ty: SharedValue<number>;
  half: Point;
};
const TransformContext = createContext<Transform | null>(null);

/** The map's live transform (for things drawn on top that turn with the map: the dot's cone). */
export function useMapTransform(): Transform {
  const transform = useContext(TransformContext);
  if (!transform) throw new Error('useMapTransform must be inside a ZoomableMap');
  return transform;
}

const RAD = Math.PI / 180;
// (x, y) turned clockwise on screen by `degrees` (y points down).
const turn = (x: number, y: number, degrees: number): Point => {
  'worklet';
  const [c, s] = [Math.cos(degrees * RAD), Math.sin(degrees * RAD)];
  return { x: x * c - y * s, y: x * s + y * c };
};
// The short way round from `current` to `target` (heading.js shortestBearing), as an unwrapped angle.
const shortest = (current: number, target: number) => current + ((((target - current) % 360) + 540) % 360) - 180;

type Props = {
  map: CampusMap;
  frame: MapFrame;
  /** Drawn with the campus, in projected meters (viewBox), so it zooms with it: a route line. */
  overlay?: ReactNode;
  /** On top, keeping their size: dots and pins (use <Anchored>). */
  children?: ReactNode;
  camera?: CameraTarget | null;
  /** The person moved the map (drag, pinch or double-tap): stop following the dot. */
  onUserMove?: () => void;
  /** Ground walkways fade while an upper floor is shown. */
  walkwayOpacity?: number;
  /** The building picked or walked to, in gold. */
  lit?: string | null;
  /** Where pins stand: names keep clear of them. */
  avoid?: Position[];
  /** The part of the screen the camera centers in (between the cards); the frame's by default. */
  viewport?: { top: number; bottom: number };
  /**
   * A single tap on the map, as [longitude, latitude] (the alert form's incident pin), with the meters one screen pixel
   * covers at the zoom it was made at (street view's tap tolerance). Waits for a double tap to fail.
   */
  onTap?: (position: Position, metersPerPixel: number) => void;
  /** The camera may turn the map (navigation's "Facing up"): names are then kept apart in every direction. */
  rotatable?: boolean;
  /** The map's turn in degrees clockwise, when the screen needs it too (the north needle). */
  rotation?: SharedValue<number>;
};

/** The campus map: pinch to zoom, drag to pan, double-tap to zoom in or back out, building names. */
export function ZoomableMap({ map, frame, overlay, children, camera, onUserMove, walkwayOpacity = 1, lit, avoid, viewport, onTap, rotatable = false, rotation: sharedRotation }: Props) {
  const { banner } = useAlerts();
  const { width, height, projection, viewBox } = frame;
  const half = useMemo(() => ({ x: width / 2, y: height / 2 }), [width, height]);
  // The pivot (see Transform): at rest the middle of the map shows in the middle of the screen, unturned.
  const scale = useSharedValue(1);
  const ownRotation = useSharedValue(0);
  const rotation = sharedRotation ?? ownRotation;
  const cx = useSharedValue(half.x);
  const cy = useSharedValue(half.y);
  const px = useSharedValue(half.x);
  const py = useSharedValue(half.y);
  const tx = useDerivedValue(() => px.get() - half.x - scale.get() * turn(cx.get() - half.x, cy.get() - half.y, rotation.get()).x);
  const ty = useDerivedValue(() => py.get() - half.y - scale.get() * turn(cx.get() - half.x, cy.get() - half.y, rotation.get()).y);
  const start = useSharedValue({ scale: 1, dx: 0, dy: 0 });
  // Where the camera last put everything in view: a double tap goes back to it.
  const rest = useSharedValue({ scale: 1, cx: half.x, cy: half.y, px: half.x, py: half.y });
  const moved = () => onUserMove?.();

  // Keep some of the map on screen however far it is dragged: the screen point (x, y) for the pivot, held so the map's
  // middle stays within half a screen (times the zoom) of the screen's middle.
  const placePivot = (x: number, y: number, s: number) => {
    'worklet';
    const offset = turn(cx.get() - half.x, cy.get() - half.y, rotation.get());
    const limit = (value: number, max: number) => Math.min(max, Math.max(-max, value));
    const t = { x: limit(x - half.x - s * offset.x, half.x * s), y: limit(y - half.y - s * offset.y, half.y * s) };
    px.set(t.x + half.x + s * offset.x);
    py.set(t.y + half.y + s * offset.y);
  };

  // The zoom-1 offset from the pivot's map point to the map point under screen point (x, y).
  const offsetAt = (x: number, y: number) => {
    'worklet';
    const d = turn((x - px.get()) / scale.get(), (y - py.get()) / scale.get(), -rotation.get());
    return { dx: d.x, dy: d.y };
  };

  const pinch = usePinchGesture({
    onActivate: (event) => {
      scheduleOnRN(moved);
      // The map point under the fingers stays under them while zooming.
      start.set({ scale: scale.get(), ...offsetAt(event.focalX, event.focalY) });
    },
    onUpdate: (event) => {
      const next = Math.min(MAX_SCALE, Math.max(MIN_SCALE, start.get().scale * event.scale));
      scale.set(next);
      const d = turn(start.get().dx, start.get().dy, rotation.get());
      placePivot(event.focalX - next * d.x, event.focalY - next * d.y, next);
    },
  });

  const pan = usePanGesture({
    maxPointers: 1,
    onActivate: () => {
      scheduleOnRN(moved);
    },
    onUpdate: (event) => {
      placePivot(px.get() + event.changeX, py.get() + event.changeY, scale.get());
    },
  });

  const doubleTap = useTapGesture({
    numberOfTaps: 2,
    onActivate: (event) => {
      scheduleOnRN(moved);
      const home = rest.get();
      if (scale.get() > home.scale * 1.5) {
        scale.set(withTiming(home.scale));
        cx.set(withTiming(home.cx));
        cy.set(withTiming(home.cy));
        px.set(withTiming(home.px));
        py.set(withTiming(home.py));
        return;
      }
      const next = Math.min(MAX_SCALE, home.scale * 2.5);
      const { dx, dy } = offsetAt(event.x, event.y);
      const d = turn(dx, dy, rotation.get());
      scale.set(withTiming(next));
      px.set(withTiming(event.x - next * d.x));
      py.set(withTiming(event.y - next * d.y));
    },
  });

  // A tap at zoom-1 screen point (x, y): back to projected meters, then to longitude and latitude. The gesture keeps
  // the callback it was made with, so the current onTap is read from a ref (navigation turns taps on and off).
  const onTapRef = useRef(onTap);
  useEffect(() => {
    onTapRef.current = onTap;
  });
  const tapAt = (x: number, y: number, zoom: number) =>
    onTapRef.current?.(projection.unproject([x / frame.k + viewBox[0], y / frame.k + viewBox[1]]), 1 / (frame.k * zoom));
  const singleTap = useTapGesture({
    numberOfTaps: 1,
    enabled: onTap !== undefined,
    requireToFail: doubleTap,
    onActivate: (event) => {
      const { dx, dy } = offsetAt(event.x, event.y);
      scheduleOnRN(tapAt, cx.get() + dx, cy.get() + dy, scale.get());
    },
  });

  const gesture = useSimultaneousGestures(pinch, pan, doubleTap, singleTap);

  // The camera: a point of the map (at zoom 1) goes to a spot in the free area, at a zoom and a turn.
  const cameraKey = camera?.key;
  useEffect(() => {
    if (!camera) return;
    const freeTop = viewport?.top ?? frame.top;
    const freeBottom = height - (viewport?.bottom ?? frame.bottom);
    const angle = camera.bearing === undefined ? rotation.get() : shortest(rotation.get(), -camera.bearing);
    const below = 'center' in camera ? (camera.below ?? 0) : 0;
    const target = { x: width / 2, y: (freeTop + freeBottom) / 2 + (freeBottom - freeTop) * below };
    let point: Point;
    let next: number;
    if ('center' in camera) {
      point = frame.toScreen(camera.center);
      next = Math.min(MAX_SCALE, Math.max(MIN_SCALE, camera.pixelsPerMeter / frame.k));
    } else {
      // Fit in the turned map: the points' box as they will show.
      const points = camera.fit.map(frame.toScreen).map((p) => turn(p.x - half.x, p.y - half.y, angle));
      if (!points.length) return;
      const xs = points.map((p) => p.x);
      const ys = points.map((p) => p.y);
      const [minX, maxX, minY, maxY] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
      const middle = turn((minX + maxX) / 2, (minY + maxY) / 2, -angle);
      point = { x: middle.x + half.x, y: middle.y + half.y };
      const room = { w: width - SIDE_PADDING * 4, h: Math.max(freeBottom - freeTop - SIDE_PADDING * 2, 80) };
      next = Math.min(MAX_SCALE * 0.8, Math.max(MIN_SCALE, Math.min(room.w / Math.max(maxX - minX, 1), room.h / Math.max(maxY - minY, 1))));
    }
    if ('fit' in camera) rest.set({ scale: next, cx: point.x, cy: point.y, px: target.x, py: target.y });
    const timing = { duration: camera.duration ?? 600, easing: Easing.out(Easing.cubic) };
    scale.set(withTiming(next, timing));
    rotation.set(withTiming(angle, timing));
    cx.set(withTiming(point.x, timing));
    cy.set(withTiming(point.y, timing));
    px.set(withTiming(target.x, timing));
    py.set(withTiming(target.y, timing));
    // Only a new key moves the camera; the rest of `camera` belongs to it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cameraKey, frame]);

  const mapStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: tx.get() }, { translateY: ty.get() }, { rotate: `${rotation.get()}deg` }, { scale: scale.get() }],
  }));

  const avoidKey = JSON.stringify(avoid);
  const labels = useMemo(
    () =>
      placeLabels(
        map.buildings
          .filter((b) => b.type !== 'campus')
          .map((b) => ({
            id: b.id,
            name: buildingLabel(map, b),
            field: b.type === 'evacuation',
            at: frame.metersToScreen(centroid(projection, b.ring)),
            wide: widest(projection, b.ring) * frame.k,
            first: b.id === lit || affectedCodes(banner).includes(b.id),
          })),
        rotatable,
        (avoid ?? []).map(frame.toScreen),
      ),
    // `avoid` is a new list at every render; its points say when it changed.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [map, frame, projection, rotatable, lit, banner, avoidKey],
  );

  const transform = useMemo(() => ({ scale, rotation, tx, ty, half }), [scale, rotation, tx, ty, half]);

  return (
    <TransformContext value={transform}>
      <GestureDetector gesture={gesture}>
        <View style={StyleSheet.absoluteFill} collapsable={false}>
          <Animated.View style={[StyleSheet.absoluteFill, mapStyle]}>
            <CampusSvg map={map} projection={projection} viewBox={viewBox} width={width} height={height} affected={affectedCodes(banner)} lit={lit} walkwayOpacity={walkwayOpacity} />
            {overlay}
          </Animated.View>

          {labels.map((label) => (
            <Anchored key={label.id} at={label.at} showAt={label.showAt}>
              <View style={styles.labelBox}>
                <Text style={[styles.label, label.field && styles.labelField]} numberOfLines={1} maxFontSizeMultiplier={1.2}>
                  {label.name}
                </Text>
              </View>
            </Anchored>
          ))}
          {children}
        </View>
      </GestureDetector>
    </TransformContext>
  );
}

const LABEL_HEIGHT = 16;
const LABEL_MAX_WIDTH = 130;
const labelWidth = (name: string) => Math.min(name.length * 6.6 + 6, LABEL_MAX_WIDTH);
// The space a pin takes: names keep out of it.
const PIN_SPACE = { width: 40, height: 60 };

/** How far an outline reaches, in meters: its name shows once it about fits on it. */
function widest(projection: Projection, ring: [number, number][]): number {
  const points = ring.map(projection.project);
  return Math.max(...points.flatMap((p) => points.map((q) => Math.hypot(p[0] - q[0], p[1] - q[1]))), 1);
}

type LabelItem = { id: string; name: string; field: boolean; at: Point; wide: number; first: boolean };

/**
 * The zoom from which each name shows: once it about fits on its building, and so names never sit on top of each other
 * or under a pin (`pins`, screen points). The picked building goes first, then the bigger ones; a name waits until the
 * zoom pulls it clear of every name already showing at that zoom. Names stay upright when the map turns, so on a map
 * that can turn (`rotating`) two names must be clear in any direction: their distance apart counts, against their widths.
 */
function placeLabels(items: LabelItem[], rotating: boolean, pins: Point[]) {
  type Placed = { at: Point; width: number; height: number; showAt: number };
  const taken: Placed[] = pins.map((at) => ({ at, ...PIN_SPACE, showAt: 0 }));
  return [...items]
    .sort((a, b) => Number(b.first) - Number(a.first) || b.wide - a.wide)
    .map((item) => {
      const width = labelWidth(item.name);
      let showAt = Math.max(1, width / (item.wide * 1.25));
      for (const other of taken) {
        const dx = Math.abs(item.at.x - other.at.x);
        const dy = Math.abs(item.at.y - other.at.y);
        // At zoom s the two centers are s × (dx, dy) apart; they stop overlapping once either gap is wide enough.
        const separateAt = rotating
          ? (width + other.width) / 2 / Math.max(Math.hypot(dx, dy), 1e-6)
          : Math.min(dx > 0 ? (width + other.width) / 2 / dx : Infinity, dy > 0 ? (LABEL_HEIGHT + other.height) / 2 / dy : Infinity);
        if (other.showAt < separateAt) showAt = Math.max(showAt, separateAt);
      }
      taken.push({ at: item.at, width, height: LABEL_HEIGHT, showAt });
      return { ...item, showAt };
    })
    .filter((item) => item.showAt < MAX_SCALE);
}

type AnchoredProps = {
  /** A screen point at zoom 1, or shared values for one that moves (the user dot gliding). */
  at?: Point;
  x?: SharedValue<number>;
  y?: SharedValue<number>;
  /** Zoom from which it shows (0 or 1 = always). */
  showAt?: number;
  children: ReactNode;
};

/** Something that follows a map point while zooming but keeps its own size, centered on it: names, dots, pins. */
export function Anchored({ at, x, y, showAt = 0, children }: AnchoredProps) {
  const transform = useContext(TransformContext);
  if (!transform) throw new Error('Anchored must be inside a ZoomableMap');
  const { scale, rotation, tx, ty, half } = transform;
  const fixedX = at?.x ?? 0;
  const fixedY = at?.y ?? 0;
  const style = useAnimatedStyle(() => {
    // Only the point turns with the map; what is shown there stays upright.
    const p = turn((x ? x.get() : fixedX) - half.x, (y ? y.get() : fixedY) - half.y, rotation.get());
    return {
      // Fades in just after its zoom, once it is clear of its neighbours.
      opacity: showAt <= 1 ? 1 : Math.min(1, Math.max(0, (scale.get() - showAt) / (showAt * 0.15))),
      transform: [{ translateX: half.x + tx.get() + scale.get() * p.x }, { translateY: half.y + ty.get() + scale.get() * p.y }],
    };
  });
  return (
    <Animated.View pointerEvents="none" style={[styles.anchor, style]}>
      {children}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  // A zero-size anchor at the screen's top-left, moved by transform; what it holds is centered on it.
  anchor: { position: 'absolute', left: 0, top: 0, width: 0, height: 0, overflow: 'visible', alignItems: 'center', justifyContent: 'center' },
  labelBox: { width: LABEL_MAX_WIDTH, alignItems: 'center' },
  label: {
    fontFamily: fonts.semibold,
    fontSize: 12.5,
    lineHeight: 16,
    color: colors.white,
    textAlign: 'center',
    textShadowColor: colors.primary,
    textShadowRadius: 4,
    textShadowOffset: { width: 0, height: 0 },
  },
  labelField: { color: '#123F1C', textShadowColor: '#CFE9C6' },
});
