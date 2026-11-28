import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import Svg, { Path, Polygon, Polyline } from 'react-native-svg';

import { svgPoints, type CampusMap } from '@/lib/campus-map';
import { drawInFraction, GLIDE_MS, partialLines, type LngLat } from '@/lib/navigation/engine';
import { colors } from '@/theme';
import { Anchored, useMapTransform, type MapFrame } from '../zoomable-map';

// The web's route colors (CNAS-web navigation/main.js): maroon, green on a route to safety.
export const ROUTE_COLOR = '#581825';
export const SAFE_COLOR = '#0F6B3A';
const DOT_BLUE = '#1a73e8';
// The building in front of the person, softly lit (the web's AHEAD_COLOR).
const AHEAD_COLOR = '#F4C542';
// Draw-in steps (motion.js DRAW_STEP_MS): each one redraws the route.
const DRAW_STEP_MS = 100;

/** The route drawing in from its start (motion.js drawInFraction and partialLines); at once with reduce motion. */
function useDrawIn(parts: LngLat[][], key: string | number): LngLat[][] {
  const reduceMotion = useReducedMotion();
  // Starts at nothing drawn for each new key; the timer moves it on.
  const [progress, setProgress] = useState<{ key: string | number; fraction: number }>({ key, fraction: 0 });
  useEffect(() => {
    if (reduceMotion) return;
    const started = Date.now();
    const timer = setInterval(() => {
      const fraction = drawInFraction(Date.now() - started);
      setProgress({ key, fraction });
      if (fraction >= 1) clearInterval(timer);
    }, DRAW_STEP_MS);
    return () => clearInterval(timer);
  }, [key, reduceMotion]);
  const fraction = progress.key === key ? progress.fraction : 0;
  return reduceMotion || fraction >= 1 ? parts : partialLines(parts, fraction);
}

type RouteLayerProps = {
  map: CampusMap;
  frame: MapFrame;
  /** Solid parts: the whole ground route in the preview, the rest of the leg while walking. */
  parts: LngLat[][];
  /** Dashed parts: the upstairs part in the preview. */
  upper?: LngLat[][];
  drawKey: string | number;
  color?: string;
  /** While walking upstairs: that floor's corridors are drawn (ground walkways fade). */
  floor?: number;
};

/** Drawn in projected meters inside the zooming map, so it is as wide as a walkway at every zoom. */
export function RouteLayer({ map, frame, parts, upper = [], drawKey, color = ROUTE_COLOR, floor = 1 }: RouteLayerProps) {
  const shown = useDrawIn(parts, drawKey);
  const { projection, viewBox, width, height } = frame;
  const corridors = floor > 1 ? map.paths.filter((path) => path.floor === floor) : [];
  return (
    <Svg style={StyleSheet.absoluteFill} width={width} height={height} viewBox={viewBox.join(' ')} pointerEvents="none">
      {corridors.map((path) => (
        <Polyline key={path.id} points={svgPoints(projection, path.line)} fill="none" stroke="#FFF7E0" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" />
      ))}
      {upper.map((line, i) => (
        <Polyline key={`u${i}`} points={svgPoints(projection, line)} fill="none" stroke={color} strokeWidth={1.4} strokeDasharray="2 1.6" strokeLinecap="round" strokeLinejoin="round" />
      ))}
      {shown.map((line, i) => (
        <Polyline key={`c${i}`} points={svgPoints(projection, line)} fill="none" stroke="#FFFFFF" strokeWidth={3} strokeLinecap="round" strokeLinejoin="round" />
      ))}
      {shown.map((line, i) => (
        <Polyline key={`r${i}`} points={svgPoints(projection, line)} fill="none" stroke={color} strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" />
      ))}
    </Svg>
  );
}

const DOT = 20;
const CONE = 64;

/**
 * You are here: a blue dot that glides between fixes (motion.js GLIDE_MS, ease-out), with a soft pulse, and a cone
 * the way the person faces when that is known (compass, walking, "I'm facing…" or the start door: heading.js). The cone
 * turns with the map and eases to a new heading the short way round. With reduce motion the dot jumps and does not
 * pulse.
 */
export function UserDot({ frame, coord, heading }: { frame: MapFrame; coord: LngLat; heading: number | null }) {
  const reduceMotion = useReducedMotion();
  const { rotation } = useMapTransform();
  const point = frame.toScreen(coord);
  const x = useSharedValue(point.x);
  const y = useSharedValue(point.y);
  const pulse = useSharedValue(0);
  const coneAngle = useSharedValue(heading ?? 0);

  useEffect(() => {
    if (heading === null) return;
    const current = coneAngle.get();
    const target = current + ((((heading - current) % 360) + 540) % 360) - 180;
    coneAngle.set(reduceMotion ? target : withTiming(target, { duration: 250, easing: Easing.out(Easing.quad) }));
  }, [heading, reduceMotion, coneAngle]);
  const coneStyle = useAnimatedStyle(() => ({ transform: [{ rotate: `${coneAngle.get() + rotation.get()}deg` }] }));

  useEffect(() => {
    const timing = { duration: GLIDE_MS, easing: Easing.out(Easing.cubic) };
    x.set(reduceMotion ? point.x : withTiming(point.x, timing));
    y.set(reduceMotion ? point.y : withTiming(point.y, timing));
  }, [point.x, point.y, reduceMotion, x, y]);

  useEffect(() => {
    pulse.set(reduceMotion ? 0 : withRepeat(withTiming(1, { duration: 1800, easing: Easing.out(Easing.quad) }), -1, false));
  }, [reduceMotion, pulse]);

  const pulseStyle = useAnimatedStyle(() => ({
    opacity: 0.45 * (1 - pulse.get()),
    transform: [{ scale: 1 + pulse.get() * 1.6 }],
  }));

  return (
    <Anchored x={x} y={y}>
      <View style={styles.dotBox}>
        {heading !== null && (
          <Animated.View style={[styles.coneBox, coneStyle]}>
            <Svg width={CONE} height={CONE} viewBox="0 0 64 64">
              <Path d="M32 32 L14 2 Q32 -4 50 2 Z" fill={DOT_BLUE} fillOpacity={0.3} />
            </Svg>
          </Animated.View>
        )}
        <Animated.View style={[styles.pulse, pulseStyle]} />
        <View style={styles.dot} />
      </View>
    </Anchored>
  );
}

/** The building in front of the person, lit gold under the route (projected meters, zooms and turns with the map). */
export function AheadHighlight({ frame, ring }: { frame: MapFrame; ring: LngLat[] }) {
  const { projection, viewBox, width, height } = frame;
  const points = svgPoints(projection, ring);
  return (
    <Svg style={StyleSheet.absoluteFill} width={width} height={height} viewBox={viewBox.join(' ')} pointerEvents="none">
      <Polygon points={points} fill={AHEAD_COLOR} fillOpacity={0.3} stroke={AHEAD_COLOR} strokeWidth={0.9} strokeLinejoin="round" />
    </Svg>
  );
}

const ARROW = 40;
const EDGE_MARGIN = 30;

/**
 * When `coord` (the end of this leg) is off screen: a round arrow at the edge of the free area, pointing to it.
 * Worked out on the UI thread from the map's transform, so it follows pans, zooms and turns without re-rendering.
 */
export function EdgeArrow({ frame, coord, box, label }: { frame: MapFrame; coord: LngLat; box: { top: number; bottom: number; right?: number }; label: string }) {
  const { scale, rotation, tx, ty, half } = useMapTransform();
  const at = frame.toScreen(coord);
  const { width, height } = frame;
  const style = useAnimatedStyle(() => {
    const r = (rotation.get() * Math.PI) / 180;
    const [dx0, dy0] = [at.x - half.x, at.y - half.y];
    const s = scale.get();
    const x = half.x + tx.get() + s * (dx0 * Math.cos(r) - dy0 * Math.sin(r));
    const y = half.y + ty.get() + s * (dx0 * Math.sin(r) + dy0 * Math.cos(r));
    const [left, right, top, bottom] = [0, width - (box.right ?? 0), box.top, height - box.bottom];
    if (x >= left && x <= right && y >= top && y <= bottom) return { opacity: 0, transform: [{ translateX: -100 }, { translateY: -100 }] };
    const inner = { left: left + EDGE_MARGIN, right: right - EDGE_MARGIN, top: top + EDGE_MARGIN, bottom: bottom - EDGE_MARGIN };
    const middle = { x: (inner.left + inner.right) / 2, y: (inner.top + inner.bottom) / 2 };
    const [dx, dy] = [x - middle.x, y - middle.y];
    const reach = Math.min(dx === 0 ? Infinity : ((dx > 0 ? inner.right : inner.left) - middle.x) / dx, dy === 0 ? Infinity : ((dy > 0 ? inner.bottom : inner.top) - middle.y) / dy);
    return {
      opacity: 1,
      transform: [{ translateX: middle.x + dx * reach - ARROW / 2 }, { translateY: middle.y + dy * reach - ARROW / 2 }, { rotate: `${Math.atan2(dx, -dy)}rad` }],
    };
  });
  return (
    <Animated.View pointerEvents="none" accessible accessibilityLabel={label} style={[styles.edgeArrow, style]}>
      <Svg width={20} height={20} viewBox="0 0 24 24">
        <Path d="M12 3 19 19l-7-3.5L5 19z" fill={colors.secondary} />
      </Svg>
    </Animated.View>
  );
}

const PIN_W = 36;
const PIN_H = 44;

/** The destination pin (on the stairs first for an upstairs room), dropping in each time it moves. */
export function DestinationPin({ frame, coord, dropKey, color = colors.secondary }: { frame: MapFrame; coord: LngLat; dropKey: number; color?: string }) {
  const reduceMotion = useReducedMotion();
  const drop = useSharedValue(1);
  useEffect(() => {
    if (reduceMotion) return;
    drop.set(0);
    drop.set(withSequence(withTiming(1, { duration: 420, easing: Easing.out(Easing.back(2)) })));
  }, [dropKey, reduceMotion, drop]);
  const style = useAnimatedStyle(() => ({
    opacity: Math.min(1, drop.get() * 2),
    transform: [{ translateY: -PIN_H / 2 - (1 - drop.get()) * 28 }],
  }));
  return (
    <Anchored at={frame.toScreen(coord)}>
      <Animated.View style={[styles.pin, style]}>
        <Svg width={PIN_W} height={PIN_H} viewBox="0 0 24 29">
          <Path d="M12 28s-9-8.2-9-15.5a9 9 0 0 1 18 0C21 19.8 12 28 12 28z" fill={color} stroke={ROUTE_COLOR} strokeWidth={1.6} />
          <Path d="M12 16a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7z" fill={ROUTE_COLOR} />
        </Svg>
      </Animated.View>
    </Anchored>
  );
}

/** Where the route starts, in the preview. */
export function StartDot({ frame, coord }: { frame: MapFrame; coord: LngLat }) {
  return (
    <Anchored at={frame.toScreen(coord)}>
      <View style={styles.start} />
    </Anchored>
  );
}

const styles = StyleSheet.create({
  dotBox: { width: CONE, height: CONE, alignItems: 'center', justifyContent: 'center' },
  // The cone's tip is the box's middle (the dot), so rotating the box turns it around the dot.
  coneBox: { position: 'absolute', width: CONE, height: CONE, top: 0, left: 0 },
  edgeArrow: {
    position: 'absolute',
    left: 0,
    top: 0,
    width: ARROW,
    height: ARROW,
    borderRadius: ARROW / 2,
    backgroundColor: ROUTE_COLOR,
    borderWidth: 2,
    borderColor: colors.white,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOpacity: 0.25,
    shadowRadius: 5,
    shadowOffset: { width: 0, height: 2 },
    elevation: 6,
  },
  pulse: { position: 'absolute', width: DOT, height: DOT, borderRadius: DOT / 2, backgroundColor: DOT_BLUE },
  dot: {
    width: DOT,
    height: DOT,
    borderRadius: DOT / 2,
    backgroundColor: DOT_BLUE,
    borderWidth: 3,
    borderColor: colors.white,
    shadowColor: '#000',
    shadowOpacity: 0.3,
    shadowRadius: 3,
    shadowOffset: { width: 0, height: 1 },
    elevation: 4,
  },
  pin: { width: PIN_W, height: PIN_H },
  start: { width: 18, height: 18, borderRadius: 9, borderWidth: 4, borderColor: ROUTE_COLOR, backgroundColor: colors.white },
});
