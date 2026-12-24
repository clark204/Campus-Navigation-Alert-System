// The campus map as it was mapped (GET /api/map), in the colors of /navigate, to move, zoom and turn: the send form
// (alert-picker.js), where an alert is (alert-map.js), Saved places and the staff's Home (places-map.js), and the admin's
// Overview (overview-map.js), Map data (map-data-page.js), and Buildings and Rooms (buildings-page.js). css/campus-map.css.
import maplibregl from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import { loadMapData } from './map-data.js';
import { COLORS, METERS_PER_FLOOR } from './map-style.js';
import { circlePolygon } from './navigation/evacuation.js';
import { AFFECTED_TYPES } from './navigation/incident.js';
import { roofEdges } from './roof-edges.js';

export const { Marker } = maplibregl;
const ALARM_COLOR = '#B3121B';
const BEARING = -50; // the campus lies wide, as on /navigate
export const EMPTY = { type: 'FeatureCollection', features: [] };
const type = (...types) => ['in', ['get', 'type'], ['literal', types]];
const byZoom = (far, near) => ['interpolate', ['exponential', 2], ['zoom'], 16, far, 20, near];

function boundsOf(ring, grow = 0) {
    const [lngs, lats] = [0, 1].map((axis) => ring.map((point) => point[axis]));
    const [west, south, east, north] = [Math.min(...lngs), Math.min(...lats), Math.max(...lngs), Math.max(...lats)];
    const [dLng, dLat] = [(east - west) * grow, (north - south) * grow];
    return [[west - dLng, south - dLat], [east + dLng, north + dLat]];
}

function layers(solid) {
    const walkways = {
        id: 'walkways', type: 'line', source: 'paths',
        filter: ['==', ['coalesce', ['get', 'floor'], 1], 1], // the ground floor; corridors upstairs belong to /navigate
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: { 'line-color': ['match', ['get', 'type'], 'gate', COLORS.gate, COLORS.walkway], 'line-width': byZoom(2, 18) },
    };
    const buildings = solid
        ? {
              id: 'buildings', type: 'fill-extrusion', source: 'buildings', filter: type('building'),
              paint: {
                  'fill-extrusion-color': COLORS.building,
                  'fill-extrusion-height': ['*', ['coalesce', ['get', 'floors'], 1], METERS_PER_FLOOR],
                  'fill-extrusion-opacity': 0.95,
              },
          }
        : { id: 'buildings', type: 'fill', source: 'buildings', filter: type('building'), paint: { 'fill-color': COLORS.building, 'fill-outline-color': '#7f3229' } };
    const roof = ['*', ['coalesce', ['get', 'floors'], 1], METERS_PER_FLOOR];
    const edges = {
        id: 'roof-edges', type: 'fill-extrusion', source: 'roof-edges',
        paint: { 'fill-extrusion-color': '#6E241B', 'fill-extrusion-base': roof, 'fill-extrusion-height': ['+', roof, 0.15] },
    };
    return [
        { id: 'ground', type: 'background', paint: { 'background-color': COLORS.ground } },
        { id: 'campus', type: 'fill', source: 'buildings', filter: type('campus'), paint: { 'fill-color': COLORS.campus, 'fill-outline-color': '#7e9c6a' } },
        {
            id: 'grounds', type: 'fill', source: 'buildings', filter: type('evacuation', 'facility'),
            paint: { 'fill-color': ['match', ['get', 'type'], 'evacuation', COLORS.evacuation, COLORS.facility] },
        },
        ...(solid ? [walkways, buildings, edges] : [buildings, walkways]),
        {
            id: 'rooms', type: 'circle', source: 'entrances', minzoom: 18,
            paint: { 'circle-radius': 3.5, 'circle-color': COLORS.entrance, 'circle-stroke-color': '#fff', 'circle-stroke-width': 1.5 },
        },
    ];
}

/** "Whole campus" beside the zoom buttons: back to the first view. */
class WholeCampus {
    constructor(show) { this.show = show; }
    onAdd() {
        this.element = document.createElement('div');
        this.element.className = 'maplibregl-ctrl maplibregl-ctrl-group';
        this.element.innerHTML = '<button type="button" class="campus-map-whole" aria-label="Show the whole campus" title="Show the whole campus"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5"/></svg></button>';
        this.element.firstChild.addEventListener('click', this.show);
        return this.element;
    }
    onRemove() { this.element.remove(); }
}

/**
 * Puts the campus map in `container`. `solid` draws the buildings standing up. With `scrollPage` one finger and the mouse
 * wheel scroll the page, and two fingers or Ctrl and the wheel move the map (as an embedded Google map). `margin`: the
 * pixels around the campus when the whole of it shows.
 */
export async function createCampusMap(container, url, { solid = false, scrollPage = true, margin = 20 } = {}) {
    const data = await loadMapData(url);
    container.classList.add('campus-map');
    const ring = data.buildings.features.find((feature) => feature.properties.type === 'campus').geometry.coordinates[0];
    const map = new maplibregl.Map({
        container,
        style: {
            version: 8,
            sources: {
                ...Object.fromEntries(['buildings', 'paths', 'entrances'].map((name) => [name, { type: 'geojson', data: data[name] }])),
                ...(solid && { 'roof-edges': { type: 'geojson', data: roofEdges(data.buildings) } }),
            },
            layers: layers(solid),
        },
        bounds: boundsOf(ring),
        minZoom: 15,
        maxZoom: 21,
        maxPitch: 60,
        cooperativeGestures: scrollPage,
        attributionControl: false,
        locale: { 'Map.Title': 'Campus map' }, // what screen readers call it
    });
    await new Promise((resolve) => map.once('load', resolve));

    // fitBounds fits the box that points north; the outline as it is on the screen fits closer. With `ease` it goes there.
    const camera = () => ({ center: map.getCenter(), zoom: map.getZoom(), bearing: map.getBearing(), pitch: map.getPitch() });
    const showCampus = ({ ease = false } = {}) => {
        const before = camera();
        map.jumpTo({ center: map.getCenter(), bearing: BEARING, pitch: solid ? 45 : 0 });
        for (let i = 0; i < 3; i++) {
            const points = ring.map((point) => map.project(point));
            const [xs, ys] = ['x', 'y'].map((axis) => points.map((point) => point[axis]));
            const [left, right, top, bottom] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
            const room = Math.min((container.clientWidth - 2 * margin) / (right - left), (container.clientHeight - 2 * margin) / (bottom - top));
            map.jumpTo({ center: map.unproject([(left + right) / 2, (top + bottom) / 2]), zoom: map.getZoom() + Math.log2(room) });
        }
        if (!ease) return;
        const whole = camera();
        map.jumpTo(before);
        map.easeTo({ ...whole, duration: 700 }); // MapLibre itself leaves the motion out with reduced motion
    };
    showCampus();
    // Set after the first view: up front it makes the turned view throw inside MapLibre.
    map.setMaxBounds(boundsOf(ring, 2));
    // Bottom left: the one corner the campus never reaches in this view.
    map.addControl(new WholeCampus(showCampus), 'bottom-left');
    map.addControl(new maplibregl.NavigationControl({ visualizePitch: true }), 'bottom-left');
    // The view keeps the whole campus until someone moves the map (the sidebar opens, the phone turns).
    let moved = false;
    for (const event of ['dragstart', 'zoomstart', 'rotatestart']) map.on(event, ({ originalEvent }) => (moved ||= Boolean(originalEvent)));
    map.on('resize', () => moved || showCampus());

    // With a mouse: the name of the building pointed at.
    const name = Object.assign(document.createElement('span'), { className: 'campus-map-name', hidden: true });
    container.append(name);
    map.on('mousemove', ({ point }) => {
        const [found] = map.queryRenderedFeatures(point, { layers: ['buildings', 'grounds'] });
        name.hidden = !found;
        if (!found) return;
        name.textContent = found.properties.name;
        name.style.translate = `calc(${point.x}px - ${(point.x / container.clientWidth) * 100}%) calc(${point.y}px - 100% - 0.875rem)`;
    });
    map.on('mouseout', () => (name.hidden = true));

    return { map, data, showCampus };
}

/** Adds what an alert needs to a flat map. Returns show({ affected: building ids, pin: [lng, lat] or null, radius }). */
export function addAlertLayers(map) {
    const nothing = ['in', ['get', 'id'], ['literal', []]];
    map.addSource('danger', { type: 'geojson', data: EMPTY });
    // Under the walkways, so the way to a building stays readable.
    map.addLayer({ id: 'affected', type: 'fill', source: 'buildings', filter: nothing, paint: { 'fill-color': '#E5141F' } }, 'walkways');
    map.addLayer({ id: 'affected-outline', type: 'line', source: 'buildings', filter: nothing, layout: { 'line-join': 'round' }, paint: { 'line-color': '#3d0a10', 'line-width': 3.5 } });
    map.addLayer({ id: 'danger-fill', type: 'fill', source: 'danger', paint: { 'fill-color': ALARM_COLOR, 'fill-opacity': 0.18 } });
    map.addLayer({ id: 'danger-outline', type: 'line', source: 'danger', paint: { 'line-color': ALARM_COLOR, 'line-width': 2.5, 'line-dasharray': [2, 1.5] } });

    return ({ affected, pin, radius }) => {
        for (const layer of ['affected', 'affected-outline']) map.setFilter(layer, ['all', type(...AFFECTED_TYPES), ['in', ['get', 'id'], ['literal', affected]]]);
        // The buildings are brick red too: the others step back so the one that is hit stands out.
        map.setPaintProperty('buildings', 'fill-color', affected.length ? '#D3A294' : COLORS.building);
        map.getSource('danger').setData(pin && radius ? circlePolygon(pin, radius) : EMPTY);
    };
}

/**
 * Adds the walk from the Entrance Gate to a place. Returns { addDot(at, saved), show(points, name), hide() }; the points are
 * [lng, lat] from the gate to the place, and the line runs along them once when it is shown.
 */
export function addWalk(map, campus) {
    const GOING = '#581825';
    map.addSource('walk', { type: 'geojson', lineMetrics: true, data: EMPTY });
    const layout = { 'line-cap': 'round', 'line-join': 'round' };
    map.addLayer({ id: 'walk-edge', type: 'line', source: 'walk', layout, paint: { 'line-color': '#fff', 'line-width': 8 } });
    map.addLayer({ id: 'walk', type: 'line', source: 'walk', layout, paint: { 'line-width': 4.5 } });

    const element = (className, text = '') => Object.assign(document.createElement('span'), { className, textContent: text });
    // A name leans to the middle of the map, so it is not cut off at the side.
    const lean = (at) => {
        const share = map.project(at).x / map.getContainer().clientWidth;
        return share < 0.25 ? '-left' : share > 0.75 ? '-right' : '';
    };
    const gate = campus.toLngLat(campus.gate.at);
    new Marker({ element: element('campus-map-dot campus-map-gate') }).setLngLat(gate).addTo(map);
    // Above the gate: the walks go down from it.
    new Marker({ element: element('campus-map-place campus-map-gate-name', campus.gate.name), anchor: `bottom${lean(gate)}`, offset: [0, -10] }).setLngLat(gate).addTo(map);

    let label = null;
    let frame = 0;
    const draw = (part) => map.setPaintProperty('walk', 'line-gradient', ['step', ['line-progress'], GOING, part * 1.01, 'rgba(88, 24, 37, 0)']);
    const hide = () => {
        cancelAnimationFrame(frame);
        label?.remove();
        map.getSource('walk').setData(EMPTY);
    };

    return {
        hide,
        addDot(at, saved) {
            const dot = element('campus-map-dot');
            dot.toggleAttribute('data-saved', saved);
            return new Marker({ element: dot }).setLngLat(at).addTo(map);
        },
        show(points, name) {
            hide();
            const at = points.at(-1);
            label = new Marker({ element: element('campus-map-place', name), anchor: `bottom${lean(at)}`, offset: [0, -14] }).setLngLat(at).addTo(map);
            map.getSource('walk').setData({ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: points } });
            if (matchMedia('(prefers-reduced-motion: reduce)').matches) return draw(1);
            const began = performance.now();
            const step = (now) => {
                const part = Math.min(1, Math.max(0, (now - began) / 600));
                draw(1 - (1 - part) ** 2);
                if (part < 1) frame = requestAnimationFrame(step);
            };
            step(began);
        },
    };
}

/**
 * Adds a way to light parts of a solid map up: they turn gold and the other buildings step back. Returns show({ codes,
 * rooms: [{ at, count }], inside, name, at, lift, among }): `inside` makes the buildings see-through, and the name stands
 * `lift` pixels above `at`. With no codes, `among` are the buildings that don't step back.
 */
export function addHighlight(map, data) {
    const [GOLD, EDGE, FADED] = ['#F0B429', '#581825', '#D9B5AA'];
    const nothing = ['in', ['get', 'id'], ['literal', []]];
    const layout = { 'line-cap': 'round', 'line-join': 'round' };
    map.addSource('stairs', { type: 'geojson', data: data.stairs });
    map.addLayer({ id: 'on-grounds', type: 'fill', source: 'buildings', filter: nothing, paint: { 'fill-color': GOLD } }, 'walkways');
    // The campus itself only gets a gold edge: gold all over would hide what is on it.
    const edge = (campus, others) => ['match', ['get', 'type'], 'campus', campus, others];
    map.addLayer({ id: 'on-grounds-edge', type: 'line', source: 'buildings', filter: nothing, layout, paint: { 'line-color': edge(GOLD, EDGE), 'line-width': edge(6, 2.5) } }, 'buildings');
    map.addLayer({ id: 'on-paths-edge', type: 'line', source: 'paths', filter: nothing, layout, paint: { 'line-color': EDGE, 'line-width': byZoom(8, 22) } }, 'buildings');
    map.addLayer({ id: 'on-paths', type: 'line', source: 'paths', filter: nothing, layout, paint: { 'line-color': GOLD, 'line-width': byZoom(4, 18) } }, 'buildings');
    // A little higher than its building, or it would be hidden in it.
    map.addLayer({
        id: 'on-stairs', type: 'fill-extrusion', source: 'stairs', filter: nothing,
        paint: { 'fill-extrusion-color': GOLD, 'fill-extrusion-height': ['*', ['coalesce', ['get', 'floors'], 1], METERS_PER_FLOOR + 0.6] },
    }, 'rooms');

    let markers = [];
    const mark = (at, className, text, options) => {
        const element = Object.assign(document.createElement('span'), { className, textContent: text });
        markers.push(new Marker({ element, ...options }).setLngLat(at).addTo(map));
    };

    return ({ codes, rooms = [], inside = false, name, at, lift, among }) => {
        const isOne = (ids) => ['in', ['get', 'id'], ['literal', ids]];
        const chosen = isOne(codes);
        const others = among ? ['case', isOne(among), COLORS.building, FADED] : COLORS.building;
        map.setFilter('on-grounds', ['all', chosen, ['!', type('building', 'campus')]]);
        map.setFilter('on-grounds-edge', ['all', chosen, ['!', type('building')]]);
        for (const layer of ['on-paths-edge', 'on-paths', 'on-stairs']) map.setFilter(layer, chosen);
        map.setPaintProperty('buildings', 'fill-extrusion-color', codes.length ? ['case', chosen, GOLD, FADED] : others);
        map.setPaintProperty('buildings', 'fill-extrusion-opacity', inside ? 0.45 : 0.95);

        for (const marker of markers) marker.remove();
        markers = [];
        for (const { at: spot, count } of rooms) mark(spot, 'map-room', count > 1 ? count : '');
        if (name) mark(at, 'campus-map-place', name, { anchor: 'bottom', offset: [0, -lift] });
    };
}

/** The pin of an alert; its tip is the place. */
export function alertPin(options = {}) {
    const element = document.createElement('div');
    element.className = 'alert-pin';
    element.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 22s-7-6.4-7-12a7 7 0 0 1 14 0c0 5.6-7 12-7 12z"/><circle cx="12" cy="10" r="2.6"/></svg>';
    return new Marker({ element, anchor: 'bottom', offset: [0, 4], ...options });
}
