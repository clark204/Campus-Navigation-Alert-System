// Street view and the photos on a route, shared with the website: CNAS-web resources/js/navigation/street-view.js and
// route-panoramas.js, which use photo-links.js and panoramas.js (see metro.config.js). The viewer page builds the
// photos' arrows itself (CNAS-web photo-viewer-bridge.js). This file is the only place that imports
// them, and adds the TypeScript types the app uses. It has no rules of its own, so the app lights the same walkways,
// links the same photos and offers the same spots as /navigate.
import { createRouteGuide as createRouteGuideJs } from '@nav/route-panoramas.js';
import {
  alongPathFacing as alongPathFacingJs,
  coverageLines as coverageLinesJs,
  photoAtTap as photoAtTapJs,
  streetViewAvailable as streetViewAvailableJs,
  streetViewCoverage as streetViewCoverageJs,
  TAP_PIXELS as TAP_PIXELS_JS,
} from '@nav/street-view.js';

import type { PhotoPoint } from './campus-map';
import type { Graph, LngLat, Maneuver, Navigation, Route } from './navigation/engine';

const js = <T>(fn: unknown) => fn as T;

/** A tap this close to a lit stretch, in screen pixels, opens a photo (about a finger's width). */
export const TAP_PIXELS: number = TAP_PIXELS_JS;

/** The lit walkways (street-view.js streetViewCoverage). */
export type Coverage = {
  pieces: { photo: string; edgeId: string; floor: number; from: number; to: number; coords: LngLat[] }[];
  snaps: Map<string, { point: LngLat; bearing: number; floor: number }>;
  photos: Map<string, PhotoPoint>;
  unsnapped: string[];
};

/** A photo on the route (route-panoramas.js): where it is along the route and which way it opens. */
export type RouteSpot = { id: string; point: PhotoPoint; along: number; distance: number; bearing: number; text: string | null; caption: string | null };

export type RouteGuide = {
  setRoute(route: Route | null, maneuvers: Maneuver[], destinationName?: string): void;
  readonly spots: RouteSpot[];
  spot(id: string): RouteSpot | null;
  nextAfter(id: string): RouteSpot | null;
  offer(state: { progress: number; next: Maneuver; manual: boolean }): RouteSpot | null;
};

const streetViewCoverage = js<(graph: Graph, points: PhotoPoint[], options: { paths: unknown }) => Coverage>(streetViewCoverageJs);
const coverageLinesFor = js<(coverage: Coverage, floor: number) => { features: { geometry: { coordinates: LngLat[] } }[] }>(coverageLinesJs);
const photoAtTapFor = js<(coverage: Coverage, coord: LngLat, options: { toleranceMeters: number; floor: number }) => PhotoPoint | null>(photoAtTapJs);
const alongPathFacing = js<(snapped: { bearing: number }, mapBearing: number) => number>(alongPathFacingJs);

/** Which walkways light up in street view. */
export const buildCoverage = (navigation: Navigation, photos: PhotoPoint[]): Coverage => streetViewCoverage(navigation.graph, photos, { paths: navigation.data.paths });

/** The lit stretches of one floor, as lines of [longitude, latitude]. */
export const coverageLines = (coverage: Coverage, floor: number): LngLat[][] => coverageLinesFor(coverage, floor).features.map((feature) => feature.geometry.coordinates);

/** The photo a tap at `coord` opens, or null; `metersPerPixel` is the map's zoom where it was tapped. */
export const photoAtTap = (coverage: Coverage, coord: LngLat, metersPerPixel: number, floor = 1): PhotoPoint | null =>
  photoAtTapFor(coverage, coord, { toleranceMeters: TAP_PIXELS * metersPerPixel, floor });

/** Off a route, a photo opens facing along its walkway: the way closer to how the map is turned. */
export function facingAlong(coverage: Coverage, id: string, mapBearing: number): number {
  const snapped = coverage.snaps.get(id);
  return snapped ? alongPathFacing(snapped, mapBearing) : mapBearing;
}

export const streetViewAvailable = js<(photos: PhotoPoint[]) => boolean>(streetViewAvailableJs);

/** The photos on the route being previewed or walked; setRoute() for each new route (a reroute too). */
export const createRouteGuide = js<(photos: PhotoPoint[]) => RouteGuide>(createRouteGuideJs);
