import { memo } from 'react';
import Svg, { Path, Polygon, Rect } from 'react-native-svg';

import { MAP_COLORS, svgPoints, type CampusMap, type MapBuilding, type Projection } from '@/lib/campus-map';

type Props = {
  map: CampusMap;
  projection: Projection;
  /** [minX, minY, width, height] in projected meters. */
  viewBox: [number, number, number, number];
  width: number;
  height: number;
  /** Building codes an active emergency names (alarm red, thick dark edge). */
  affected: string[];
  /** The building picked or walked to, in gold. */
  lit?: string | null;
  /** Ground walkways fade while navigation shows an upper floor. */
  walkwayOpacity?: number;
};

const isRoof = (building: MapBuilding) => building.type === 'building' || building.type === 'facility';

/**
 * The campus from above, drawn with react-native-svg from GET /api/map (no tiles): the grass, the open field, the
 * walkways, and the buildings over them. Routes are drawn on top of it (an overlay of ZoomableMap).
 */
export const CampusSvg = memo(function CampusSvg({ map, projection, viewBox, width, height, affected, lit, walkwayOpacity = 1 }: Props) {
  const ground = map.buildings.filter((b) => b.type === 'campus');
  const field = map.buildings.filter((b) => b.type === 'evacuation');
  // Ground floor only: upper-floor corridors run inside the buildings.
  const ways = (type: 'walkway' | 'gate') =>
    map.paths
      .filter((path) => path.floor === 1 && path.type === type)
      .map((path) => `M${svgPoints(projection, path.line).split(' ').join('L')}`)
      .join('');
  return (
    <Svg width={width} height={height} viewBox={viewBox.join(' ')}>
      <Rect x={viewBox[0] - viewBox[2]} y={viewBox[1] - viewBox[3]} width={viewBox[2] * 3} height={viewBox[3] * 3} fill={MAP_COLORS.ground} />
      {ground.map((b) => (
        <Polygon key={b.id} points={svgPoints(projection, b.ring)} fill={MAP_COLORS.campus} stroke={MAP_COLORS.campus} strokeWidth={3} strokeLinejoin="round" />
      ))}
      {field.map((b) => (
        <Polygon key={b.id} points={svgPoints(projection, b.ring)} fill={MAP_COLORS.evacuation} />
      ))}
      <Path d={ways('walkway')} fill="none" stroke={MAP_COLORS.walkway} strokeOpacity={walkwayOpacity} strokeWidth={3.6} strokeLinecap="round" strokeLinejoin="round" />
      <Path d={ways('gate')} fill="none" stroke={MAP_COLORS.gate} strokeOpacity={walkwayOpacity} strokeWidth={4.4} strokeLinecap="round" strokeLinejoin="round" />
      {map.buildings.filter(isRoof).map((b) => {
        const hit = affected.includes(b.id);
        const gold = !hit && lit === b.id;
        const court = b.type === 'facility';
        return (
          <Polygon
            key={b.id}
            points={svgPoints(projection, b.ring)}
            fill={hit ? MAP_COLORS.affected : gold ? MAP_COLORS.lit : court ? MAP_COLORS.court : MAP_COLORS.building}
            stroke={hit ? MAP_COLORS.affectedEdge : gold ? MAP_COLORS.litEdge : court ? 'none' : MAP_COLORS.edge}
            strokeWidth={hit ? 1.4 : gold ? 1 : 0.5}
            strokeLinejoin="round"
          />
        );
      })}
    </Svg>
  );
});
