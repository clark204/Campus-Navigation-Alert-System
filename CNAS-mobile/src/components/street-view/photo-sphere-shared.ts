// What the app and the website's 360° viewer page (/app/photo-viewer, CNAS-web resources/js/photo-viewer-bridge.js)
// say to each other, for both the phone's WebView (photo-sphere.tsx) and the web preview's iframe (photo-sphere.web.tsx).
// The page loads the photos itself from /api/map; the app only says which one to show and where the route goes.
import { SITE_URL } from '@/lib/config';

/**
 * A message from the viewer page. 'view' says where the photo looks (compass bearing and horizontal field of view, in
 * degrees), at most once a frame while it moves: the cone on the viewer's map turns with it.
 */
export type SphereMessage =
  | { type: 'ready' }
  | { type: 'shown'; id: string }
  | { type: 'node'; id: string }
  | { type: 'failed' }
  | { type: 'view'; yaw: number; fov: number }
  | { type: 'saving'; done: number; total: number }
  | { type: 'cache'; saved: number; total: number; offline: boolean; available: boolean };

/** The route on the photos: photo id → the route arrow's bearing, and → the next photo (the only one loaded ahead). */
export type SphereRoute = { arrows: Record<string, number>; next: Record<string, string> };

/** What to show. Each new `key` is sent: `restart` opens the viewer (the first photo, or after a failure), otherwise it moves to `id`. */
export type SphereRequest = SphereRoute & { id: string; yaw: number; key: number; restart: boolean };

export type SphereProps = {
  request: SphereRequest;
  /** The route now; sent again (a reroute) whenever `routeKey` changes. */
  route: SphereRoute;
  routeKey: string;
  onMessage: (message: SphereMessage) => void;
};

export const VIEWER_URL = `${SITE_URL}/app/photo-viewer`;
export const SITE_ORIGIN = new URL(SITE_URL).origin;

/** Parses what the page sent; null for anything else. */
export function parseSphereMessage(data: unknown): SphereMessage | null {
  try {
    const message = typeof data === 'string' ? JSON.parse(data) : data;
    return message && typeof message === 'object' && typeof message.type === 'string' ? (message as SphereMessage) : null;
  } catch {
    return null;
  }
}

/** The message the page gets for a request. */
export const sphereCommand = (request: SphereRequest) => ({
  type: request.restart ? 'open' : 'show',
  id: request.id,
  yaw: request.yaw,
  arrows: request.arrows,
  next: request.next,
});

export const routeCommand = (route: SphereRoute) => ({ type: 'route', arrows: route.arrows, next: route.next });

/**
 * What the hidden photo page (photo-cache-page.tsx) is asked to do with the photo cache on this phone: download these
 * photos (the route's, as soon as there is a route), save every photo for offline, remove the saved ones, or say how
 * many are kept. Each new `key` is sent once.
 */
export type CacheCommand =
  | { key: number; type: 'prefetch'; ids: string[] }
  | { key: number; type: 'saveAll' | 'forgetSaved' | 'cacheStatus' };

export type CachePageProps = { command: CacheCommand | null; onMessage?: (message: SphereMessage) => void };

/** The message the page gets for a command (the key stays in the app). */
export function cacheCommandMessage(command: CacheCommand) {
  return command.type === 'prefetch' ? { type: command.type, ids: command.ids } : { type: command.type };
}
