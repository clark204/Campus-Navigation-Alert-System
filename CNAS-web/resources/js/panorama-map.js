// 360° photo points on a MapLibre map: the street view screen over /navigate, laid out like Google Maps' street view.
//   Phones (under 768 px): the photo on the top 55%, a campus map below it (centred on the photo, its lit walkways, a
//     blue dot with a view cone that turns as the photo is dragged, the route while navigating) and a small sheet
//     with the place name, the date and Share. The expand button gives the photo the whole screen.
//   Wider screens: the photo fills the screen; a round mini-map at the top right grows into a bigger map panel.
// Both: a pill with the place name and month at the top left, ⋮ (Share, Report a problem) and ✕ at the top right,
// white chevrons on the ground to walk. A tap on a lit walkway on the map jumps to the nearest photo there.
// The photos have no markers on the main map: /navigate opens one from a tap on a lit walkway (street view mode), from
// the route, or from a shared link (?photo=). The viewer library (Photo Sphere Viewer, with three.js) is only
// downloaded when a photo is first opened; so is the map of this screen.
import maplibregl from 'maplibre-gl';
import { namedBuildings } from './navigation/ahead.js';
import { meters } from './navigation/geo.js';
import { coverageLines, photoAtTap, photoPlaceName, TAP_PIXELS } from './navigation/street-view.js';
import { loadViewer } from './panorama-viewer.js';
import { createViewerSession, panoramasFrom, photoReportText, photoShareUrl, REPORT_TOPIC, takenLabel, viewCone } from './panoramas.js';
import { walkLinks } from './photo-links.js';

const BLUE = '#1a73e8';
// The map of this screen: close enough to see the walkway and the buildings beside it.
const PHOTO_ZOOM = 18.6;
const CONE_RADIUS = 56;
const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const wide = window.matchMedia('(min-width: 768px)');

const icon = (path, size = 'size-5') =>
    `<svg viewBox="0 0 24 24" class="${size}" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${path}</svg>`;
const ICONS = {
    close: '<path d="M6 6l12 12M18 6 6 18"/>',
    more: '<circle cx="12" cy="5" r="1.4" fill="currentColor" stroke="none"/><circle cx="12" cy="12" r="1.4" fill="currentColor" stroke="none"/><circle cx="12" cy="19" r="1.4" fill="currentColor" stroke="none"/>',
    share: '<path d="M12 15V3M7.5 7.5 12 3l4.5 4.5"/><path d="M5 12v7a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-7"/>',
    flag: '<path d="M5 21V4M5 4h11l-2 4 2 4H5"/>',
    expand: '<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/>',
    shrink: '<path d="M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    minus: '<path d="M5 12h14"/>',
    chevron: '<path d="m6 9 6 6 6-6"/>',
};
// Round, dark and see-through, like Google's: readable over any photo.
const ROUND = 'grid size-10 shrink-0 place-items-center rounded-full bg-neutral-900/65 text-white shadow-md backdrop-blur-sm transition hover:bg-neutral-900/85 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white';
const show = (element, on) => (element.hidden = !on);

// The cone: a wedge `width` degrees wide pointing up from the middle of its box (the photo spot), fading outwards.
function conePath(width) {
    const half = (Math.min(width, 179) / 2) * (Math.PI / 180);
    const c = CONE_RADIUS;
    const [x1, y1] = [c - Math.sin(half) * c, c - Math.cos(half) * c];
    const [x2, y2] = [c + Math.sin(half) * c, c - Math.cos(half) * c];
    return `M${c} ${c} L${x1.toFixed(2)} ${y1.toFixed(2)} A${c} ${c} 0 0 1 ${x2.toFixed(2)} ${y2.toFixed(2)} Z`;
}

function spotElement() {
    const element = document.createElement('div');
    element.className = 'pointer-events-none relative';
    element.style.width = `${CONE_RADIUS * 2}px`;
    element.style.height = `${CONE_RADIUS * 2}px`;
    element.innerHTML = `
        <svg data-sv-cone viewBox="0 0 ${CONE_RADIUS * 2} ${CONE_RADIUS * 2}" class="absolute inset-0" aria-hidden="true">
            <defs><radialGradient id="sv-cone-fill" cx="50%" cy="50%" r="50%"><stop offset="0" stop-color="${BLUE}" stop-opacity="0.85"/><stop offset="1" stop-color="${BLUE}" stop-opacity="0.2"/></radialGradient></defs>
            <path d="${conePath(60)}" fill="url(#sv-cone-fill)"/>
        </svg>
        <span class="absolute top-1/2 left-1/2 size-4 -translate-x-1/2 -translate-y-1/2 rounded-full border-[3px] border-white bg-[#1a73e8] shadow-md"></span>`;
    return element;
}

function pinElement(color) {
    const element = document.createElement('div');
    element.className = 'pointer-events-none drop-shadow';
    element.innerHTML = `<svg viewBox="0 0 24 24" class="size-7" fill="${color}" stroke="#fff" stroke-width="1.5" aria-hidden="true"><path d="M12 22s-7-6.4-7-12a7 7 0 0 1 14 0c0 5.6-7 12-7 12z"/><circle cx="12" cy="10" r="2.5" fill="#fff"/></svg>`;
    return element;
}

// The screen itself. `actions`: { close, next, retry, zoomIn, zoomOut, share(point), report(point) | null }.
function overlay(actions) {
    const root = document.createElement('div');
    root.hidden = true;
    root.dataset.panoramaOverlay = '';
    root.dataset.layout = 'split';
    root.setAttribute('role', 'dialog');
    root.setAttribute('aria-modal', 'true');
    root.setAttribute('aria-label', '360° photo');
    root.className = 'group/sv fixed inset-0 z-[1000] flex flex-col overflow-hidden bg-neutral-950 text-white md:block';
    const nextButton = (where) => `
        <button type="button" data-panorama-next data-next-where="${where}" hidden
            class="rounded-full bg-white px-5 py-2.5 text-sm font-semibold text-neutral-900 shadow-lg transition hover:bg-white/85 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary">
            Next spot
        </button>`;
    root.innerHTML = `
        <div data-sv-photo class="relative min-h-0 shrink-0 basis-[55%] group-data-[layout=full]/sv:flex-1 group-data-[layout=full]/sv:basis-auto md:absolute md:inset-0">
            <div data-panorama-viewer class="absolute inset-0"></div>

            <div data-panorama-failed hidden class="absolute inset-0 grid place-content-center justify-items-center gap-4 bg-neutral-950 p-6 text-center">
                <p class="max-w-xs text-sm text-white/85">Couldn't load the photo. Check your connection.</p>
                <button type="button" data-panorama-retry class="rounded-full bg-white px-6 py-2.5 text-sm font-semibold text-neutral-900 transition hover:bg-white/85 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white">Retry</button>
            </div>

            <div class="pointer-events-none absolute inset-x-0 top-0 flex items-start gap-2 p-3 pt-[max(.75rem,env(safe-area-inset-top))] md:pr-[212px] md:group-data-[map=big]/sv:pr-[calc(min(440px,42vw)+2rem)]">
                <div class="pointer-events-auto min-w-0 max-w-[min(26rem,100%)] flex-initial rounded-2xl bg-neutral-900/70 px-4 py-2 shadow-md backdrop-blur-sm">
                    <p data-sv-pill-name class="truncate text-[15px] leading-5 font-semibold"></p>
                    <p data-sv-pill-date class="truncate text-xs leading-4 text-white/70"></p>
                </div>
                <div class="relative ml-auto flex shrink-0 gap-2">
                    <button type="button" data-sv-menu-button aria-haspopup="menu" aria-expanded="false" aria-label="More options" class="pointer-events-auto ${ROUND}">${icon(ICONS.more)}</button>
                    <button type="button" data-panorama-close aria-label="Close 360° photo" class="pointer-events-auto ${ROUND}">${icon(ICONS.close)}</button>
                    <div data-sv-menu hidden role="menu" aria-label="Photo options"
                        class="pointer-events-auto absolute top-12 right-0 z-10 w-64 overflow-hidden rounded-xl bg-white py-1 text-sm text-neutral-900 shadow-2xl">
                        <button type="button" role="menuitem" data-sv-share class="flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-neutral-100 focus-visible:bg-neutral-100 focus-visible:outline-none">${icon(ICONS.share, 'size-5 text-neutral-500')}Share link to this spot</button>
                        <button type="button" role="menuitem" data-sv-report class="flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-neutral-100 focus-visible:bg-neutral-100 focus-visible:outline-none">${icon(ICONS.flag, 'size-5 text-neutral-500')}Report a problem with this photo</button>
                    </div>
                </div>
            </div>

            <div data-sv-guide-wide hidden aria-live="polite" class="pointer-events-none absolute top-[5.25rem] left-3 hidden max-w-sm rounded-2xl bg-neutral-900/70 px-4 py-2.5 shadow-md backdrop-blur-sm md:block">
                <p data-sv-guide-text class="text-sm leading-snug font-semibold"></p>
                <p data-sv-guide-caption class="mt-0.5 text-sm leading-snug text-white/85"></p>
            </div>

            <p data-sv-toast hidden role="status" class="pointer-events-none absolute bottom-16 left-1/2 -translate-x-1/2 rounded-full bg-neutral-900/85 px-4 py-2 text-sm font-semibold whitespace-nowrap shadow-lg"></p>

            <div class="pointer-events-none absolute inset-x-0 bottom-0 hidden justify-center p-3 pb-[max(.75rem,env(safe-area-inset-bottom))] group-data-[layout=full]/sv:flex md:flex">
                <span class="pointer-events-auto">${nextButton('photo')}</span>
            </div>

            <button type="button" data-sv-expand aria-pressed="false" aria-label="Show the photo full screen"
                class="absolute right-3 bottom-3 mb-[env(safe-area-inset-bottom)] ${ROUND} md:hidden">${icon(ICONS.expand)}</button>

            <div class="absolute right-3 bottom-3 hidden flex-col overflow-hidden rounded-full bg-neutral-900/65 shadow-md backdrop-blur-sm md:flex">
                <button type="button" data-sv-zoom-in aria-label="Zoom in" class="grid size-10 place-items-center text-white transition hover:bg-neutral-900/80 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-white">${icon(ICONS.plus)}</button>
                <span class="mx-2 h-px bg-white/25" aria-hidden="true"></span>
                <button type="button" data-sv-zoom-out aria-label="Zoom out" class="grid size-10 place-items-center text-white transition hover:bg-neutral-900/80 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-white">${icon(ICONS.minus)}</button>
            </div>
        </div>

        <div data-sv-map-box
            class="relative min-h-0 flex-1 overflow-hidden bg-[#d5e8c3] text-neutral-900 group-data-[layout=full]/sv:hidden md:absolute md:top-[max(.75rem,env(safe-area-inset-top))] md:right-3 md:size-[180px] md:flex-none md:rounded-full md:shadow-xl md:ring-[3px] md:ring-white md:group-data-[layout=full]/sv:block md:group-data-[map=big]/sv:h-[min(340px,50vh)] md:group-data-[map=big]/sv:w-[min(440px,42vw)] md:group-data-[map=big]/sv:rounded-2xl motion-safe:md:transition-[width,height,border-radius] motion-safe:md:duration-200">
            <div data-sv-map class="h-full w-full" role="region" aria-label="Map of where this photo is"></div>
            <button type="button" data-sv-map-grow aria-label="Show a bigger map" class="absolute inset-0 hidden cursor-zoom-in rounded-full focus-visible:outline-3 focus-visible:-outline-offset-3 focus-visible:outline-[#1a73e8] md:block md:group-data-[map=big]/sv:hidden"></button>
            <button type="button" data-sv-map-shrink aria-label="Show a smaller map" class="absolute top-2 left-2 hidden size-9 place-items-center rounded-full bg-white text-neutral-700 shadow-md transition hover:bg-neutral-100 md:group-data-[map=big]/sv:grid">${icon(ICONS.shrink, 'size-4')}</button>
            <p data-sv-map-toast hidden role="status" class="pointer-events-none absolute top-3 left-1/2 -translate-x-1/2 rounded-full bg-neutral-900/85 px-3 py-1.5 text-xs font-semibold whitespace-nowrap text-white shadow-lg">No photo here</p>
        </div>

        <section data-sv-sheet aria-label="About this photo"
            class="shrink-0 rounded-t-2xl bg-white pb-[max(.75rem,env(safe-area-inset-bottom))] text-neutral-900 shadow-[0_-6px_20px_rgba(0,0,0,.18)] group-data-[layout=full]/sv:hidden md:hidden">
            <button type="button" data-sv-sheet-toggle aria-expanded="true" aria-label="Hide photo details" class="flex w-full justify-center pt-2 pb-1.5 focus-visible:outline-none">
                <span class="h-1 w-10 rounded-full bg-neutral-300" aria-hidden="true"></span>
            </button>
            <div class="flex items-start gap-3 px-4">
                <div class="min-w-0 flex-1">
                    <h2 data-sv-sheet-name class="truncate text-lg leading-6 font-semibold"></h2>
                    <p data-sv-sheet-date class="text-sm text-neutral-500"></p>
                </div>
                <button type="button" data-sv-share aria-label="Share link to this spot"
                    class="grid size-10 shrink-0 place-items-center rounded-full border border-neutral-300 text-[#1a73e8] transition hover:bg-neutral-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1a73e8]">${icon(ICONS.share)}</button>
            </div>
            <div data-sv-sheet-more class="grid gap-3 px-4 pt-2">
                <div data-sv-guide-sheet hidden aria-live="polite" class="rounded-xl bg-neutral-100 px-3 py-2">
                    <p data-sv-guide-text class="text-sm leading-snug font-semibold"></p>
                    <p data-sv-guide-caption class="mt-0.5 text-sm leading-snug text-neutral-600"></p>
                </div>
                <div class="flex items-center gap-3">
                    <p data-sv-hint class="flex-1 text-xs leading-snug text-neutral-500"></p>
                    ${nextButton('sheet').replace('bg-white px-5 py-2.5 text-sm font-semibold text-neutral-900 shadow-lg transition hover:bg-white/85', 'bg-primary px-5 py-2.5 text-sm font-semibold text-white shadow transition hover:bg-primary-hover')}
                </div>
            </div>
        </section>`;
    document.body.append(root);

    const $ = (selector) => root.querySelector(selector);
    const $$ = (selector) => [...root.querySelectorAll(selector)];
    const failed = $('[data-panorama-failed]');
    const close = $('[data-panorama-close]');
    const menuButton = $('[data-sv-menu-button]');
    const menu = $('[data-sv-menu]');
    const expand = $('[data-sv-expand]');
    const toast = $('[data-sv-toast]');
    const sheetToggle = $('[data-sv-sheet-toggle]');
    const report = $('[data-sv-report]');
    let returnFocus = null;
    let current = null;
    let toastTimer = 0;
    let mapToastTimer = 0;

    const setMenu = (open) => {
        menu.hidden = !open;
        menuButton.setAttribute('aria-expanded', String(open));
        if (open) menu.querySelector('[role=menuitem]:not([hidden])')?.focus();
    };
    const say = (text) => {
        toast.textContent = text;
        toast.hidden = false;
        clearTimeout(toastTimer);
        toastTimer = setTimeout(() => (toast.hidden = true), 2200);
    };
    const setLayout = (layout) => {
        root.dataset.layout = layout;
        const full = layout === 'full';
        expand.setAttribute('aria-pressed', String(full));
        expand.setAttribute('aria-label', full ? 'Show the map again' : 'Show the photo full screen');
        expand.innerHTML = icon(full ? ICONS.shrink : ICONS.expand);
        actions.layoutChanged();
    };

    close.addEventListener('click', () => actions.close());
    $$('[data-panorama-next]').forEach((button) => button.addEventListener('click', () => actions.next()));
    $('[data-panorama-retry]').addEventListener('click', () => {
        failed.hidden = true;
        actions.retry();
    });
    menuButton.addEventListener('click', () => setMenu(menu.hidden));
    $$('[data-sv-share]').forEach((button) =>
        button.addEventListener('click', async () => {
            setMenu(false);
            if (current) say(await actions.share(current));
        }),
    );
    report.addEventListener('click', () => {
        setMenu(false);
        if (current) actions.report(current);
    });
    expand.addEventListener('click', () => setLayout(root.dataset.layout === 'full' ? 'split' : 'full'));
    $('[data-sv-zoom-in]').addEventListener('click', () => actions.zoomIn());
    $('[data-sv-zoom-out]').addEventListener('click', () => actions.zoomOut());
    sheetToggle.addEventListener('click', () => {
        const open = sheetToggle.getAttribute('aria-expanded') !== 'true';
        sheetToggle.setAttribute('aria-expanded', String(open));
        sheetToggle.setAttribute('aria-label', open ? 'Hide photo details' : 'Show photo details');
        $('[data-sv-sheet-more]').hidden = !open;
        $('[data-sv-sheet-date]').hidden = !open;
        actions.layoutChanged();
    });
    root.addEventListener('keydown', (event) => {
        if (event.key !== 'Escape') return;
        event.stopPropagation();
        if (!menu.hidden) {
            setMenu(false);
            menuButton.focus();
        } else actions.close();
    });
    root.addEventListener('pointerdown', (event) => {
        if (!menu.hidden && !event.target.closest('[data-sv-menu], [data-sv-menu-button]')) setMenu(false);
    });
    report.hidden = !actions.report;

    return {
        root,
        container: $('[data-panorama-viewer]'),
        mapContainer: $('[data-sv-map]'),
        mapBox: $('[data-sv-map-box]'),
        say,
        mapToast(text) {
            const note = $('[data-sv-map-toast]');
            note.textContent = text;
            note.hidden = false;
            clearTimeout(mapToastTimer);
            mapToastTimer = setTimeout(() => (note.hidden = true), 2000);
        },
        setBigMap(big) {
            if (big) root.dataset.map = 'big';
            else delete root.dataset.map;
            actions.layoutChanged();
        },
        // `point` is the photo with its place name and month ({ ...point, place, month }).
        show(point, guide) {
            current = point;
            root.setAttribute('aria-label', `360° photo: ${point.place}`);
            $('[data-sv-pill-name]').textContent = point.place;
            $('[data-sv-sheet-name]').textContent = point.place;
            const date = point.month ? `Photo taken ${point.month}` : '';
            $('[data-sv-pill-date]').textContent = point.month ?? '';
            show($('[data-sv-pill-date]'), Boolean(point.month));
            $('[data-sv-sheet-date]').textContent = date;
            for (const box of $$('[data-sv-guide-wide], [data-sv-guide-sheet]')) {
                box.hidden = !guide?.text && !guide?.caption;
                box.querySelector('[data-sv-guide-text]').textContent = guide?.text ?? '';
                const caption = box.querySelector('[data-sv-guide-caption]');
                caption.textContent = guide?.caption ?? '';
                caption.hidden = !guide?.caption;
            }
            $('[data-sv-hint]').textContent = guide
                ? 'The big arrow on the ground shows your route.'
                : 'Drag the photo to look around. Tap a white arrow to walk, or a blue line on the map to jump there.';
            $$('[data-panorama-next]').forEach((button) => (button.hidden = !guide?.nextId));
            if (root.hidden) {
                returnFocus = document.activeElement;
                failed.hidden = true;
                setMenu(false);
                root.dataset.layout = 'split';
                delete root.dataset.map;
                root.hidden = false;
                document.documentElement.classList.add('overflow-hidden');
                close.focus();
            }
        },
        hide() {
            root.hidden = true;
            current = null;
            setMenu(false);
            document.documentElement.classList.remove('overflow-hidden');
            returnFocus?.focus?.();
        },
        fail() {
            failed.hidden = false;
        },
    };
}

/*
 * The map on the street view screen. `style` is /navigate's map style (the same campus look); `coverage` is
 * street-view.js's lit walkways; `pick(point)` opens a photo from a tap on a lit walkway; `routeShape()` gives
 * { lines: [[lng, lat]…], color, destination } while there is a route (null otherwise).
 */
function photoMap(ui, { style, coverage: coverageNow, pick, routeShape }) {
    let map = null;
    let ready = null;
    let photo = null;
    let lastWidth = 0;
    const spot = new maplibregl.Marker({ element: spotElement(), rotationAlignment: 'map', pitchAlignment: 'map' });
    let pin = null;

    const big = () => ui.root.dataset.map === 'big';

    function start() {
        map = new maplibregl.Map({
            container: ui.mapContainer,
            style: style(),
            center: photo.coord,
            zoom: PHOTO_ZOOM,
            minZoom: 16,
            maxZoom: 21,
            pitch: 0,
            bearing: 0,
            dragRotate: false,
            pitchWithRotate: false,
            touchPitch: false,
            attributionControl: false,
        });
        map.touchZoomRotate.disableRotation();
        ready = new Promise((resolve) => map.once('load', resolve)).then(() => {
            // Room dots would crowd the walkway the photo is on.
            if (map.getLayer('entrances')) map.setLayoutProperty('entrances', 'visibility', 'none');
            // Only the walkways with photos are lit here, the same as street view mode on the main map.
            map.addSource('sv-lit', { type: 'geojson', data: coverageLines(coverageNow(), 1) });
            map.addSource('sv-route', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
            map.addLayer({ id: 'sv-route-casing', type: 'line', source: 'sv-route', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#ffffff', 'line-width': ['interpolate', ['exponential', 2], ['zoom'], 16, 5, 20, 24] } });
            map.addLayer({ id: 'sv-route', type: 'line', source: 'sv-route', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#581825', 'line-width': ['interpolate', ['exponential', 2], ['zoom'], 16, 3, 20, 16] } });
            map.addLayer({ id: 'sv-lit-casing', type: 'line', source: 'sv-lit', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#ffffff', 'line-width': ['interpolate', ['exponential', 2], ['zoom'], 16, 5, 20, 22] } });
            map.addLayer({ id: 'sv-lit', type: 'line', source: 'sv-lit', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': BLUE, 'line-opacity': 0.85, 'line-width': ['interpolate', ['exponential', 2], ['zoom'], 16, 3, 20, 16] } });
            drawRoute();
        });
        const metersPer = (point, pixels) => {
            const a = map.unproject(point);
            const b = map.unproject([point.x + pixels, point.y]);
            return meters([a.lng, a.lat], [b.lng, b.lat]);
        };
        const photoAt = (event) => photoAtTap(coverageNow(), [event.lngLat.lng, event.lngLat.lat], { toleranceMeters: metersPer(event.point, TAP_PIXELS), floor: 1 });
        map.on('click', (event) => {
            const found = photoAt(event);
            if (found && found.id !== photo?.id) pick(found);
            // The big map on a wide screen: a tap off the lit walkways makes it small again.
            else if (!found && wide.matches && big()) ui.setBigMap(false);
            else if (!found) ui.mapToast('No photo here');
        });
        map.on('mousemove', (event) => (map.getCanvas().style.cursor = photoAt(event) ? 'pointer' : ''));
    }

    function drawRoute() {
        if (!map?.getSource('sv-route')) return;
        const shape = routeShape();
        map.getSource('sv-route').setData({
            type: 'FeatureCollection',
            features: (shape?.lines ?? []).map((coordinates) => ({ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates } })),
        });
        if (shape) map.setPaintProperty('sv-route', 'line-color', shape.color);
        pin?.remove();
        pin = shape?.destination ? new maplibregl.Marker({ element: pinElement(shape.color), anchor: 'bottom' }).setLngLat(shape.destination).addTo(map) : null;
    }

    return {
        show(point) {
            photo = point;
            if (!map) start();
            spot.setLngLat(point.coord).addTo(map);
            map.resize();
            const to = { center: point.coord, zoom: Math.max(map.getZoom(), 17.5) };
            if (reducedMotion()) map.jumpTo(to);
            else map.easeTo({ ...to, duration: 450 });
            ready.then(drawRoute);
        },
        // The cone turns with the photo (panoramas.js viewCone: the same rule as the app's).
        view({ yaw, fov }) {
            const cone = viewCone(yaw, fov);
            spot.setRotation(cone.bearing);
            if (Math.abs(cone.width - lastWidth) >= 1) {
                lastWidth = cone.width;
                spot.getElement().querySelector('[data-sv-cone] path').setAttribute('d', conePath(cone.width));
            }
        },
        resize() {
            if (!map) return;
            map.resize();
            if (photo) map.jumpTo({ center: photo.coord });
        },
    };
}

// Sets up the viewer for the photos of `map` and returns { points, open(id, { yaw, guide }), session, placeOf(id) }.
// Nothing is added when the map has no photos shown to users. `guide` (see createViewerSession) opens a photo on a
// route facing the way the route goes. The arrows between photos follow the walkway `graph` (photo-links.js;
// `landmarks` names the walkways for their labels); without a graph, nearest photos. `screen` sets up the map of the
// street view screen: { style(), coverage() (street-view.js streetViewCoverage), buildings, pick(point, yaw),
// routeShape(), reportUrl }; pick gets the way the photo looks now, so the next one can open facing about the same way.
export function addPanoramas(map, collection, { graph = null, landmarks = null, screen = null } = {}) {
    const points = panoramasFrom(collection);
    const links = walkLinks(graph, points, { landmarks });
    const named = namedBuildings(screen?.buildings, landmarks ?? {});
    const byId = new Map(points.map((point, index) => [point.id, { ...point, place: photoPlaceName(point, named, index), month: takenLabel(point.taken) }]));
    let session = null;
    let photoView = null;
    let lastView = null;

    const shareText = async (point) => {
        const url = photoShareUrl(location.origin, point.id, lastView?.yaw ?? null);
        try {
            if (navigator.share) {
                await navigator.share({ title: `${point.place} · 360° photo`, url });
                return 'Link shared';
            }
            await navigator.clipboard.writeText(url);
            return 'Link copied';
        } catch (error) {
            if (error?.name === 'AbortError') return '';
            return 'Couldn’t copy the link';
        }
    };
    const report = screen?.reportUrl
        ? (point) => {
              const url = new URL(screen.reportUrl, location.origin);
              url.searchParams.set('topic', REPORT_TOPIC);
              url.searchParams.set('message', photoReportText(point.place, point.id));
              window.open(url, '_blank', 'noopener');
          }
        : null;

    let ui = null;
    if (points.length) {
        ui = overlay({
            close: () => session.close(),
            next: () => session.next(),
            retry: () => session.retry(),
            zoomIn: () => session.zoomIn(),
            zoomOut: () => session.zoomOut(),
            share: shareText,
            report,
            layoutChanged: () => requestAnimationFrame(() => photoView?.resize()),
        });
        if (screen) {
            photoView = photoMap(ui, { ...screen, pick: (point) => screen.pick(point, lastView?.yaw ?? 0) });
            ui.root.querySelector('[data-sv-map-grow]').addEventListener('click', () => ui.setBigMap(true));
            ui.root.querySelector('[data-sv-map-shrink]').addEventListener('click', () => ui.setBigMap(false));
            wide.addEventListener('change', () => photoView.resize());
        } else {
            ui.mapBox.hidden = true;
        }
    }
    const viewerUi = ui && {
        container: ui.container,
        show(point, guide) {
            const shown = byId.get(point.id) ?? point;
            ui.show(shown, guide);
            photoView?.show(shown);
            if (lastView) photoView?.view(lastView);
        },
        hide: () => ui.hide(),
        fail: () => ui.fail(),
        view(view) {
            lastView = view;
            photoView?.view(view);
        },
    };
    session = createViewerSession({ points, links, load: (container, options) => loadViewer(container, { ...options, navbar: false }), ui: viewerUi });

    // The viewer opens facing the way the map is turned, so what is ahead on the map is ahead in the photo.
    const open = (id, options = {}) => session.open(id, { yaw: map.getBearing(), ...options });

    return { points, session, open, placeOf: (id) => byId.get(id)?.place ?? null };
}
