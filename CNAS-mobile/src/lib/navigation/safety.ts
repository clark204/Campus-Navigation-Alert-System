// The route to safety during an alert: the website's own finder (CNAS-web resources/js/navigation/evacuation.js), so the
// app and the site lead people the same way: to the nearest point of the evacuation area, never through the danger.
import { addEvacuationTargets as addTargetsJs, blockedEdges as blockedEdgesJs, dangerFromAlert as dangerJs, findEvacuationRoute as findJs, NO_SAFE_ROUTE as NO_SAFE_ROUTE_JS } from '@nav/evacuation.js';

import type { CampusMap, NavData } from '../campus-map';
import type { Alert } from '../types';
import type { Graph, LngLat, Navigation, Route } from './engine';
import type { Destination } from './places';

type Danger = { center: LngLat | null; radius: number; rings: LngLat[][] } | null;

const addTargets = addTargetsJs as unknown as (graph: Graph, ring: LngLat[]) => Set<string>;
const blockedEdges = blockedEdgesJs as unknown as (graph: Graph, danger: Danger) => Set<string>;
const dangerFromAlert = dangerJs as unknown as (alert: Alert | null, buildings: NavData['buildings']) => Danger;
const findSafe = findJs as unknown as (graph: Graph, start: string, options: { danger: Danger; targets: Set<string>; blocked: Set<string> }) => { route: Route } | null;

export const NO_SAFE_ROUTE: string = NO_SAFE_ROUTE_JS;

/** The evacuation area's outline, or null while the map has none. */
export const evacuationRing = (map: CampusMap): LngLat[] | null => (map.buildings.find((b) => b.type === 'evacuation')?.ring as LngLat[] | undefined) ?? null;

let alertNow: Alert | null = null;

/** The alert as it is now (the navigate screen says when it changes): a route is found away from its danger. */
export const setAlertNow = (alert: Alert | null) => {
  alertNow = alert;
};

/**
 * The evacuation area as a destination, away from the alert's danger. The alert and the blocked walkways are looked at
 * again for each route: the alert can change, and a start at "My location" splits a walkway, which adds edges.
 */
export function safetyDestination(navigation: Navigation, map: CampusMap): Destination | null {
  const ring = evacuationRing(map);
  if (!ring) return null;
  const targets = addTargets(navigation.graph, ring);
  if (targets.size === 0) return null;
  return {
    kind: 'evacuation',
    id: 'evacuation',
    name: 'the evacuation area',
    targets,
    showPin: false,
    findRoute: (start) => {
      const danger = dangerFromAlert(alertNow, navigation.data.buildings);
      return findSafe(navigation.graph, start, { danger, targets, blocked: blockedEdges(navigation.graph, danger) })?.route ?? null;
    },
  };
}
