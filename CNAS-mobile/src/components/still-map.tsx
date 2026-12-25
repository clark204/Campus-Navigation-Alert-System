import { useMemo, useState, type ReactNode } from 'react';
import { StyleSheet, View, type LayoutChangeEvent, type StyleProp, type ViewStyle } from 'react-native';
import Svg, { Circle, Polyline } from 'react-native-svg';

import { MAP_COLORS, projectionFor, svgPoints, useCampusMap, type CampusMap, type MapBuilding } from '@/lib/campus-map';
import { colors } from '@/theme';
import { CampusSvg } from './campus-svg';

type Position = [number, number];

export type MapMark = { key: string; at: Position; node: ReactNode };

type Props = {
  style?: StyleProp<ViewStyle>;
  /** What to show; the whole campus when left out. */
  fit?: Position[];
  pad?: { top?: number; right?: number; bottom?: number; left?: number };
  /** Buildings in alarm red. */
  affected?: string[];
  /** The area to stay away from, in meters around a place. */
  danger?: { at: Position; radius: number } | null;
  route?: { line: Position[]; color: string } | null;
  marks?: MapMark[];
  /** Over the map: a button. */
  children?: ReactNode;
};

const NONE: string[] = [];

/** The real campus map as a picture inside a card: it doesn't move, so it never catches a scrolling finger. */
export function StillMap({ style, children, ...rest }: Props) {
  const { map } = useCampusMap();
  const [size, setSize] = useState<{ width: number; height: number } | null>(null);
  const onLayout = (event: LayoutChangeEvent) => {
    const { width, height } = event.nativeEvent.layout;
    setSize((current) => (current?.width === width && current?.height === height ? current : { width, height }));
  };
  return (
    <View style={[styles.box, style]} onLayout={onLayout}>
      {map && size && size.height > 0 ? <Drawn map={map} width={size.width} height={size.height} {...rest} /> : null}
      {children}
    </View>
  );
}

/** Never closer than this, so one building still shows what is around it. */
const MAX_PIXELS_PER_METER = 3.4;

function Drawn({ map, width, height, fit, pad = {}, affected = NONE, danger, route, marks }: Omit<Props, 'style' | 'children'> & { map: CampusMap; width: number; height: number }) {
  const projection = useMemo(() => projectionFor(map), [map]);
  if (!projection) return null;
  const { top = 14, right = 14, bottom = 14, left = 14 } = pad;
  const points = (fit?.length ? fit : (map.buildings.find((b: MapBuilding) => b.type === 'campus')?.ring ?? [])).map(projection.project);
  const [xs, ys] = [points.map((p) => p[0]), points.map((p) => p[1])];
  const [minX, maxX, minY, maxY] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const k = Math.min((width - left - right) / Math.max(maxX - minX, 1), (height - top - bottom) / Math.max(maxY - minY, 1), MAX_PIXELS_PER_METER);
  const x = (minX + maxX) / 2 - (left + (width - left - right) / 2) / k;
  const y = (minY + maxY) / 2 - (top + (height - top - bottom) / 2) / k;
  const viewBox: [number, number, number, number] = [x, y, width / k, height / k];
  const center = danger ? projection.project(danger.at) : null;
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <CampusSvg map={map} projection={projection} viewBox={viewBox} width={width} height={height} affected={affected} />
      <Svg style={StyleSheet.absoluteFill} width={width} height={height} viewBox={viewBox.join(' ')}>
        {center && danger ? <Circle cx={center[0]} cy={center[1]} r={danger.radius} fill={colors.alarm} fillOpacity={0.18} stroke={colors.alarm} strokeWidth={0.9} strokeDasharray="3 2" /> : null}
        {route ? <Polyline points={svgPoints(projection, route.line)} fill="none" stroke={colors.white} strokeWidth={5.4} strokeLinecap="round" strokeLinejoin="round" /> : null}
        {route ? <Polyline points={svgPoints(projection, route.line)} fill="none" stroke={route.color} strokeWidth={3} strokeLinecap="round" strokeLinejoin="round" /> : null}
      </Svg>
      {marks?.map((mark) => {
        const [mx, my] = projection.project(mark.at);
        return (
          <View key={mark.key} style={[styles.mark, { left: (mx - x) * k, top: (my - y) * k }]}>
            {mark.node}
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  box: { overflow: 'hidden', backgroundColor: MAP_COLORS.ground },
  mark: { position: 'absolute', width: 0, height: 0, alignItems: 'center', justifyContent: 'center', overflow: 'visible' },
});
