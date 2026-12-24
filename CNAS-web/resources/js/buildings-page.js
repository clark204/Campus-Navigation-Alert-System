// Admin > Buildings and Admin > Rooms (admin/buildings-page, admin/rooms-page) and their edit pages: the campus with the
// names of its places on signs, beside the list of them or the form that changes one. Search, saving, Listen and every link
// work without the map. css/buildings.css.
import { roomSpots } from './map-data-page.js';
import { METERS_PER_FLOOR } from './navigation/constants.js';
import { ordinal } from './navigation/instructions.js';
import { Voice } from './navigation/voice.js';
import { matchesQuery } from './table-search.js';

const EQUATOR = 40075016; // meters
const isNumbered = (name) => /^Building \d+$/i.test(name);
const scrolling = () => (matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth');

/** What a student hears near a place (navigation/instructions.js). */
export const sentence = (spoken) => `Turn left near ${spoken}.`;

/** The middle of a shape, how big it is, and more spots on it where its sign can stand, the nearest to the middle first. */
export function shapeOf(ring) {
    const points = ring.slice(0, -1);
    const [x0, y0] = points[0]; // counted from a corner: the numbers of two places here differ after the third decimal
    let [area, sumX, sumY] = [0, 0, 0];
    points.forEach(([px, py], i) => {
        const [nx, ny] = points[(i + 1) % points.length];
        const [x, y, x2, y2] = [px - x0, py - y0, nx - x0, ny - y0];
        const part = x * y2 - x2 * y;
        area += part;
        sumX += (x + x2) * part;
        sumY += (y + y2) * part;
    });
    const at = [x0 + sumX / (3 * area), y0 + sumY / (3 * area)];
    const toCorners = (part) => points.map((point) => [0, 1].map((axis) => at[axis] + (point[axis] - at[axis]) * part));
    // Not all the way out: at the edge, a sign seems to belong to the building next door.
    return { at, size: Math.abs(area), spots: [at, ...toCorners(0.25), ...toCorners(0.5)] };
}

/**
 * Which of its spots each sign takes: the first where it lies over no sign before it, or -1 when there is no room yet.
 * Each sign: { spots: [{ x, y }] (the middle of its lower edge), width, height, pinned (always at its first spot) }.
 * `clear` are points that no other sign may cover: the pressed place itself.
 */
export function placeSigns(signs, frameWidth, clear = []) {
    const GAP = 2;
    const AROUND = 12;
    const taken = clear.map(({ x, y }) => ({ left: x - AROUND, right: x + AROUND, top: y - AROUND, bottom: y + AROUND }));
    return signs.map(({ spots, width, height, pinned }) => {
        const boxes = spots.map(({ x, y }) => ({ left: x - width / 2 - GAP, right: x + width / 2 + GAP, top: y - height - GAP, bottom: y + GAP }));
        const isFree = ({ left, right, top, bottom }) =>
            left > 0 && right < frameWidth && top > 0 && !taken.some((box) => left < box.right && right > box.left && top < box.bottom && bottom > box.top);
        const spot = pinned ? 0 : boxes.findIndex(isFree);
        if (spot >= 0) taken.push(boxes[spot]);
        return spot;
    });
}

/** Where in the frame a pressed place stands, counted from the middle: as near to it as the sign above it allows, but moved
 * toward the side the campus is not on, so that the frame is not half empty ground. */
export function standAt({ place, middle, frame, sign }) {
    const within = (value, most) => Math.max(-most, Math.min(most, value));
    const aside = Math.max(0, Math.min(frame.width * 0.2, (frame.width - sign.width) / 2 - 12));
    const highest = sign.lift + sign.height + 12 - frame.height / 2;
    return [
        within(place.x - middle.x, aside),
        Math.max(highest, (sign.lift + sign.height) / 2 + within(place.y - middle.y, frame.height * 0.2)),
    ];
}

/** Search as you type, on Admin > 360° photos too. `codes` are the places that are left; `changed` is called when they are
 * others. `filter()` looks through the list again after its rows changed. */
export function initSearch(root) {
    const input = root.querySelector('[data-search-places]');
    const none = root.querySelector('[data-none]');
    const rowsIn = (part) => [...part.querySelectorAll('[data-place]')];
    const search = { codes: rowsIn(root).map((row) => row.dataset.place), changed: () => {} };

    const filter = () => {
        const rows = rowsIn(root);
        for (const row of rows) row.hidden = !matchesQuery(row.dataset.search, input.value);
        for (const group of root.querySelectorAll('[data-group]')) {
            const left = rowsIn(group).filter((row) => !row.hidden).length;
            group.hidden = left === 0;
            group.querySelector('[data-count]').textContent = left;
        }
        search.codes = rows.filter((row) => !row.hidden).map((row) => row.dataset.place);
        none.hidden = search.codes.length > 0;
        root.querySelector('[data-found]').textContent = `${search.codes.length} of ${rows.length} found`;
        search.changed();
    };
    input.addEventListener('input', filter);
    root.querySelector('[data-show-all]').addEventListener('click', () => {
        input.value = '';
        filter();
        input.focus();
    });
    // The Back button can bring the field back with its words.
    window.addEventListener('pageshow', () => input.value && filter());
    return Object.assign(search, { filter });
}

/** The sentence under "Name in directions", and Listen, which reads it aloud. */
export function initHeard(form) {
    const field = form.elements.landmark_name;
    if (!field) return; // an evacuation area is never named, and neither is a room
    const [said, spoken, unsaid, listen] = ['said', 'spoken', 'unsaid', 'listen'].map((name) => form.querySelector(`[data-${name}]`));
    const voice = new Voice();
    const show = () => {
        const words = field.value.trim();
        spoken.textContent = words;
        said.hidden = !words;
        unsaid.hidden = Boolean(words);
        listen.hidden = !words || !voice.supported;
    };
    listen.addEventListener('click', () => {
        voice.silence();
        // Only for this press: "Voice directions" itself stays as it is.
        speechSynthesis.speak(voice.utterance(sentence(field.value.trim())));
    });
    window.addEventListener('pagehide', () => voice.silence());
    window.addEventListener('pageshow', show);
    form.addEventListener('input', show);
    show();
}

/** Two names a student can't tell apart: "the Guard Post" and "guard post". */
const asHeard = (name) => (name ?? '').trim().replace(/\s+/g, ' ').replace(/^the /i, '').toLowerCase();

/** The warning under each name that another place has already, or ''. `others`: [{ name, spoken }]. */
export function clashes({ name, spoken }, others) {
    const sameName = asHeard(name) && others.find((other) => asHeard(other.name) === asHeard(name));
    const sameSpoken = asHeard(spoken) && others.find((other) => asHeard(other.spoken) === asHeard(spoken));
    return {
        name: sameName ? 'Another place has this name too. Students can’t tell the two apart on the map.' : '',
        landmark_name: sameSpoken ? `Directions say this for ${sameSpoken.name} too. Students could turn at the wrong one.` : '',
    };
}

/** Warns under a field while its name is one of another place. It can still be saved. */
export function initClashes(form) {
    const others = JSON.parse(form.dataset.others ?? '[]');
    const boxes = [...form.querySelectorAll('[data-clash]')];
    const show = () => {
        const { name, landmark_name: spoken } = form.elements;
        const found = clashes({ name: name.value, spoken: spoken?.value }, others);
        for (const box of boxes) if (box.textContent !== found[box.dataset.clash]) box.textContent = found[box.dataset.clash];
    };
    let wait;
    form.addEventListener('input', () => {
        clearTimeout(wait);
        wait = setTimeout(show, 400); // after a pause: screen readers read it out
    });
    window.addEventListener('pageshow', show);
    show();
}

/** Asks before the page is left with a name that was typed and not saved. */
export function initLeaving(form) {
    let saving = false;
    form.addEventListener('submit', () => (saving = true));
    window.addEventListener('pageshow', () => (saving = false));
    window.addEventListener('beforeunload', (event) => {
        // data-saved and not defaultValue: after an error the field opens with what was typed.
        const changed = [form.elements.name, form.elements.landmark_name].some((field) => field && field.value !== field.dataset.saved);
        if (saving || !changed) return;
        event.preventDefault();
        event.returnValue = '';
    });
}

/**
 * A press on a row shows its place, a second press or Escape lets go of it, and a press on the map is a press on its row.
 * On Rooms a press on the map is a building: the list goes to its rooms.
 */
export function connectList(root, view, search, first) {
    const rows = [...root.querySelectorAll('[data-place]')].map((row) => ({ row, code: row.dataset.place, button: row.querySelector('[data-press]') }));
    const groups = [...root.querySelectorAll('[data-group]')];
    const said = root.querySelector('[data-pressed]');
    let on = null;
    const press = (code, options) => {
        on = code;
        for (const { row, code: own, button } of rows) {
            row.toggleAttribute('data-on', own === code);
            button.setAttribute('aria-pressed', String(own === code));
        }
        said.textContent = view.press(code, options) ?? '';
    };
    const reveal = (code) => {
        const row = rows.find((each) => each.code === code)?.row;
        if (row) row.scrollIntoView({ block: 'nearest', behavior: scrolling() });
        else groups.find((group) => group.dataset.group === code)?.scrollIntoView({ block: 'start', behavior: scrolling() });
    };

    for (const { row, code, button } of rows) {
        button.disabled = false;
        button.addEventListener('click', () => {
            press(code === on ? null : code);
            if (on && !view.stays()) view.bring();
        });
        row.addEventListener('mouseenter', () => view.over(code));
        row.addEventListener('mouseleave', () => view.over(null));
    }
    window.addEventListener('keydown', ({ key }) => key === 'Escape' && on && press(null));
    view.onOver = (code) => {
        for (const { row, code: own } of rows) row.toggleAttribute('data-over', own === code);
    };
    view.onPress = (code) => {
        press(code === on ? null : code);
        if (on && view.stays()) reveal(on);
    };
    search.changed = () => {
        view.only(search.codes);
        press(null);
    };
    view.only(search.codes);
    // From the edit page the list opens at the place that was edited (#place-b8).
    const known = search.codes.includes(first);
    press(known ? first : null, { jump: true });
    if (known) reveal(first);
}

/** The sign of the place that is edited says what is typed. */
export function connectForm(form, code, view) {
    const { name, landmark_name: spoken } = form.elements;
    const follow = () => view.write({ name: name.value.trim(), spoken: spoken?.value.trim() });
    view.press(code, { jump: true });
    form.addEventListener('input', follow);
    follow();
}

/**
 * The signs on the map, and what is lit up there: press(code or null) returns what the sign says, only(codes), over(code),
 * write(words) changes the pressed sign. With `rooms` the signs are of the buildings that have rooms; a pressed room stands
 * there as a dot in its see-through building, and a pressed building shows all of its rooms.
 */
export function createView({ map, data, showCampus }, light, Marker, { rooms = false } = {}) {
    const container = map.getContainer();
    const campus = container.closest('.bldg-campus');
    const roomsIn = (building) => data.entrances.features.filter(({ properties }) => properties.building_id === building);
    const places = data.buildings.features
        .filter(({ properties: { id, type } }) => (rooms ? roomsIn(id).length > 0 : type !== 'campus'))
        .map(({ properties: { id, name, type, floors }, geometry }) => {
            const sign = Object.assign(document.createElement('div'), { className: 'bldg-sign' });
            sign.setAttribute('aria-hidden', 'true'); // the list and the form say the same
            const words = [document.createElement('b'), document.createElement('small')];
            sign.append(...words);
            const place = { code: id, type, name, sign, words, meters: type === 'building' ? (floors ?? 1) * METERS_PER_FLOOR : 0, ...shapeOf(geometry.coordinates[0]) };
            place.marker = new Marker({ element: sign, anchor: 'bottom' }).setLngLat(place.at).addTo(map);
            return place;
        });
    const find = (code) => places.find((place) => place.code === code) ?? null;
    const buildingOf = (code) => data.entrances.features.find(({ properties }) => properties.id === code)?.properties.building_id;
    const placeOf = (code) => find(code) ?? find(buildingOf(code));
    const campusMiddle = shapeOf(data.buildings.features.find(({ properties }) => properties.type === 'campus').geometry.coordinates[0]).at;
    const view = { onPress: null, onOver: () => {}, onHidden: () => {} };
    let on = null; // what is pressed: { place (whose sign it is), at, name, saved (its name before typing), line, dots, lift(per meter) }
    let left = places.map(({ code }) => code);
    let found = []; // the rooms a search found
    let order = places;

    const lineFor = (place, spoken) => (spoken && place.type !== 'evacuation' ? `“${sentence(spoken)}”` : 'Directions don’t say this name.');
    const aim = (code) => {
        const place = placeOf(code);
        if (!place) return null;
        const shown = { place, at: place.at, name: place.name, saved: place.name, dots: [], lift: (perMeter) => place.meters * perMeter + 12 };
        if (!rooms) return { ...shown, line: lineFor(place, data.landmarks.buildings[code]) };
        const room = roomsIn(place.code).find(({ properties }) => properties.id === code);
        if (room) {
            // On its dot, on the ground: the building is see-through.
            const { name, floor } = room.properties;
            return { ...shown, at: room.geometry.coordinates, name, saved: name, line: `${ordinal(floor)} floor, ${place.name}`, dots: [{ at: room.geometry.coordinates, count: 1 }], lift: () => 22 };
        }
        const codes = roomsIn(code).map(({ properties }) => properties.id);
        return { ...shown, line: codes.length === 1 ? '1 room' : `${codes.length} rooms`, dots: roomSpots(data, codes) };
    };

    const perMeterAt = (zoom) => ((512 * 2 ** zoom) / (EQUATOR * Math.cos((map.getCenter().lat * Math.PI) / 180))) * Math.sin((map.getPitch() * Math.PI) / 180);
    const arrange = () => {
        const perMeter = perMeterAt(map.getZoom());
        // On the roof; the pressed one stands above it with its point down.
        const lifts = order.map((place) => (place === on?.place ? on.lift(perMeter) : place.meters * perMeter - 10));
        const spotsOf = (place) => (place === on?.place ? [on.at] : left.includes(place.code) ? place.spots : []);
        const up = (spots, lift) => spots.map((spot) => map.project(spot)).map(({ x, y }) => ({ x, y: y - lift }));
        const clear = !on ? [] : on.dots.length ? up(on.dots.map(({ at }) => at), 0) : up(on.place.spots, (on.place.meters * perMeter) / 2);
        const spots = placeSigns(order.map((place, i) => ({
            width: place.width,
            height: place.height,
            pinned: place === on?.place,
            spots: up(spotsOf(place), lifts[i]),
        })), container.clientWidth, clear);
        order.forEach((place, i) => {
            place.sign.toggleAttribute('data-off', spots[i] < 0);
            if (spots[i] >= 0) place.marker.setOffset([0, -lifts[i]]).setLngLat(spotsOf(place)[spots[i]]);
        });
        view.onHidden(on ? 0 : order.filter((place, i) => spots[i] < 0 && left.includes(place.code)).length);
    };
    const measure = () => {
        for (const place of places) [place.width, place.height] = [place.sign.offsetWidth, place.sign.offsetHeight];
        arrange();
    };
    const paint = () => {
        light({ codes: on ? [on.place.code] : [], among: left, rooms: on?.dots ?? found, inside: Boolean(on?.dots.length) });
        for (const place of places) {
            place.sign.toggleAttribute('data-on', place === on?.place);
            place.words[0].textContent = place === on?.place ? on.name : place.name;
            place.words[1].textContent = place === on?.place ? on.line : '';
        }
        order = [...places].sort((a, b) => (b === on?.place) - (a === on?.place) || isNumbered(a.name) - isNumbered(b.name) || b.size - a.size);
        measure();
    };
    const goTo = ({ at, place, lift }, jump) => {
        const frame = { width: container.clientWidth, height: container.clientHeight };
        const zoom = Math.max(map.getZoom(), frame.width < 480 || frame.height < 340 ? 17.6 : 18.2);
        const grow = 2 ** (zoom - map.getZoom());
        const [here, middle] = [at, campusMiddle].map((spot) => map.project(spot)).map(({ x, y }) => ({ x: x * grow, y: y * grow }));
        const sign = { width: place.width, height: place.height, lift: lift(perMeterAt(zoom)) };
        map.easeTo({ center: at, zoom, offset: standAt({ place: here, middle, frame, sign }), duration: jump ? 0 : 700 });
    };
    const over = (code) => {
        const place = placeOf(code);
        for (const each of places) each.sign.toggleAttribute('data-over', each === place);
        // The name beside the mouse is only for a place whose sign has no room.
        container.toggleAttribute('data-signed', Boolean(place) && !place.sign.hasAttribute('data-off'));
    };

    const under = (point) => {
        const code = map.queryRenderedFeatures(point, { layers: ['buildings', 'grounds'] })[0]?.properties.id;
        return left.includes(code) ? code : null;
    };
    map.on('mousemove', ({ point }) => {
        const code = under(point);
        if (view.onPress) map.getCanvas().style.cursor = code ? 'pointer' : '';
        over(code);
        view.onOver(code);
    });
    map.on('mouseout', () => {
        over(null);
        view.onOver(null);
    });
    map.on('click', ({ point }) => view.onPress?.(under(point)));
    map.on('move', arrange);
    map.on('resize', () => on && goTo(on, true));
    map.setLayoutProperty('rooms', 'visibility', 'none'); // their dots would stand between the signs

    return Object.assign(view, {
        over,
        /** Whether the map stays on the screen while the list goes by (css/buildings.css), and how to get back to it. */
        stays: () => getComputedStyle(campus).position === 'sticky',
        bring: () => campus.scrollIntoView({ block: 'start', behavior: scrolling() }),
        press(code, { jump = false } = {}) {
            const was = on;
            on = aim(code);
            paint();
            if (on) goTo(on, jump);
            else if (was) showCampus({ ease: true });
            return on ? `${on.name}. ${on.line}` : '';
        },
        only(codes) {
            left = rooms ? [...new Set(codes.map(buildingOf))] : codes;
            found = rooms && codes.length < data.entrances.features.length ? roomSpots(data, codes) : [];
        },
        write({ name, spoken }) {
            on.name = name || on.saved;
            if (!rooms) on.line = lineFor(on.place, spoken);
            paint();
        },
    });
}

export async function initBuildingsPage(root) {
    const container = root.querySelector('[data-campus]');
    const note = root.querySelector('[data-map-note]');
    const form = root.querySelector('[data-names]');
    const search = form ? null : initSearch(root);
    if (form) for (const start of [initHeard, initClashes, initLeaving]) start(form);

    try {
        const { addHighlight, createCampusMap, Marker } = await import('./campus-map.js');
        const campus = await createCampusMap(container, root.dataset.mapUrl, { solid: true, margin: container.clientWidth < 480 ? 10 : 20 });
        const view = createView(campus, addHighlight(campus.map, campus.data), Marker, { rooms: 'rooms' in root.dataset });
        note.textContent = '';
        note.setAttribute('aria-hidden', 'true'); // from here on it is about the signs, which only show on the map
        view.onHidden = (count) => {
            const text = count ? `Zoom in for ${count} more ${count === 1 ? 'name' : 'names'}` : '';
            if (note.textContent !== text) note.textContent = text;
        };
        container.closest('.bldg-campus').setAttribute('data-ready', '');
        if (form) connectForm(form, root.dataset.editing, view);
        else connectList(root, view, search, location.hash.replace('#place-', ''));
    } catch (error) {
        console.error('Campus map failed to load', error);
        note.textContent = 'The map can’t load right now. Everything else on this page still works.';
        container.closest('.bldg-campus').setAttribute('data-failed', '');
    }
}
