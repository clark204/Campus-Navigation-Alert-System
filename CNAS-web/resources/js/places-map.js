// Saved places and the staff's Home: the campus map with a dot for each saved and recent place, and the walk from the Entrance
// Gate to the one that is shown. Pointing at a row, moving to it with the keyboard, or tapping the map shows a place; its row
// still opens directions.
import { campusFrom, distanceText, walkTime } from './landing/campus-data.js';
import { loadMapData } from './map-data.js';

/** The pin closest to a point of the map, all in pixels: a finger rarely hits a dot itself. */
export function nearestPin(pins, { x, y }) {
    const away = (pin) => Math.hypot(pin.x - x, pin.y - y);
    return pins.reduce((best, pin) => (best && away(best) <= away(pin) ? best : pin), null);
}

export async function initPlacesMap(root) {
    const section = root.querySelector('[data-places-map]');
    if (!section) return; // nothing saved and nothing recent
    try {
        await start(root, section);
    } catch (error) {
        console.error('Campus map failed to load', error);
        section.hidden = true;
    }
}

async function start(root, section) {
    const $ = (name) => section.querySelector(`[data-places-${name}]`);
    const campus = campusFrom(await loadMapData(root.dataset.mapUrl));

    const places = new Map();
    for (const row of root.querySelectorAll('[data-place]')) {
        const code = row.dataset.place;
        const room = campus.places.find((place) => place.id === code);
        const walk = room && campus.routeTo(room);
        if (!walk) continue;
        const away = row.querySelector('[data-place-walk]');
        if (away) away.textContent = `${distanceText(walk.meters)}, ${walkTime(walk.meters)}`;
        const place = places.get(code) ?? { walk, points: walk.points.map(campus.toLngLat), rows: [], saved: false };
        place.rows.push(row);
        place.saved ||= 'saved' in row.dataset;
        places.set(code, place);
    }
    if (!places.size) {
        section.hidden = true;
        return;
    }

    // Loaded only when there is a place to show; the distances in the list are there without it.
    const { addWalk, createCampusMap } = await import('./campus-map.js');
    const { map } = await createCampusMap($('campus'), root.dataset.mapUrl);
    const walk = addWalk(map, campus);
    const pins = [...places.values()];
    for (const pin of pins) pin.dot = walk.addDot(pin.points.at(-1), pin.saved);

    let shown = null;
    const show = (place) => {
        if (!place || place === shown) return;
        if (shown) for (const el of [shown.dot.getElement(), ...shown.rows]) el.removeAttribute('data-shown');
        shown = place;
        for (const el of [place.dot.getElement(), ...place.rows]) el.setAttribute('data-shown', '');

        const [row] = place.rows;
        const name = row.querySelector('[data-place-name]').textContent;
        $('name').textContent = name;
        $('walk').textContent = `${distanceText(place.walk.meters)} from the ${campus.gate.name}, ${walkTime(place.walk.meters)}`;
        $('go').href = row.querySelector('a').href;
        $('go').ariaLabel = `Directions to ${name}`;
        walk.show(place.points, name);
    };

    const rowOf = (event) => places.get(event.target.closest('[data-place]')?.dataset.place);
    root.addEventListener('pointerover', (event) => event.pointerType === 'mouse' && show(rowOf(event)));
    root.addEventListener('focusin', (event) => show(rowOf(event)));
    map.on('click', ({ point }) => show(nearestPin(pins.map((place) => ({ place, ...map.project(place.points.at(-1)) })), point).place));

    // On Home the places are in tabs: the first place of the open one, also when it changes.
    const firstIn = (list) => places.get([...list.querySelectorAll('[data-place]')].find((row) => places.has(row.dataset.place))?.dataset.place);
    root.addEventListener('place-tab', (event) => show(firstIn(event.detail)));

    show(firstIn(root.querySelector('[role="tabpanel"]:not([hidden])') ?? root));
    section.classList.add('on');
}
