// Saved places, the staff's Home and the admin's Overview: the campus with a pin for each saved and recent place, and the walk from the Entrance Gate to the one that is
// shown. Pointing at a row, moving to it with the keyboard, or tapping the map shows a place; its row still opens directions.
import { drawMap, lay, path } from './campus-walk/draw.js';
import { campusFrom, distanceText, walkTime } from './landing/campus-data.js';
import { loadMapData } from './map-data.js';

/** The pin closest to a point of the map (both as shares of its width and height, `ratio` = width / height). */
export function nearestPin(pins, [x, y], ratio) {
    const away = (pin) => Math.hypot((pin.x - x) * ratio, pin.y - y);
    return pins.reduce((best, pin) => (best && away(best) <= away(pin) ? best : pin), null);
}

export function initPlacesMap(root) {
    const map = root.querySelector('[data-places-map]');
    if (!map) return; // nothing saved and nothing recent
    loadMapData(root.dataset.mapUrl)
        .then((data) => start(root, map, campusFrom(data)))
        .catch((error) => {
            console.error('Campus map failed to load', error);
            map.hidden = true;
        });
}

function start(root, map, campus) {
    const stage = map.querySelector('[data-places-campus]');
    const $ = (name) => map.querySelector(`[data-places-${name}]`);
    const { box, route: [whole, line] } = drawMap(stage.querySelector('svg'), campus);
    const ratio = box.w / box.h;
    stage.style.setProperty('--ratio', ratio);

    const spot = (point) => {
        const [x, y] = lay(point);
        return { x: (x - box.x) / box.w, y: (y - box.y) / box.h };
    };
    const put = (className, { x, y }, text = '') => {
        const el = document.createElement('span');
        el.className = className;
        el.style.setProperty('--x', x);
        el.style.setProperty('--y', y);
        el.textContent = text;
        stage.append(el);
        return el;
    };

    const places = new Map();
    for (const row of root.querySelectorAll('[data-place]')) {
        const code = row.dataset.place;
        const room = campus.places.find((place) => place.id === code);
        const walk = room && campus.routeTo(room);
        if (!walk) continue;
        const away = row.querySelector('[data-place-walk]');
        if (away) away.textContent = `${distanceText(walk.meters)}, ${walkTime(walk.meters)}`;
        const place = places.get(code) ?? { code, walk, rows: [], saved: false, ...spot(walk.points.at(-1)) };
        place.rows.push(row);
        place.saved ||= 'saved' in row.dataset;
        places.set(code, place);
    }
    const pins = [...places.values()];
    // The Overview shows the campus also while nobody has started directions.
    if (!pins.length && !('always' in map.dataset)) {
        map.hidden = true;
        return;
    }

    const gate = spot(campus.gate.at);
    put('places-pin', gate).dataset.gate = '';
    put('places-label', gate, campus.gate.name).dataset.gate = '';
    if (!pins.length) {
        map.classList.add('on');
        return;
    }
    for (const pin of pins) {
        pin.dot = put('places-pin', pin);
        pin.dot.toggleAttribute('data-saved', pin.saved);
    }
    const label = put('places-label', pins[0]);

    const still = matchMedia('(prefers-reduced-motion: reduce)');
    let shown = null;
    const show = (place) => {
        if (!place || place === shown) return;
        if (shown) for (const el of [shown.dot, ...shown.rows]) el.removeAttribute('data-shown');
        shown = place;
        for (const el of [place.dot, ...place.rows]) el.setAttribute('data-shown', '');

        const [row] = place.rows;
        const name = row.querySelector('[data-place-name]').textContent;
        // The words and the button under the map, where the page has them (portal/places-map).
        if ($('go')) {
            $('name').textContent = name;
            $('walk').textContent = `${distanceText(place.walk.meters)} from the ${campus.gate.name}, ${walkTime(place.walk.meters)}`;
            $('go').href = row.querySelector('a').href;
            $('go').ariaLabel = `Directions to ${name}`;
        }
        label.textContent = name;
        label.style.setProperty('--x', place.x);
        label.style.setProperty('--y', place.y);

        const d = path(place.walk.points.map(lay));
        whole.setAttribute('d', d);
        line.setAttribute('d', d);
        line.getAnimations().forEach((animation) => animation.cancel());
        if (!still.matches) line.animate({ strokeDasharray: ['0 1', '1 0'] }, { duration: 600, easing: 'ease-out' });
    };

    const rowOf = (event) => places.get(event.target.closest('[data-place]')?.dataset.place);
    root.addEventListener('pointerover', (event) => event.pointerType === 'mouse' && show(rowOf(event)));
    root.addEventListener('focusin', (event) => show(rowOf(event)));
    stage.addEventListener('click', (event) => {
        const frame = stage.getBoundingClientRect();
        show(nearestPin(pins, [(event.clientX - frame.left) / frame.width, (event.clientY - frame.top) / frame.height], ratio));
    });

    // On Home the places are in tabs: the first place of the open one, also when it changes.
    const firstIn = (list) => places.get([...list.querySelectorAll('[data-place]')].find((row) => places.has(row.dataset.place))?.dataset.place);
    root.addEventListener('place-tab', (event) => show(firstIn(event.detail)));

    show(firstIn(root.querySelector('[role="tabpanel"]:not([hidden])') ?? root));
    map.classList.add('on');
}
