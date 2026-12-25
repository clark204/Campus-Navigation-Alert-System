import { useEffect, useRef, useState } from 'react';
import { StyleSheet, Text, View, type LayoutChangeEvent } from 'react-native';
import Animated, { useAnimatedStyle, type SharedValue } from 'react-native-reanimated';
import Svg, { Defs, Path, RadialGradient, Stop } from 'react-native-svg';

import type { CampusMap, PhotoPoint } from '@/lib/campus-map';
import type { LngLat } from '@/lib/navigation/engine';
import { coverageLines, photoAtTap, type Coverage } from '@/lib/street-view';
import { colors, fonts } from '@/theme';

import { DestinationPin, ROUTE_COLOR, RouteLayer } from '../navigation/map-layers';
import { Anchored, MAX_SCALE, useMapFrame, useMapTransform, ZoomableMap, type CameraTarget } from '../zoomable-map';
import { STREET_VIEW_BLUE, StreetViewLayer } from './street-view-layer';

/** The route while navigating: its lines, colour and the destination pin (null: no pin). */
export type ViewerRoute = { parts: LngLat[][]; color?: string; destination: LngLat | null };

type Props = {
  map: CampusMap;
  coverage: Coverage;
  photo: PhotoPoint;
  /** Where the photo looks (compass degrees), set from the viewer page's 'view' messages on the UI thread. */
  coneBearing: SharedValue<number>;
  /** How wide the cone is (degrees, panoramas.js viewCone). */
  coneWidth: number;
  route?: ViewerRoute | null;
  /** A tap on a lit walkway: the nearest photo there. */
  onPick: (photo: PhotoPoint) => void;
};

// Close enough to see the walkway the photo is on and the buildings beside it (the web's zoom 18.6).
const PIXELS_PER_METER = 6;
const CONE = 112;
const MISS_MS = 2000;

/**
 * The street view screen's map, under the photo: the same campus map as the Map tab, centred on the photo, with the
 * walkways that have photos lit, a blue dot at the photo spot and a cone the way the photo looks (it turns as the photo
 * is dragged), and the route and destination pin while navigating. A tap on a lit walkway jumps to the nearest photo.
 */
export function ViewerMap({ map, coverage, photo, coneBearing, coneWidth, route, onPick }: Props) {
  const [size, setSize] = useState<{ width: number; height: number } | null>(null);
  const onLayout = (event: LayoutChangeEvent) => {
    const { width, height } = event.nativeEvent.layout;
    setSize((current) => (current?.width === width && current?.height === height ? current : { width, height }));
  };
  return (
    <View style={styles.box} onLayout={onLayout}>
      {size && <MapBody map={map} coverage={coverage} photo={photo} coneBearing={coneBearing} coneWidth={coneWidth} route={route} onPick={onPick} width={size.width} height={size.height} />}
    </View>
  );
}

function MapBody({ map, coverage, photo, coneBearing, coneWidth, route, onPick, width, height }: Props & { width: number; height: number }) {
  const frame = useMapFrame(map, width, height, 0, 0);
  const [lines] = useState(() => coverageLines(coverage, 1));
  const [missed, setMissed] = useState(false);
  const missTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => clearTimeout(missTimer.current ?? undefined), []);
  if (!frame) return null;

  const camera: CameraTarget = { key: `${photo.id}-${width}x${height}`, center: photo.coord, pixelsPerMeter: Math.min(PIXELS_PER_METER, frame.k * MAX_SCALE), bearing: 0, duration: 450 };
  const tap = (position: [number, number], metersPerPixel: number) => {
    const hit = photoAtTap(coverage, position, metersPerPixel);
    clearTimeout(missTimer.current ?? undefined);
    if (hit && hit.id !== photo.id) {
      setMissed(false);
      onPick(hit);
    } else if (!hit) {
      setMissed(true);
      missTimer.current = setTimeout(() => setMissed(false), MISS_MS);
    }
  };

  return (
    <>
      <ZoomableMap
        map={map}
        frame={frame}
        camera={camera}
        onTap={tap}
        overlay={
          <>
            <StreetViewLayer frame={frame} lines={lines} />
            {route && route.parts.length > 0 && <RouteLayer map={map} frame={frame} parts={route.parts} drawKey="viewer" color={route.color ?? ROUTE_COLOR} />}
          </>
        }>
        {route?.destination && <DestinationPin frame={frame} coord={route.destination} dropKey={0} />}
        <PhotoSpot at={frame.toScreen(photo.coord)} coneBearing={coneBearing} coneWidth={coneWidth} />
      </ZoomableMap>
      {missed && (
        <View style={styles.miss} pointerEvents="none" accessibilityLiveRegion="polite">
          <Text style={styles.missText}>No photo here</Text>
        </View>
      )}
    </>
  );
}

/** A wedge `width` degrees wide pointing up from the middle of a CONE × CONE box. */
function conePath(width: number): string {
  const half = (Math.min(width, 179) / 2) * (Math.PI / 180);
  const c = CONE / 2;
  const [x1, y1] = [c - Math.sin(half) * c, c - Math.cos(half) * c];
  const [x2, y2] = [c + Math.sin(half) * c, c - Math.cos(half) * c];
  return `M${c} ${c} L${x1.toFixed(2)} ${y1.toFixed(2)} A${c} ${c} 0 0 1 ${x2.toFixed(2)} ${y2.toFixed(2)} Z`;
}

/** The photo spot: a blue dot, and the view cone turning on the UI thread as the page reports the view. */
function PhotoSpot({ at, coneBearing, coneWidth }: { at: { x: number; y: number }; coneBearing: SharedValue<number>; coneWidth: number }) {
  const { rotation } = useMapTransform();
  const coneStyle = useAnimatedStyle(() => ({ transform: [{ rotate: `${coneBearing.get() + rotation.get()}deg` }] }));
  return (
    <Anchored at={at}>
      <View style={styles.spot}>
        <Animated.View style={[styles.cone, coneStyle]}>
          <Svg width={CONE} height={CONE} viewBox={`0 0 ${CONE} ${CONE}`}>
            <Defs>
              <RadialGradient id="viewer-cone" cx="50%" cy="50%" r="50%">
                <Stop offset="0" stopColor={STREET_VIEW_BLUE} stopOpacity={0.85} />
                <Stop offset="1" stopColor={STREET_VIEW_BLUE} stopOpacity={0.2} />
              </RadialGradient>
            </Defs>
            <Path d={conePath(coneWidth)} fill="url(#viewer-cone)" />
          </Svg>
        </Animated.View>
        <View style={styles.dot} />
      </View>
    </Anchored>
  );
}

const styles = StyleSheet.create({
  box: { flex: 1, backgroundColor: colors.field, overflow: 'hidden' },
  spot: { width: CONE, height: CONE, alignItems: 'center', justifyContent: 'center' },
  // The cone's tip is the box's middle (the dot), so rotating the box turns it around the dot.
  cone: { position: 'absolute', top: 0, left: 0, width: CONE, height: CONE },
  dot: { width: 18, height: 18, borderRadius: 9, borderWidth: 3, borderColor: colors.white, backgroundColor: STREET_VIEW_BLUE, elevation: 3, shadowColor: '#000', shadowOpacity: 0.25, shadowRadius: 3, shadowOffset: { width: 0, height: 1 } },
  miss: { position: 'absolute', top: 10, alignSelf: 'center', borderRadius: 16, backgroundColor: 'rgba(23,23,23,0.85)', paddingHorizontal: 12, paddingVertical: 6 },
  missText: { fontFamily: fonts.semibold, fontSize: 14, lineHeight: 19, color: colors.white },
});
