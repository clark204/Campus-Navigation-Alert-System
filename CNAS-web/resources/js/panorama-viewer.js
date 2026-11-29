// Photo Sphere Viewer for the 360° photo points, without a map: used over /navigate's map (panorama-map.js) and on
// the bare page the mobile app shows (photo-viewer-embed.js). The library (with three.js) is only downloaded when a
// photo is first opened.
import { COLORS } from './map-style.js';
import { escapeHtml, groundArrow } from './panoramas.js';
import { createSharpener, isSlowConnection } from './photo-sharpen.js';
import { routeTwin } from './photo-links.js';

const RADIANS = Math.PI / 180;
// A link arrow on the ground: a disc with an arrow pointing away along the walkway (the viewer turns it to the link).
const ARROW_SVG =
    '<svg viewBox="0 0 48 48" width="100%" height="100%" aria-hidden="true"><circle cx="24" cy="24" r="21" fill="#ffffff" fill-opacity="0.9" stroke="#5b3fd1" stroke-width="3"/><path d="M24 11 35 30 24 24 13 30Z" fill="#5b3fd1"/></svg>';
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
    element.innerHTML = ARROW_SVG;
    const route = arrowFor(link.data?.from ?? null);
    if (route !== null && link.data?.bearing !== undefined && routeTwin(link.data.bearing, route)) element.style.display = 'none';
    return element;
}

// `navbar` is the viewer's bottom bar (false hides it); `preload` is the tour's preload option: true loads every linked
// photo ahead, or a function (node, link) => boolean picks which. `onError` is told when a photo after the first can't
// be downloaded (the first one rejects instead).
export async function loadViewer(
    container,
    { nodes, startId, yaw, onNode, onError = () => {}, arrowFor = () => null, navbar = ['zoom', 'caption', 'fullscreen'], preload = true },
) {
    const [{ Viewer }, { VirtualTourPlugin }, { MarkersPlugin }] = await Promise.all([
        import('@photo-sphere-viewer/core'),
        import('@photo-sphere-viewer/virtual-tour-plugin'),
        import('@photo-sphere-viewer/markers-plugin'),
        import('@photo-sphere-viewer/core/index.css'),
        import('@photo-sphere-viewer/virtual-tour-plugin/index.css'),
        import('@photo-sphere-viewer/markers-plugin/index.css'),
    ]);
    const viewer = new Viewer({
        container,
        defaultYaw: yaw * RADIANS,
        defaultPitch: arrowFor(startId) === null ? PITCH : ROUTE_PITCH,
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
                    transitionOptions: { showLoader: true, effect: 'fade', speed: '20rpm', rotation: true },
                    arrowStyle: { size: { width: 48, height: 48 }, element: (link) => linkArrow(link, arrowFor) },
                    // The label of a link (its walkway's landmark or the next photo's name), on hover or tap.
                    getLinkTooltip: (content, link) => `<p>${escapeHtml(link.data?.label ?? '')}</p>`,
                },
            ],
        ],
    });
    const tour = viewer.getPlugin(VirtualTourPlugin);
    const markers = viewer.getPlugin(MarkersPlugin);
    // The route arrow on the photo in view (the tour clears markers when it changes photo).
    const placeArrow = (id) => {
        if (markers.getMarkers().some((marker) => marker.id === ARROW_ID)) markers.removeMarker(ARROW_ID);
        const bearing = arrowFor(id);
        if (bearing !== null) markers.addMarker({ id: ARROW_ID, imageLayer: ARROW_IMAGE, position: groundArrow(bearing), opacity: 0.9 });
    };
    // A photo shown from its phone copy gets its full web copy swapped in once it is in view (photo-sharpen.js). The
    // texture is made without setPanorama, so a failed download shows no error, and swapped in place, so the view
    // doesn't move. The next photo starting to load (an arrow, Next spot) stops the download.
    const sharpener = createSharpener({
        download: (url, signal) =>
            fetch(url, { signal }).then((response) => {
                if (!response.ok) throw new Error(`The full photo answered ${response.status}.`);
                return response.blob();
            }),
        toTexture: async (blob, node) => {
            const url = URL.createObjectURL(blob);
            try {
                return await viewer.adapter.loadTexture(url, false, node.panoData, false);
            } finally {
                URL.revokeObjectURL(url);
            }
        },
        apply: (texture) => {
            viewer.renderer.setTexture(texture);
            viewer.renderer.setPanoramaPose(texture.panoData);
            viewer.needsUpdate();
        },
        dispose: (texture) => viewer.adapter.disposeTexture(texture),
        slow: () => isSlowConnection(navigator.connection),
    });
    viewer.addEventListener('panorama-load', () => sharpener.cancel());
    let currentId = startId;
    tour.addEventListener('node-changed', ({ node }) => {
        currentId = node.id;
        onNode(node.id);
        placeArrow(node.id);
        sharpener.sharpen(node).catch((error) => console.error('The full 360° photo could not be swapped in', error));
    });
    // A first photo that can't be downloaded never makes the viewer ready: fail instead of loading forever.
    try {
        await new Promise((resolve, reject) => {
            viewer.addEventListener('ready', resolve, { once: true });
            viewer.addEventListener('panorama-error', ({ error }) => reject(error ?? new Error('The photo could not be loaded.')), { once: true });
        });
    } catch (error) {
        sharpener.cancel();
        viewer.destroy();
        throw error;
    }
    viewer.addEventListener('panorama-error', () => onError());
    return {
        viewer,
        async show(id, nextYaw) {
            await tour.setCurrentNode(id, { rotation: false });
            placeArrow(id);
            viewer.rotate({ yaw: nextYaw * RADIANS, pitch: arrowFor(id) === null ? PITCH : ROUTE_PITCH });
        },
        // The route changed (a reroute): the arrow on the photo in view follows it.
        refreshArrow: () => placeArrow(currentId),
        destroy: () => {
            sharpener.cancel();
            viewer.destroy();
        },
    };
}
