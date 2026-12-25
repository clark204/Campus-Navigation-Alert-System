import { memo, useMemo } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';

import type { CampusMap } from '@/lib/campus-map';
import { campusPicture, type CampusPicture as Picture, type PictureLook } from '@/lib/campus-picture';
import { colors, fonts } from '@/theme';
import { Student, useWalk } from './student';

type Point = [number, number];

type Props = {
  map: CampusMap;
  look: PictureLook;
  width: number;
  height: number;
  /** The walk, [longitude, latitude]. The student goes along it once for each `walkKey`. */
  line: Point[];
  walkKey: string;
  /** How long the walk takes. */
  seconds: number;
  play?: boolean;
  /** The building in gold, with this name over it. */
  lit?: string | null;
  flag?: string | null;
  /** Show the whole campus, or only the walk. */
  fit: 'campus' | 'line';
  pad: { top: number; right: number; bottom: number; left: number };
  studentHeight: number;
};

/** The campus as a picture, with the student walking on it. Not a map to use: it doesn't move. */
export function CampusPicture({ map, look, width, height, line, walkKey, seconds, play, lit, flag, fit, pad, studentHeight }: Props) {
  const picture = useMemo(() => campusPicture(map, { look, lit }), [map, look, lit]);
  const placed = useMemo(() => {
    if (!picture || width === 0 || height === 0) return null;
    const route = line.map(picture.lay);
    const box = fit === 'campus' || route.length === 0 ? picture.box : boxOf(route);
    const room = { w: width - pad.left - pad.right, h: height - pad.top - pad.bottom };
    const k = Math.min(room.w / Math.max(20, box.maxX - box.minX), room.h / Math.max(20, box.maxY - box.minY), 5.2);
    const x = pad.left + room.w / 2 - (k * (box.minX + box.maxX)) / 2;
    const y = pad.top + room.h / 2 - (k * (box.minY + box.maxY)) / 2;
    return { route, k, x, y };
  }, [picture, line, fit, width, height, pad.top, pad.right, pad.bottom, pad.left]);
  if (!picture || !placed) return null;

  const { k, x, y, route } = placed;
  const toScreen = ([px, py]: Point): Point => [x + px * k, y + py * k];
  const top = lit && flag ? picture.top(lit) : null;
  const flagAt = top ? toScreen(top) : null;
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Drawing picture={picture} route={route} look={look} viewBox={`${-x / k} ${-y / k} ${width / k} ${height / k}`} width={width} height={height} />
      {flagAt && (
        <View style={[styles.flagSpot, { left: flagAt[0] - FLAG_WIDTH / 2, top: flagAt[1] - 6 - FLAG_HEIGHT }]}>
          <Text style={styles.flag} numberOfLines={1} maxFontSizeMultiplier={1.1}>
            {flag}
          </Text>
        </View>
      )}
      {route.length > 1 && <Walker route={route} toScreen={toScreen} walkKey={walkKey} seconds={seconds} play={play} height={studentHeight} />}
    </View>
  );
}

const Drawing = memo(function Drawing({ picture, route, look, viewBox, width, height }: { picture: Picture; route: Point[]; look: PictureLook; viewBox: string; width: number; height: number }) {
  const way = route.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(2)} ${y.toFixed(2)}`).join('');
  // The way lies on the ground: over the walkways, under the buildings.
  const ground = picture.shapes.findIndex((shape) => shape.key === 'gates' || shape.key === 'ways') + 2;
  const draw = ({ key, d, fill, stroke, width: w }: Picture['shapes'][number]) => <Path key={key} d={d} fill={fill ?? 'none'} stroke={stroke} strokeWidth={w} strokeLinecap="round" strokeLinejoin="round" />;
  return (
    <Svg width={width} height={height} viewBox={viewBox}>
      {picture.shapes.slice(0, ground).map(draw)}
      {look === 'scene' && way ? <Path d={way} fill="none" stroke={colors.white} strokeWidth={5.4} strokeLinecap="round" strokeLinejoin="round" /> : null}
      {way ? <Path d={way} fill="none" stroke={look === 'scene' ? colors.primary : colors.amber} strokeWidth={look === 'scene' ? 3 : 2.4} strokeLinecap="round" strokeLinejoin="round" /> : null}
      {picture.shapes.slice(ground).map(draw)}
    </Svg>
  );
});

function Walker({ route, toScreen, walkKey, seconds, play, height }: { route: Point[]; toScreen: (p: Point) => Point; walkKey: string; seconds: number; play?: boolean; height: number }) {
  const { share, pace } = useWalk(walkKey, seconds, play);
  const lengths = route.slice(1).map((p, i) => Math.hypot(p[0] - route[i][0], p[1] - route[i][1]));
  const total = lengths.reduce((a, b) => a + b, 0);
  const at = (meters: number): Point => {
    let i = 0;
    let left = meters;
    while (i < lengths.length - 1 && left > lengths[i]) left -= lengths[i++];
    const t = Math.min(1, left / (lengths[i] || 1));
    return [route[i][0] + (route[i + 1][0] - route[i][0]) * t, route[i][1] + (route[i + 1][1] - route[i][1]) * t];
  };
  const here = at(total * share);
  const next = at(Math.min(total, total * share + 0.5));
  const [left, top] = toScreen(here);
  return (
    <View style={[styles.walker, { transform: [{ translateX: left - (height * 32) / 106 }, { translateY: top - height * 0.97 }] }]}>
      <Student height={height} strides={(total * share) / 5} pace={pace} facing={next[0] < here[0] - 0.01 ? -1 : 1} />
    </View>
  );
}

function boxOf(points: Point[]) {
  const [xs, ys] = [points.map((p) => p[0]), points.map((p) => p[1])];
  return { minX: Math.min(...xs), maxX: Math.max(...xs), minY: Math.min(...ys), maxY: Math.max(...ys) };
}

// A box as wide as the longest name: the name sits in the middle of it, over its building.
const FLAG_WIDTH = 220;
const FLAG_HEIGHT = 34;

const styles = StyleSheet.create({
  walker: { position: 'absolute', left: 0, top: 0 },
  flagSpot: { position: 'absolute', width: FLAG_WIDTH, height: FLAG_HEIGHT, alignItems: 'center', justifyContent: 'flex-end' },
  flag: { maxWidth: FLAG_WIDTH, paddingHorizontal: 11, paddingVertical: 4, borderRadius: 9, overflow: 'hidden', backgroundColor: colors.primaryHover, color: colors.white, fontFamily: fonts.semibold, fontSize: 15, lineHeight: 21 },
});
