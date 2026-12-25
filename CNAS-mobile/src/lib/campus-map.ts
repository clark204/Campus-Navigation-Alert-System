import { useEffect, useSyncExternalStore } from 'react';

import { panoramasFrom } from '@webjs/panoramas.js';

import { API_URL, SITE_URL } from './config';
import { readJson, writeJson } from './storage';
import type { Alert } from './types';

// GET /api/map (CNAS-web app/Services/CampusMap.php): what the app draws (building outlines and paths) plus what the
// navigation engine needs (`nav`: the GeoJSON sections as the web's /navigate gets them), plus
// the 360° photo points (`photos`) for street view.
// Kept in AsyncStorage with its ETag, so the map shows offline and is only downloaded again when it changed (304).

type Position = [number, number]; // [longitude, latitude]

export type MapBuilding = {
  id: string;
  name: string;
  type: 'campus' | 'building' | 'facility' | 'evacuation';
  ring: Position[];
};

export type MapPath = { id: string; type: 'walkway' | 'gate'; floor: number; line: Position[] };

/**
 * A 360° photo point shown to users (GET /api/map `panoramas`, read by the web's panoramas.js). Links are absolute:
 * `image` is the 4096 web copy, `phone` the 2048 copy the app shows (the web copy while the site has none), `thumb`
 * the 640 thumbnail.
 */
export type PhotoPoint = {
  id: string;
  name: string;
  floor: number;
  northOffset: number | null;
  image: string;
  phone: string;
  thumb: string;
  /** The day it was added ("2026-11-14"), for "Photo taken November 2026"; null on a map saved before the site sent it. */
  taken: string | null;
  coord: Position;
};

type Feature = { type: 'Feature'; properties: Record<string, any>; geometry: { type: string; coordinates: any } };
type FeatureCollection = { type: 'FeatureCollection'; features: Feature[] };

/** The map sections the shared navigation engine reads (CNAS-web resources/js/navigation/graph.js, instructions.js). */
export type NavData = {
  buildings: FeatureCollection;
  paths: FeatureCollection;
  /** The rooms. */
  entrances: FeatureCollection;
  stairs: FeatureCollection;
  landmarks: { buildings: Record<string, string>; paths: Record<string, string> };
};

export type CampusMap = {
  buildings: MapBuilding[];
  paths: MapPath[];
  /** Friendly names by building code ("the Library"). */
  landmarks: Record<string, string>;
  nav: NavData;
  /** The 360° photos shown to users; [] when there are none. */
  photos: PhotoPoint[];
  /**
   * "Beta: directions may be off by a few meters under trees." while the admin has it on (Settings → Directions on the
   * website, `meta.beta_note`); null when turned off. Missing on copies saved before it existed: shown after the next
   * download.
   */
  betaNote?: string | null;
};

type Cached = { etag: string | null; map: CampusMap };

// v2: the map keeps rooms, stairs and path names for navigation. v3: it keeps the 360° photos too; older copies are
// downloaded again (an unchanged map would otherwise answer 304 and keep a copy without photos).
const CACHE_KEY = 'cnas.map.v3';

/** The colours of the flat map (docs/superpowers/designs/mobile-app). */
export const MAP_COLORS = {
  ground: '#D4E8C4',
  campus: '#A9D18E',
  evacuation: '#5FAE5C',
  court: '#D9C9AE',
  walkway: '#FFFFFF',
  gate: '#C59B27',
  building: '#B5473B',
  edge: '#93352B',
  lit: '#F0B429',
  litEdge: '#B98512',
  affected: '#D7263D',
  affectedEdge: '#7A0A10',
};

function slim(data: any): CampusMap {
  const buildings: MapBuilding[] = (data?.buildings?.features ?? [])
    .filter((f: any) => f?.geometry?.type === 'Polygon' && Array.isArray(f.geometry.coordinates?.[0]))
    .map((f: any) => ({ id: f.properties.id, name: f.properties.name, type: f.properties.type, ring: f.geometry.coordinates[0] }));
  const paths: MapPath[] = (data?.paths?.features ?? [])
    .filter((f: any) => f?.geometry?.type === 'LineString')
    .map((f: any) => ({ id: f.properties.id, type: f.properties.type, floor: f.properties.floor ?? 1, line: f.geometry.coordinates }));
  return { buildings, paths, landmarks: data?.landmarks?.buildings ?? {}, nav: navData(data), photos: photosFrom(data?.panoramas) };
}

// '/storage/panoramas/pn3-abc.jpg' → 'https://tcc-mapsafe.online/storage/…' (the site sends links without its host).
const absolute = (url: unknown): string => (typeof url !== 'string' || url === '' || /^https?:\/\//i.test(url) ? String(url ?? '') : `${SITE_URL}${url.startsWith('/') ? '' : '/'}${url}`);

function photosFrom(section: any): PhotoPoint[] {
  const features = (section?.features ?? []).filter((f: any) => f?.geometry?.type === 'Point' && typeof f.properties?.image === 'string');
  return panoramasFrom({ features }).map((point: any, i: number) => ({
    ...point,
    image: absolute(point.image),
    thumb: absolute(point.thumb),
    phone: absolute(features[i].properties.phone ?? point.image),
  }));
}

// Older servers also sent `photos` on buildings and rooms (removed 2026-12-01). Dropped here so the saved copy stays
// small whichever server answers; newer servers don't send them.
const collection = (section: any): FeatureCollection => ({
  type: 'FeatureCollection',
  features: (section?.features ?? []).map(({ type, geometry, properties: { photos, ...properties } }: any) => ({ type, geometry, properties })),
});

function navData(data: any): NavData {
  return {
    buildings: collection(data?.buildings),
    paths: collection(data?.paths),
    entrances: collection(data?.entrances),
    stairs: collection(data?.stairs),
    landmarks: { buildings: data?.landmarks?.buildings ?? {}, paths: data?.landmarks?.paths ?? {} },
  };
}

// One shared copy for every screen (mini-maps and the map screen).
type State = { map: CampusMap | null; loading: boolean; failed: boolean };
let state: State = { map: null, loading: false, failed: false };
let etag: string | null = null;
let cacheRead = false;
let lastFetch = 0;
const listeners = new Set<() => void>();

function set(next: Partial<State>) {
  state = { ...state, ...next };
  listeners.forEach((listener) => listener());
}

const REFRESH_MS = 5 * 60 * 1000;
// React Native's Android HTTP client has no connect timeout, and a PC firewall drops (rather than refuses) a port
// nothing listens on, so without this an unreachable server keeps the spinner up for about two minutes. Same limit as
// api.ts.
const FETCH_TIMEOUT_MS = 20000;

/** Load the cached map, then ask the server whether it changed. Runs at most every 5 minutes unless forced. */
export async function loadCampusMap(force = false) {
  if (state.loading || (!force && Date.now() - lastFetch < REFRESH_MS)) return;
  lastFetch = Date.now();
  set({ loading: true, failed: false });

  if (!cacheRead) {
    cacheRead = true;
    const cached = await readJson<Cached | null>(CACHE_KEY, null);
    if (cached?.map) {
      etag = cached.etag;
      set({ map: cached.map });
    }
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  try {
    const headers: Record<string, string> = { Accept: 'application/json' };
    if (etag && state.map) headers['If-None-Match'] = etag;
    const response = await fetch(`${API_URL}/map`, { headers, signal: controller.signal });
    if (response.status === 304) {
      set({ loading: false });
      return;
    }
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const body = await response.json();
    const map: CampusMap = { ...slim(body?.data), betaNote: typeof body?.meta?.beta_note === 'string' ? body.meta.beta_note : null };
    etag = response.headers.get('ETag');
    set({ map, loading: false });
    // Saving is only for next time: writeJson swallows its errors, so a failed save never hides the map.
    writeJson(CACHE_KEY, { etag, map } satisfies Cached);
  } catch {
    // Offline or too slow: keep the cached copy, and try again the next time a map is opened.
    lastFetch = 0;
    set({ loading: false, failed: true });
  } finally {
    clearTimeout(timer);
  }
}

/** The campus map for drawing: the cached copy right away, refreshed in the background. */
export function useCampusMap(): State & { retry: () => void } {
  const current = useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => state,
  );
  useEffect(() => {
    loadCampusMap();
  }, []);
  return { ...current, retry: () => loadCampusMap(true) };
}

/** "the Library" → "Library": landmark names are written for directions. */
export function buildingLabel(map: CampusMap, building: MapBuilding): string {
  const landmark = map.landmarks[building.id]?.trim();
  if (!landmark) return building.name;
  const name = landmark.replace(/^the\s+/i, '');
  return name.charAt(0).toUpperCase() + name.slice(1);
}

// --- Drawing: a flat projection in meters around the campus, good enough for a few hundred meters. ---

const METERS_PER_DEGREE = 111320;

export type Projection = {
  /** [longitude, latitude] → [x, y] in meters, y pointing down (SVG). */
  project: (position: Position) => [number, number];
  /** [x, y] in meters → [longitude, latitude] (a tap on the map). */
  unproject: (point: [number, number]) => Position;
  /** The bounding box of the campus, in projected meters. */
  box: { minX: number; minY: number; maxX: number; maxY: number };
  /** The furthest campus point from the box's middle, in meters (fits the campus in a circle). */
  radius: number;
};

export function projectionFor(map: CampusMap): Projection | null {
  const campus = map.buildings.find((b) => b.type === 'campus');
  const outline = campus ? campus.ring : map.buildings.flatMap((b) => b.ring);
  if (outline.length === 0) return null;

  const lons = outline.map((p) => p[0]);
  const lats = outline.map((p) => p[1]);
  const lon0 = (Math.min(...lons) + Math.max(...lons)) / 2;
  const lat0 = (Math.min(...lats) + Math.max(...lats)) / 2;
  const cos = Math.cos((lat0 * Math.PI) / 180);
  const project = ([lon, lat]: Position): [number, number] => [(lon - lon0) * cos * METERS_PER_DEGREE, (lat0 - lat) * METERS_PER_DEGREE];
  const unproject = ([x, y]: [number, number]): Position => [x / (cos * METERS_PER_DEGREE) + lon0, lat0 - y / METERS_PER_DEGREE];

  const points = outline.map(project);
  const xs = points.map((p) => p[0]);
  const ys = points.map((p) => p[1]);
  const radius = Math.max(...points.map(([x, y]) => Math.hypot(x, y)), 1);
  return { project, unproject, box: { minX: Math.min(...xs), minY: Math.min(...ys), maxX: Math.max(...xs), maxY: Math.max(...ys) }, radius };
}

export const svgPoints = (projection: Projection, ring: Position[]) =>
  ring.map((p) => projection.project(p).map((n) => n.toFixed(1)).join(',')).join(' ');

/** The middle of an outline (average of its corners), for labels and incident dots. */
export function centroid(projection: Projection, ring: Position[]): [number, number] {
  const corners = ring.length > 1 && ring[0][0] === ring[ring.length - 1][0] && ring[0][1] === ring[ring.length - 1][1] ? ring.slice(0, -1) : ring;
  const points = corners.map(projection.project);
  return [points.reduce((s, p) => s + p[0], 0) / points.length, points.reduce((s, p) => s + p[1], 0) / points.length];
}

type DangerPlace = Pick<Alert, 'status' | 'severity' | 'building_codes' | 'latitude' | 'longitude' | 'danger_radius_m' | 'has_location'>;

/**
 * Where an active emergency is, in projected meters: its pin, else the middle of its affected buildings. Null when
 * there is none, it isn't an emergency, or it has no location.
 */
export function incidentPoint(map: CampusMap, projection: Projection, alert: DangerPlace | null): { x: number; y: number; radius: number | null } | null {
  if (!alert || alert.status !== 'active' || alert.severity !== 'emergency' || !alert.has_location) return null;
  if (alert.latitude !== null && alert.longitude !== null) {
    const [x, y] = projection.project([alert.longitude, alert.latitude]);
    return { x, y, radius: alert.danger_radius_m };
  }
  const affected = map.buildings.filter((b) => alert.building_codes.includes(b.id));
  if (affected.length === 0) return null;
  const middles = affected.map((b) => centroid(projection, b.ring));
  return { x: middles.reduce((s, p) => s + p[0], 0) / middles.length, y: middles.reduce((s, p) => s + p[1], 0) / middles.length, radius: null };
}

/** Buildings an active emergency names, drawn in alarm red like the web. */
export function affectedCodes(alert: Alert | null): string[] {
  return alert?.status === 'active' && alert.severity === 'emergency' ? alert.building_codes : [];
}

/** Where an alert's danger is on the campus, for the small maps: its pin and area, else the middle of its buildings. */
export function dangerSpot(map: CampusMap, alert: Omit<DangerPlace, 'status' | 'severity'>): { at: Position; radius: number } | null {
  const projection = projectionFor(map);
  const incident = projection && incidentPoint(map, projection, { ...alert, status: 'active', severity: 'emergency' });
  return projection && incident ? { at: projection.unproject([incident.x, incident.y]), radius: incident.radius ?? 0 } : null;
}
