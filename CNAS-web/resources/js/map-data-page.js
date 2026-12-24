// Admin > Map data (admin/map-data-page): the campus as it is now, with what the legend or the result of an import names
// lit up on it, and the file that is brought back. Download, import and the result work without this. css/map-data.css.
import { sizeText } from './cor-import.js';

const MAX_BYTES = 20 * 1024 * 1024;

/** What the server would refuse for sure, in the words of ImportCampusMapRequest, or ''. */
export function fileProblem({ name, size }) {
    if (!/\.geojson$/i.test(name)) return 'The map must be a .geojson file.';
    return size > MAX_BYTES ? 'The campus.geojson file must be 20 MB or smaller.' : '';
}

/** Where each kind is in the map data, by the same rules as CampusMap::counts(). */
const PARTS = {
    building: ['buildings', ({ type }) => type === 'building'],
    room: ['entrances', () => true],
    walkway: ['paths', ({ type, floor = 1 }) => type === 'walkway' && floor === 1],
    gate: ['paths', ({ type }) => type === 'gate'],
    stair: ['stairs', () => true],
};

export function codesOf(data, part) {
    const [list, counts] = PARTS[part];
    return data[list].features.map(({ properties }) => properties).filter(counts).map(({ id }) => id);
}

const featureOf = (data, code) =>
    [data.buildings, data.paths, data.entrances, data.stairs].flatMap(({ features }) => features).find(({ properties }) => properties.id === code);

/** [lng, lat] of a room, or the middle of the corners of a shape or the points of a line. */
export function placeOf(data, code) {
    const geometry = featureOf(data, code)?.geometry;
    if (!geometry) return null;
    const { type, coordinates } = geometry;
    const points = type === 'Point' ? [coordinates] : type === 'Polygon' ? coordinates[0].slice(1) : coordinates;
    return [0, 1].map((axis) => points.reduce((sum, point) => sum + point[axis], 0) / points.length);
}

/** Rooms above each other are on the same spot: one dot with their number. */
export function roomSpots(data, codes) {
    const spots = new Map();
    for (const { properties, geometry } of data.entrances.features) {
        if (!codes.includes(properties.id)) continue;
        const key = geometry.coordinates.map((degrees) => degrees.toFixed(6)).join();
        const spot = spots.get(key) ?? { at: geometry.coordinates, count: 0 };
        spot.count += 1;
        spots.set(key, spot);
    }
    return [...spots.values()];
}

export async function initMapDataPage(root) {
    const form = root.querySelector('[data-map-import]');
    if (form) initFile(form);

    const container = root.querySelector('[data-campus]');
    const buttons = root.querySelectorAll('[data-part], [data-item]');
    const allow = (ready) => buttons.forEach((button) => (button.disabled = !ready));
    allow(false); // until there is a map to show it on
    try {
        const { addHighlight, createCampusMap } = await import('./campus-map.js');
        const campus = await createCampusMap(container, root.dataset.mapUrl, { solid: true });
        connectParts(root, campus, addHighlight(campus.map, campus.data));
        allow(true);
    } catch (error) {
        console.error('Campus map failed to load', error);
        container.closest('.map-data-campus').setAttribute('data-failed', '');
    }
}

/** The legend and the names in the result: one is pressed at a time, and a second press lets go of it. */
export function connectParts(root, { map, data, showCampus }, show) {
    const container = root.querySelector('[data-campus]');
    const buttons = [...root.querySelectorAll('[data-part], [data-item]')];
    const changed = [...root.querySelectorAll('[data-changed]')].map((button) => button.dataset.item);
    const light = (codes, more) => show({ codes, rooms: roomSpots(data, codes), ...more });
    // Buildings hide the stairs in them and the walkways behind and under them. The dot of a room lies on top.
    const isHidden = (code) => codesOf(data, 'stair').includes(code) || featureOf(data, code)?.properties.type === 'walkway';

    const goTo = (code) => {
        const { name, type } = featureOf(data, code).properties;
        const at = placeOf(data, code);
        // Above a stair, on the roof of a building, and just above anything flat.
        const lift = codesOf(data, 'stair').includes(code) ? 44 : type === 'building' ? 34 : 14;
        light([code], { name, at, lift, inside: isHidden(code) || codesOf(data, 'room').includes(code) });
        if (type === 'campus') showCampus({ ease: true });
        else map.easeTo({ center: at, zoom: Math.max(map.getZoom(), 18.4), duration: 700 });

        // On a phone the map is not beside the list: the place is in the middle of it.
        const { top, height } = container.getBoundingClientRect();
        const middle = top + height / 2;
        if (middle > 100 && middle < innerHeight - 50) return;
        container.scrollIntoView({ block: 'center', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
    };

    let pressed = null;
    const press = (button) => {
        const wasAtPlace = pressed?.dataset.item;
        pressed = button;
        for (const each of buttons) each.setAttribute('aria-pressed', String(each === button));

        const { part, item } = button?.dataset ?? {};
        if (item) return goTo(item);
        if (wasAtPlace) showCampus({ ease: true });
        if (part) light(codesOf(data, part), { inside: ['room', 'stair', 'walkway'].includes(part) });
        else light(changed, { inside: changed.some(isHidden) });
    };
    root.addEventListener('click', ({ target }) => {
        const button = target.closest('[data-part], [data-item]');
        if (button) press(button === pressed ? null : button);
    });
    press(null);
}

function initFile(form) {
    const $ = (name) => form.querySelector(`[data-${name}]`);
    const input = form.elements.file;
    const [drop, chosen, name, size, error] = ['drop', 'chosen', 'file-name', 'file-size', 'file-error'].map($);

    const show = () => {
        const file = input.files[0];
        form.toggleAttribute('data-full', Boolean(file));
        chosen.hidden = !file;
        name.textContent = file?.name ?? '';
        size.textContent = file ? sizeText(file.size) : '';
    };

    input.addEventListener('change', () => {
        const problem = input.files[0] ? fileProblem(input.files[0]) : '';
        if (problem) input.value = '';
        error.textContent = problem;
        drop.toggleAttribute('data-bad', Boolean(problem));
        input.ariaInvalid = String(Boolean(problem));
        show();
    });

    // The field lies over the box and takes a dropped file by itself. One dropped beside it would open in place of the page.
    for (const type of ['dragover', 'dragleave', 'drop']) document.addEventListener(type, (event) => {
        const holdsFile = event.dataTransfer?.types.includes('Files') ?? false;
        form.toggleAttribute('data-over', type === 'dragover' && holdsFile && event.target === input);
        if (type !== 'dragleave' && holdsFile && event.target !== input) event.preventDefault();
    });

    // The Back button can bring the field back with its file.
    window.addEventListener('pageshow', show);
    show();
}
