// The 360° viewer page the mobile app shows (/app/photo-viewer, photo-viewer-embed.js): the app says which photo to
// show, the page answers what happened. No DOM here, so it can be tested in Node.
//
// The page is public, so anyone could open or frame it and send it messages: the photos (names, images, arrows) are
// never taken from a message. The page builds them itself from GET /api/map (viewerNodes); a message only picks among
// them by id, and anything else in it is dropped.
//   app → page  { type: 'open', id, yaw, arrows, next }  start the viewer (again after 'failed')
//               { type: 'show', id, yaw, arrows, next }  move to a photo, with the route's arrows
//               { type: 'route', arrows, next }          a new route (reroute): redraw the arrow on the photo in view
//               { type: 'prefetch', ids }                download these photos (the route's) into the photo cache;
//                                                         the app's hidden page does this as soon as there is a route
//               { type: 'saveAll' }                      "Save street view photos for offline": every photo
//               { type: 'forgetSaved' }                  remove the kept photos
//               { type: 'cacheStatus' }                  how many are kept (answered with 'cache')
//   page → app  { type: 'ready' } (sent by the page), { type: 'shown', id }, { type: 'node', id }, { type: 'failed' },
//               { type: 'view', yaw, fov }  where the photo looks (compass bearing and horizontal field of view, in
//                                           degrees), at most once a frame while it moves: the app turns the cone on
//                                           its map with panoramas.js viewCone
//               { type: 'saving', done, total }               saveAll's progress
//               { type: 'cache', saved, total, offline, available }  photos kept on this phone, whether all were
//                                           saved for offline, and whether this WebView can keep photos at all
// `arrows` maps photo id → the route arrow's bearing ({} off a route); `next` maps photo id → the next photo on the
// route. On a route the viewer downloads the way ahead itself (panorama-viewer.js nextFor) and preloads only the next
// photo; off a route it preloads the photos the arrows lead to, as phone copies.
import { buildGraph } from './navigation/graph.js';
import { panoramasFrom, tourNodes } from './panoramas.js';
import { sharedPhotoCache } from './photo-cache.js';
import { walkLinks } from './photo-links.js';
import { createOfflineSaver, createPrefetcher } from './photo-prefetch.js';
import { isPhone, isSlowConnection } from './photo-sharpen.js';

const MESSAGES = new Set(['open', 'show', 'route', 'prefetch', 'saveAll', 'forgetSaved', 'cacheStatus']);
const CACHE_MESSAGES = new Set(['prefetch', 'saveAll', 'forgetSaved', 'cacheStatus']);

/**
 * The viewer's photos from /api/map's data: the phone copies (the web copy while there is none), with the arrows
 * along the walkways the app and /navigate use (photo-links.js), names escaped by tourNodes. A photo with a phone copy
 * carries its web copy as `data.full` (and its HD copy as `data.hd`); the sharpest one the phone can show is swapped
 * in once it is in view (photo-sharpen.js).
 */
export function viewerNodes(data) {
    const phones = new Map((data?.panoramas?.features ?? []).map((feature) => [feature.properties?.id, feature.properties?.phone]));
    const webCopies = panoramasFrom(data?.panoramas);
    const fullById = new Map(webCopies.filter((point) => phones.get(point.id)).map((point) => [point.id, point.image]));
    const points = webCopies.map((point) => ({ ...point, image: phones.get(point.id) || point.image }));
    const graph = buildGraph(data, { warn: () => {} });
    return tourNodes(points, walkLinks(graph, points, { landmarks: data?.landmarks ?? null })).map((node) =>
        fullById.has(node.id) ? { ...node, data: { ...node.data, full: fullById.get(node.id) } } : node,
    );
}

const finite = (value) => typeof value === 'number' && Number.isFinite(value);

// Only known photo ids and real numbers are kept.
function routeFrom(message, ids) {
    const arrows = {};
    const next = {};
    for (const [id, bearing] of Object.entries(message.arrows ?? {})) {
        if (ids.has(id) && finite(bearing)) arrows[id] = bearing;
    }
    for (const [id, nextId] of Object.entries(message.next ?? {})) {
        if (ids.has(id) && ids.has(nextId)) next[id] = nextId;
    }
    return { arrows, next };
}

// Tenths of a degree are plenty for a cone on a map, and keep the message short.
const tenth = (value) => Math.round(value * 10) / 10;
export const viewMessage = (yaw, fov) => ({ type: 'view', yaw: tenth(((yaw % 360) + 360) % 360), fov: tenth(fov) });

const isMessage = (message) => message !== null && typeof message === 'object' && MESSAGES.has(message.type);

// A phone on Data Saver or 2G downloads nothing ahead.
const slowPhone = () => isPhone(globalThis.navigator) && isSlowConnection(globalThis.navigator?.connection);

// `load` is panorama-viewer.js loadViewer; `post(message)` sends to the app; `nodes()` resolves to viewerNodes;
// `cache` is photo-cache.js's.
export function createPhotoViewerBridge({ container, load, post, nodes, cache = sharedPhotoCache(), slow = slowPhone }) {
    const prefetcher = createPrefetcher({ cache });
    const saver = createOfflineSaver({ cache });
    let known = null;
    let route = { arrows: {}, next: {} };
    let viewer = null;
    let loading = null;
    // A photo asked for while the viewer loads: shown once it is ready (the last one asked for wins).
    let pending = null;

    const photos = async () => {
        if (!known) {
            const list = await nodes();
            known = { list, ids: new Set(list.map((node) => node.id)) };
        }
        return known;
    };

    const fail = () => post({ type: 'failed' });

    const show = async (id, yaw) => {
        try {
            await viewer.show(id, yaw);
        } catch (error) {
            console.error('360° photo failed to load', error);
            fail();
        }
    };

    const start = async (list, id, yaw) => {
        const started = load(container, {
            nodes: list,
            startId: id,
            yaw,
            onNode: (nodeId) => post({ type: 'node', id: nodeId }),
            onView: ({ yaw: viewYaw, fov }) => post(viewMessage(viewYaw, fov)),
            onError: fail,
            arrowFor: (nodeId) => route.arrows[nodeId] ?? null,
            nextFor: (nodeId) => route.next[nodeId] ?? null,
            navbar: false,
            // The app draws its own "Loading photo…" for the first photo, and its Next spot and expand buttons sit
            // over the photo's bottom edge (above Android's navigation bar when full screen): keep clear of them.
            firstLoadIndicator: false,
            controlsBottom: '4.5rem',
            preload: (node, link) => !Object.keys(route.next).length || route.next[node.id] === link.nodeId,
        });
        loading = started;
        try {
            viewer = await started;
        } catch (error) {
            console.error('360° viewer failed to load', error);
            loading = null;
            pending = null;
            fail();
            return;
        }
        loading = null;
        post({ type: 'shown', id });
        if (pending) {
            const { id: nextId, yaw: nextYaw } = pending;
            pending = null;
            await show(nextId, nextYaw);
        }
    };

    const cacheStatus = async (list) => post({ type: 'cache', ...(await saver.status(list.map((node) => node.panorama))) });

    // The photo cache, with or without a viewer (the app's hidden page only does this).
    const cacheMessage = async (message, list, ids) => {
        if (message.type === 'prefetch') {
            const wanted = Array.isArray(message.ids) ? message.ids.filter((id) => ids.has(id)) : [];
            const byId = new Map(list.map((node) => [node.id, node]));
            if (!wanted.length || slow()) prefetcher.stop();
            else prefetcher.run(wanted.map((id) => byId.get(id).panorama));
            return;
        }
        if (message.type === 'saveAll') {
            const urls = list.map((node) => node.panorama);
            await saver.save(urls, (done, total) => post({ type: 'saving', done, total }));
        } else if (message.type === 'forgetSaved') {
            await saver.forget();
        }
        await cacheStatus(list);
    };

    return {
        async receive(message) {
            if (!isMessage(message)) return;
            if (!CACHE_MESSAGES.has(message.type) && message.type !== 'open' && !viewer && !loading) return;
            let list;
            let ids;
            try {
                ({ list, ids } = await photos());
            } catch (error) {
                console.error('360° photos failed to load', error);
                fail();
                return;
            }
            if (CACHE_MESSAGES.has(message.type)) {
                await cacheMessage(message, list, ids);
                return;
            }
            if (message.type === 'route') {
                route = routeFrom(message, ids);
                viewer?.refreshArrow();
                return;
            }
            if (!ids.has(message.id)) return;
            route = routeFrom(message, ids);
            const yaw = finite(message.yaw) ? message.yaw : 0;
            if (viewer) {
                await show(message.id, yaw);
            } else if (loading) {
                pending = { id: message.id, yaw };
            } else {
                await start(list, message.id, yaw);
            }
        },
    };
}
