// Photo Sphere Viewer for the 360° photo points, without a map: used over /navigate's map (panorama-map.js) and on
// the bare page the mobile app shows (photo-viewer-embed.js). The library (with three.js) is only downloaded when a
// photo is first opened.
import { COLORS } from './map-style.js';
import { escapeHtml, groundArrow } from './panoramas.js';
import {
    DEFAULT_FOV,
    MAX_FOV,
    asJpeg,
    createHdGuard,
    createSharpener,
    debugBadgeText,
    debugCopyUrl,
    hdDecision,
    isPhone,
    isSlowConnection,
    minFovFor,
    sharpCopy,
    zoomLevelFor,
} from './photo-sharpen.js';
import { keptUrls, savedOffline, sharedPhotoCache } from './photo-cache.js';
import { createPrefetcher, routeAhead, routeDownloads } from './photo-prefetch.js';
import { routeTwin } from './photo-links.js';
import '../css/street-view.css';

const RADIANS = Math.PI / 180;
// A link arrow on the ground, like Google's street view: a plain white chevron pointing away along the walkway (the
// viewer lays it flat and turns it to the link). The soft shadow is in resources/css/street-view.css.
const ARROW_SVG =
    '<svg viewBox="0 0 48 48" width="100%" height="100%" aria-hidden="true"><path d="M9 33 24 17l15 16" fill="none" stroke="#ffffff" stroke-width="7.5" stroke-linecap="round" stroke-linejoin="round"/></svg>';
// Looking a little down shows the path ahead; on a route, further down so the arrow on the ground is in view.
const PITCH = -0.1;
const ROUTE_PITCH = -0.3;
const ARROW_ID = 'route-arrow';
// The route arrow, pointing up the image (= away from the viewer once laid on the ground), in the route's colour.
const ARROW_IMAGE = `data:image/svg+xml,${encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256" viewBox="0 0 24 24"><path d="M12 1.5 21.5 12H16v10.5H8V12H2.5z" fill="${COLORS.entrance}" stroke="#ffffff" stroke-width="1.2" stroke-linejoin="round"/></svg>`,
)}`;

// Photo Sphere Viewer with the virtual tour in GPS mode: each photo's links are placed from the photo points'
// positions, and its pose heading turns it so directions in the viewer are compass bearings.
// One link arrow. While a route is shown, the arrow that points the same way as the route arrow is hidden, so the
// route is the only arrow there. `arrowFor(photoId)` gives the route arrow's bearing for a photo on the route (or null).
function linkArrow(link, arrowFor) {
    const element = document.createElement('div');
    element.className = 'street-view-chevron';
    element.innerHTML = ARROW_SVG;
    const route = arrowFor(link.data?.from ?? null);
    if (route !== null && link.data?.bearing !== undefined && routeTwin(link.data.bearing, route)) element.style.display = 'none';
    return element;
}

const reducedMotion = () => globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;

// One per page load: it notices a page that died while putting an HD photo on the GPU (photo-sharpen.js).
let hdGuard = null;
const guard = () => {
    if (!hdGuard) {
        let storage = null;
        try {
            storage = globalThis.localStorage ?? null;
        } catch {
            // Storage blocked: no memory of crashes.
        }
        hdGuard = createHdGuard(storage);
        // A page closed normally while an HD photo was being decoded is not a crash (a crashed page fires nothing).
        globalThis.addEventListener?.('pagehide', () => hdGuard.done());
    }
    return hdGuard;
};

// The ?debug=1 badge in the corner of the viewer (web and the app's viewer page): which copy is on screen and why.
function createDebugBadge(parent) {
    if (!new URLSearchParams(globalThis.location?.search ?? '').has('debug')) return () => {};
    const badge = document.createElement('div');
    badge.dataset.photoDebug = '';
    badge.style.cssText =
        'position:absolute;left:8px;bottom:8px;z-index:200;max-width:calc(100% - 16px);padding:6px 8px;border-radius:8px;background:rgba(0,0,0,.72);color:#fff;font:11px/1.4 ui-monospace,monospace;white-space:pre-wrap;pointer-events:none';
    parent.append(badge);
    return (state) => {
        badge.textContent = debugBadgeText(state);
    };
}
// Until the first photo is drawn, zooming stops at the viewer's usual 30°; then at what the photo's pixels allow.
const START_MIN_FOV = 30;

// `navbar` is the viewer's bottom bar (false hides it); `preload` is the tour's preload option: true loads every linked
// photo ahead, or a function (node, link) => boolean picks which. `onError` is told when a photo after the first can't
// be downloaded (the first one rejects instead). `onView({ yaw, fov })` hears where the photo is looking (the compass
// bearing in the middle of the screen, and the horizontal field of view, both in degrees) at most once a frame, for
// the cone on the street view map (panoramas.js viewCone). `nextFor(photoId)` is the next photo on the route (or null):
// the photos ahead are downloaded into this device's photo cache (photo-prefetch.js) while the person looks around.
export async function loadViewer(
    container,
    {
        nodes,
        startId,
        yaw,
        onNode,
        onError = () => {},
        onView = () => {},
        arrowFor = () => null,
        nextFor = () => null,
        navbar = ['zoom', 'caption', 'fullscreen'],
        preload = true,
        cache = sharedPhotoCache(),
    },
) {
    const [{ Viewer, SYSTEM }, { VirtualTourPlugin }, { MarkersPlugin }] = await Promise.all([
        import('@photo-sphere-viewer/core'),
        import('@photo-sphere-viewer/virtual-tour-plugin'),
        import('@photo-sphere-viewer/markers-plugin'),
        import('@photo-sphere-viewer/core/index.css'),
        import('@photo-sphere-viewer/virtual-tour-plugin/index.css'),
        import('@photo-sphere-viewer/markers-plugin/index.css'),
    ]);
    // ?debug=1&copy=hd or &copy=web: every photo opens as that one copy, with no swap, to compare copies cleanly.
    const search = globalThis.location?.search ?? '';
    const forced = nodes.some((node) => debugCopyUrl(search, node));
    // Photos replaced, hidden or deleted since they were kept are dropped from this device.
    cache.prune(keptUrls(nodes));
    if (forced) nodes = nodes.map((node) => ({ ...node, panorama: debugCopyUrl(search, node) ?? node.panorama }));
    const byId = new Map(nodes.map((node) => [node.id, node]));
    const byPanorama = new Map(nodes.map((node) => [node.panorama, node]));
    const viewer = new Viewer({
        container,
        defaultYaw: yaw * RADIANS,
        defaultPitch: arrowFor(startId) === null ? PITCH : ROUTE_PITCH,
        // A little wider than the viewer's default (60°), so the photo is less stretched; zooming in is capped by
        // fitZoom below, so nobody zooms into pure blur.
        maxFov: MAX_FOV,
        minFov: START_MIN_FOV,
        defaultZoomLvl: zoomLevelFor(DEFAULT_FOV, START_MIN_FOV, MAX_FOV),
        navbar,
        loadingTxt: 'Loading photo…',
        mousewheelCtrlKey: false,
        touchmoveTwoFingers: false,
        plugins: [
            MarkersPlugin,
            [
                VirtualTourPlugin,
                {
                    positionMode: 'gps',
                    renderMode: '3d',
                    nodes,
                    startNodeId: startId,
                    preload,
                    // With reduce motion the next photo appears in place, without the turn and the fade.
                    transitionOptions: () =>
                        reducedMotion() ? { showLoader: true, effect: 'none', rotation: false } : { showLoader: true, effect: 'fade', speed: '20rpm', rotation: true },
                    arrowStyle: { size: { width: 60, height: 60 }, element: (link) => linkArrow(link, arrowFor) },
                    // The label of a link (its walkway's landmark or the next photo's name), on hover or tap.
                    getLinkTooltip: (content, link) => `<p>${escapeHtml(link.data?.label ?? '')}</p>`,
                },
            ],
        ],
    });
    // Which copy is sharpest on this device (photo-sharpen.js hdDecision): HD on desktops whenever the GPU takes
    // 8192 px textures; on phones too unless on Data Saver/2G or after an HD crash; else the web copy after the app's
    // phone copy.
    const phone = isPhone(navigator);
    const slowLink = () => phone && isSlowConnection(navigator.connection);
    const isHd = (node, url) => Boolean(url) && url === node?.data?.hd;
    const decide = () => hdDecision({ maxTexture: SYSTEM.maxTextureWidth, phone, slow: slowLink(), guard: phone ? guard() : null });
    const sharpFor = (node) => sharpCopy(node, decide().hd);

    // Every photo file the viewer downloads itself (the photo being opened, the next spots it preloads) goes through
    // this device's photo cache (photo-cache.js) and comes back as an image/jpeg Blob: the web copy is sent as plain
    // bytes from /panorama-data (asJpeg). A photo being opened whose sharp copy is already kept opens from that one
    // (no soft copy first, no second download); preloads stay on the first copy, so a phone never decodes two HD
    // photos at once. Patched here, before the tour's first download starts (that waits a promise turn after the
    // constructor); `panorama-load` is told the photo being opened just before its download.
    let opening = null;
    // Photo id → the sharp copy it opened from, so it isn't swapped in again.
    const openedSharp = new Map();
    viewer.addEventListener('panorama-load', ({ panorama }) => {
        opening = typeof panorama === 'string' ? panorama : null;
    });
    const psvLoadFile = viewer.textureLoader.loadFile.bind(viewer.textureLoader);
    viewer.textureLoader.loadFile = async (url, onProgress, cacheKey) => {
        const node = byPanorama.get(url);
        if (node && url === opening) {
            openedSharp.delete(node.id);
            const sharp = forced ? null : sharpFor(node);
            const keptSharp = sharp && sharp !== url ? await cache.match(sharp) : null;
            if (keptSharp) {
                openedSharp.set(node.id, sharp);
                if (phone && isHd(node, sharp)) guard().trying();
                onProgress?.(100);
                return keptSharp;
            }
        }
        const kept = await cache.match(url);
        if (kept) {
            onProgress?.(100);
            return kept;
        }
        const blob = asJpeg(await psvLoadFile(url, onProgress, cacheKey));
        cache.store(url, blob);
        return blob;
    };
    const tour = viewer.getPlugin(VirtualTourPlugin);
    const markers = viewer.getPlugin(MarkersPlugin);
    // The route arrow on the photo in view (the tour clears markers when it changes photo).
    const placeArrow = (id) => {
        if (markers.getMarkers().some((marker) => marker.id === ARROW_ID)) markers.removeMarker(ARROW_ID);
        const bearing = arrowFor(id);
        if (bearing !== null) markers.addMarker({ id: ARROW_ID, imageLayer: ARROW_IMAGE, position: groundArrow(bearing), opacity: 0.9 });
    };
    // How far zooming goes: as far as the photo's pixels on the screen allow (photo-sharpen.js minFovFor), measured
    // again whenever the photo or the viewer's size changes. Already zoomed in further, the view widens to the limit.
    let textureWidth = 0;
    const fitZoom = () => {
        const minFov = minFovFor({ textureWidth, viewHeight: viewer.state.size?.height ?? 0, pixelRatio: SYSTEM.pixelRatio });
        if (textureWidth > 0 && minFov !== viewer.config.minFov) viewer.setOption('minFov', minFov);
    };
    const widthOf = (texture) => texture?.texture?.image?.width ?? 0;
    // The size of the texture really on the sphere (the viewer's mesh), for the debug badge: not what we asked for.
    const shownSize = () => {
        const material = viewer.renderer?.mesh?.material;
        const image = (material?.uniforms?.map?.value ?? material?.map)?.image;
        return { width: image?.naturalWidth || image?.width || 0, height: image?.naturalHeight || image?.height || 0 };
    };
    viewer.addEventListener('panorama-loaded', ({ data }) => {
        textureWidth = widthOf(data);
        fitZoom();
        const url = typeof data?.panorama === 'string' ? data.panorama : '';
        const node = byPanorama.get(url);
        const sharp = node ? openedSharp.get(node.id) : null;
        if (sharp) {
            showDebug({ url: sharp, ...shownSize(), decision: null, status: 'opened from the sharper copy kept on this device' });
            // Drawn twice without the page dying: this device can show HD photos.
            if (phone && isHd(node, sharp)) requestAnimationFrame(() => requestAnimationFrame(() => guard().done()));
            return;
        }
        showDebug({ url, ...shownSize(), decision: null, status: forced ? 'copy= forced: no swap' : 'first copy' });
    });
    viewer.addEventListener('size-updated', fitZoom);

    // Once a photo is in view, the sharpest copy this device can show (sharpFor) is swapped in, unless it opened from
    // that copy. The texture is made without setPanorama, so a failed download shows no error, and swapped in place, so
    // yaw, pitch and zoom stay. The next photo starting to load (an arrow, Next spot) stops the download.
    const badge = createDebugBadge(viewer.container);
    const debug = { url: '', width: 0, height: 0, maxTexture: SYSTEM.maxTextureWidth, decision: null, status: '' };
    const showDebug = (change) => {
        Object.assign(debug, change);
        badge(debug);
    };
    let wanted = null;
    const sharpener = createSharpener({
        pick: (node) => {
            const decision = decide();
            wanted = sharpCopy(node, decision.hd);
            if (wanted && openedSharp.get(node.id) === wanted) {
                wanted = null;
                showDebug({ decision, status: 'opened from the sharper copy kept on this device' });
                return null;
            }
            showDebug({ decision, status: wanted ? 'loading the sharper copy…' : 'no sharper copy for this photo' });
            return wanted;
        },
        download: (url, signal) => cache.fetchPhoto(url, { signal }),
        toTexture: async (blob, node, copy) => {
            if (phone && isHd(node, copy)) guard().trying();
            const url = URL.createObjectURL(blob);
            try {
                return await viewer.adapter.loadTexture(url, false, node.panoData, false);
            } catch (error) {
                guard().done();
                throw error;
            } finally {
                URL.revokeObjectURL(url);
            }
        },
        apply: (texture, node, copy) => {
            viewer.renderer.setTexture(texture);
            viewer.renderer.setPanoramaPose(texture.panoData);
            viewer.needsUpdate();
            textureWidth = widthOf(texture);
            fitZoom();
            showDebug({ url: copy, ...shownSize(), status: 'swapped in' });
            // Drawn twice without the page dying: this device can show HD photos.
            if (isHd(node, copy)) requestAnimationFrame(() => requestAnimationFrame(() => guard().done()));
        },
        dispose: (texture) => {
            viewer.adapter.disposeTexture(texture);
            guard().done();
        },
        // Desktops never look at the connection (privacy browsers fake it).
        slow: () => {
            if (!slowLink()) return false;
            showDebug({ decision: { hd: false, reason: 'phone on Data Saver or 2G' }, status: 'kept the first copy' });
            return true;
        },
    });
    viewer.addEventListener('panorama-load', () => sharpener.cancel());
    // Where the photo looks, told once a frame however often the viewer moves.
    let viewFrame = 0;
    const tellView = () => {
        if (viewFrame) return;
        viewFrame = requestAnimationFrame(() => {
            viewFrame = 0;
            onView({ yaw: viewer.getPosition().yaw / RADIANS, fov: viewer.state.hFov });
        });
    };
    viewer.addEventListener('position-updated', tellView);
    viewer.addEventListener('zoom-updated', tellView);
    viewer.addEventListener('size-updated', tellView);
    // The way ahead (photo-prefetch.js): on a route, the sharp copies of the next spots, then the first copies of the
    // rest; with "Save for offline", every photo's first copy too. Started once the photo in view has its sharp copy,
    // so that one always gets the connection first. Nothing on Data Saver or 2G.
    const prefetcher = createPrefetcher({ cache });
    const followRoute = (id) => {
        if (forced || slowLink()) {
            prefetcher.stop();
            return;
        }
        const ahead = routeDownloads(routeAhead(id, nextFor), byId, sharpFor);
        const offline = savedOffline() ? nodes.map((node) => node.panorama) : [];
        prefetcher.run([...new Set([...ahead, ...offline])]);
    };
    let currentId = startId;
    tour.addEventListener('node-changed', ({ node }) => {
        currentId = node.id;
        onNode(node.id);
        tellView();
        placeArrow(node.id);
        if (forced) return;
        sharpener
            .sharpen(node)
            .then((swapped) => {
                if (!swapped && wanted && debug.status !== 'kept the first copy') showDebug({ status: 'kept the first copy: the sharper one failed, was too slow, or you moved on' });
            })
            .catch((error) => console.error('The full 360° photo could not be swapped in', error))
            .finally(() => {
                if (currentId === node.id) followRoute(node.id);
            });
    });
    // A first photo that can't be downloaded never makes the viewer ready: fail instead of loading forever.
    try {
        await new Promise((resolve, reject) => {
            viewer.addEventListener('ready', resolve, { once: true });
            viewer.addEventListener('panorama-error', ({ error }) => reject(error ?? new Error('The photo could not be loaded.')), { once: true });
        });
    } catch (error) {
        sharpener.cancel();
        prefetcher.stop();
        viewer.destroy();
        throw error;
    }
    viewer.addEventListener('panorama-error', () => onError());
    tellView();
    return {
        viewer,
        zoomIn: () => viewer.zoomIn(),
        zoomOut: () => viewer.zoomOut(),
        async show(id, nextYaw) {
            await tour.setCurrentNode(id, { rotation: false });
            placeArrow(id);
            viewer.rotate({ yaw: nextYaw * RADIANS, pitch: arrowFor(id) === null ? PITCH : ROUTE_PITCH });
        },
        // The route changed (a reroute): the arrow on the photo in view and the photos downloaded ahead follow it.
        refreshArrow: () => {
            placeArrow(currentId);
            followRoute(currentId);
        },
        destroy: () => {
            cancelAnimationFrame(viewFrame);
            sharpener.cancel();
            prefetcher.stop();
            viewer.destroy();
        },
    };
}
