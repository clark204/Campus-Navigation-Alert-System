import { memo } from 'react';
import { StyleSheet } from 'react-native';
import Svg, { Polyline } from 'react-native-svg';

import { svgPoints } from '@/lib/campus-map';
import type { MapFrame } from '../zoomable-map';

/** Street view's blue, the web's highlight colour (navigation/main.js). */
export const STREET_VIEW_BLUE = '#1a73e8';

type Props = { frame: MapFrame; lines: [number, number][][] };

/**
 * The walkways that have photos, lit blue over a white casing, drawn in meters inside the zooming map (an `overlay`
 * of ZoomableMap), so they zoom with it and cost nothing while panning.
 */
export const StreetViewLayer = memo(function StreetViewLayer({ frame, lines }: Props) {
  const points = lines.map((line) => svgPoints(frame.projection, line));
  return (
    <Svg style={StyleSheet.absoluteFill} width={frame.width} height={frame.height} viewBox={frame.viewBox.join(' ')} pointerEvents="none">
      {points.map((line, i) => (
        <Polyline key={`c${i}`} points={line} fill="none" stroke="#ffffff" strokeWidth={3.4} strokeLinecap="round" strokeLinejoin="round" />
      ))}
      {points.map((line, i) => (
        <Polyline key={`l${i}`} points={line} fill="none" stroke={STREET_VIEW_BLUE} strokeOpacity={0.85} strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" />
      ))}
    </Svg>
  );
});
