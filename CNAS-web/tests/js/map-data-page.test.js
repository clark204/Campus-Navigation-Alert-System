// Admin > Map data (map-data-page.js): what the legend and the result light up on the map, and the file that is chosen.
import assert from 'node:assert/strict';
import { beforeEach, describe, test } from 'node:test';
import { codesOf, connectParts, fileProblem, initMapDataPage, placeOf, roomSpots } from '../../resources/js/map-data-page.js';

const feature = (type, coordinates, properties) => ({ type: 'Feature', properties, geometry: { type, coordinates } });
const square = (x, y, size = 2) => [[[x, y], [x + size, y], [x + size, y + size], [x, y + size], [x, y]]];
const list = (...features) => ({ type: 'FeatureCollection', features });

const data = {
    buildings: list(
        feature('Polygon', square(0, 0, 100), { id: 'b0', name: 'TCC', type: 'campus' }),
        feature('Polygon', square(10, 10), { id: 'b1', name: 'Library Building', type: 'building', floors: 3 }),
        feature('Polygon', square(20, 10), { id: 'b2', name: 'Court', type: 'facility' }),
    ),
    paths: list(
        feature('LineString', [[0, 0], [2, 0]], { id: 'p0', name: 'Exit Gate', type: 'gate', floor: 1 }),
        feature('LineString', [[0, 0], [3, 0], [3, 3]], { id: 'p1', name: 'Walkway 1', type: 'walkway', floor: 1 }),
        feature('LineString', [[10, 11], [12, 11]], { id: 'p2', name: 'Corridor', type: 'walkway', floor: 2 }),
    ),
    entrances: list(
        feature('Point', [11, 11], { id: 'r1', name: 'Room 101', floor: 1 }),
        feature('Point', [11, 11], { id: 'r2', name: 'Room 201', floor: 2 }),
        feature('Point', [12, 11], { id: 'r3', name: 'Room 102', floor: 1 }),
    ),
    stairs: list(feature('Polygon', square(10, 10, 1), { id: 's0', name: 'Stair A', floors: 3 })),
};

/** A stand-in for an element: attributes, listeners, and fire() to call them. */
function element(dataset = {}) {
    const attributes = new Map();
    const listeners = {};
    return {
        dataset,
        hidden: false,
        textContent: '',
        setAttribute: (name, value) => attributes.set(name, value),
        getAttribute: (name) => attributes.get(name) ?? null,
        hasAttribute: (name) => attributes.has(name),
        removeAttribute: (name) => attributes.delete(name),
        toggleAttribute: (name, on) => (on ? attributes.set(name, '') : attributes.delete(name)),
        addEventListener: (type, listener) => (listeners[type] ??= []).push(listener),
        fire: (type, event = {}) => listeners[type]?.forEach((listener) => listener(event)),
    };
}

describe('map data: the parts of the map', () => {
    test('the codes of each kind, counted as the page counts them', () => {
        assert.deepEqual(codesOf(data, 'building'), ['b1']);
        assert.deepEqual(codesOf(data, 'room'), ['r1', 'r2', 'r3']);
        assert.deepEqual(codesOf(data, 'walkway'), ['p1']);
        assert.deepEqual(codesOf(data, 'gate'), ['p0']);
        assert.deepEqual(codesOf(data, 'stair'), ['s0']);
    });

    test('the place of a code: a point, or the middle of a shape or a line', () => {
        assert.deepEqual(placeOf(data, 'r3'), [12, 11]);
        assert.deepEqual(placeOf(data, 'b1'), [11, 11]);
        assert.deepEqual(placeOf(data, 'p1'), [2, 1]);
        assert.equal(placeOf(data, 'b99'), null);
    });

    test('rooms on the same spot are one dot with their number', () => {
        assert.deepEqual(roomSpots(data, ['r1', 'r2', 'r3', 'b1']), [{ at: [11, 11], count: 2 }, { at: [12, 11], count: 1 }]);
        assert.deepEqual(roomSpots(data, ['b1']), []);
    });
});

describe('map data: pressing a part or a name', () => {
    let parts, shown, moves, press, open;
    const pressed = () => Object.keys(parts).filter((name) => parts[name].getAttribute('aria-pressed') === 'true');

    beforeEach(() => {
        globalThis.innerHeight = 800;
        parts = {
            rooms: element({ part: 'room' }),
            walkways: element({ part: 'walkway' }),
            library: element({ item: 'b1', changed: '' }),
            room: element({ item: 'r2', changed: '' }),
            campus: element({ item: 'b0', changed: '' }),
            kept: element({ item: 'p2' }),
            path: element({ item: 'p1' }),
        };
        const container = { getBoundingClientRect: () => ({ top: 100, height: 500 }) };
        const root = Object.assign(element(), {
            querySelector: () => container,
            querySelectorAll: (selector) => Object.values(parts).filter(({ dataset }) => selector !== '[data-changed]' || 'changed' in dataset),
        });
        shown = [];
        moves = [];
        const map = {
            getZoom: () => 17,
            easeTo: ({ center, zoom }) => moves.push({ center, zoom }),
        };
        open = () => connectParts(root, { map, data, showCampus: () => moves.push('campus') }, (what) => shown.push(what));
        open();
        press = (name) => root.fire('click', { target: { closest: () => parts[name] } });
    });

    test('what changed is lit up until something is pressed', () => {
        assert.deepEqual(shown.at(-1).codes, ['b1', 'r2', 'b0']);
        assert.deepEqual(shown.at(-1).rooms, [{ at: [11, 11], count: 1 }]);
        assert.deepEqual(moves, []);
    });

    test('a part lights all of its kind up; a second press lets go, and the map stays where it is', () => {
        press('rooms');
        assert.deepEqual(shown.at(-1).codes, ['r1', 'r2', 'r3']);
        assert.equal(shown.at(-1).inside, true);
        assert.deepEqual(pressed(), ['rooms']);

        press('rooms');
        assert.deepEqual(shown.at(-1).codes, ['b1', 'r2', 'b0']);
        assert.deepEqual(pressed(), []);
        assert.deepEqual(moves, []);
    });

    test('a name goes to its place, and letting go shows the whole campus', () => {
        press('library');
        const { codes, name, at, inside } = shown.at(-1);
        assert.deepEqual({ codes, name, at, inside }, { codes: ['b1'], name: 'Library Building', at: [11, 11], inside: false });
        assert.deepEqual(moves, [{ center: [11, 11], zoom: 18.4 }]);

        press('room');
        assert.deepEqual(pressed(), ['room']);
        assert.equal(shown.at(-1).inside, true);

        press('room');
        assert.deepEqual(pressed(), []);
        assert.equal(moves.at(-1), 'campus');
    });

    test('buildings are see-through for a walkway, which can run behind or under them', () => {
        press('walkways');
        assert.equal(shown.at(-1).inside, true);
        press('path');
        assert.equal(shown.at(-1).inside, true);
    });

    test('they are also see-through when a walkway or a stair is among what changed', () => {
        assert.equal(shown.at(-1).inside, false);
        parts.path.dataset.changed = '';
        open();
        assert.equal(shown.at(-1).inside, true);
    });

    test('a corridor upstairs is inside its building, and the campus itself is shown whole', () => {
        press('kept');
        assert.equal(shown.at(-1).inside, true);
        press('campus');
        assert.equal(moves.at(-1), 'campus');
    });
});

describe('map data: the chosen file', () => {
    const good = { name: 'campus.geojson', size: 30 * 1024 };
    let form, input, drop, chosen, name, size, error, root;
    const choose = (file) => {
        input.files = file ? [file] : [];
        input.fire('change');
    };

    beforeEach(async () => {
        globalThis.document = element();
        globalThis.window = element();
        [drop, chosen, name, size, error] = [element(), element(), element(), element(), element()];
        input = Object.assign(element(), { files: [] });
        // As in a browser: '' takes the chosen file away.
        Object.defineProperty(input, 'value', { set: () => (input.files = []) });
        const inForm = { '[data-drop]': drop, '[data-chosen]': chosen, '[data-file-name]': name, '[data-file-size]': size, '[data-file-error]': error };
        form = Object.assign(element(), { elements: { file: input }, querySelector: (selector) => inForm[selector] });
        const campus = element();
        const container = { closest: () => campus };
        const row = element();
        root = Object.assign(element({ mapUrl: '/api/map' }), { campus, row, querySelectorAll: () => [row], querySelector: (selector) => (selector === '[data-map-import]' ? form : container) });
        console.error = () => {};
        // Node can't load the map (MapLibre and its CSS), as a browser without WebGL can't: the file part works anyway.
        await initMapDataPage(root);
    });

    test('says what the server would refuse, in its words', () => {
        assert.equal(fileProblem(good), '');
        assert.equal(fileProblem({ name: 'CAMPUS.GEOJSON', size: 20 * 1024 * 1024 }), '');
        assert.equal(fileProblem({ name: 'campus.osm', size: 10 }), 'The map must be a .geojson file.');
        assert.equal(fileProblem({ name: 'campus.geojson', size: 20 * 1024 * 1024 + 1 }), 'The campus.geojson file must be 20 MB or smaller.');
    });

    test('a map that fails to load is marked, so the page can hide it, and the names in the result do nothing', () => {
        assert.ok(root.campus.hasAttribute('data-failed'));
        assert.equal(root.row.disabled, true);
        assert.ok(!form.hasAttribute('data-full'));
        assert.ok(chosen.hidden);
    });

    test('a wrong file is refused at once, and a right one after it takes the error away', () => {
        choose({ name: 'photo.jpg', size: 100 });
        assert.equal(error.textContent, 'The map must be a .geojson file.');
        assert.ok(drop.hasAttribute('data-bad'));
        assert.equal(input.ariaInvalid, 'true');
        assert.deepEqual(input.files, []);
        assert.ok(!form.hasAttribute('data-full'));

        choose(good);
        assert.equal(error.textContent, '');
        assert.ok(!drop.hasAttribute('data-bad'));
        assert.equal(input.ariaInvalid, 'false');
        assert.ok(form.hasAttribute('data-full'));
        assert.equal(chosen.hidden, false);
        assert.equal(name.textContent, 'campus.geojson');
        assert.equal(size.textContent, '30 KB');
    });

    test('coming back with the Back button shows the file the field still holds, or none', () => {
        input.files = [good];
        window.fire('pageshow');
        assert.ok(form.hasAttribute('data-full'));

        input.files = [];
        window.fire('pageshow');
        assert.ok(!form.hasAttribute('data-full'));
        assert.ok(chosen.hidden);
    });

    test('a file held over the box marks it; one dropped beside it does not open in place of the page', () => {
        const drag = (type, target, types = ['Files']) => {
            let stopped = false;
            document.fire(type, { type, target, dataTransfer: { types }, preventDefault: () => (stopped = true) });
            return stopped;
        };
        assert.equal(drag('dragover', input), false);
        assert.ok(form.hasAttribute('data-over'));

        assert.equal(drag('dragover', root), true);
        assert.ok(!form.hasAttribute('data-over'));
        assert.equal(drag('drop', root), true);

        drag('dragover', input);
        assert.equal(drag('drop', input), false);
        assert.ok(!form.hasAttribute('data-over'));

        // Text dragged on the page is left alone.
        assert.equal(drag('dragover', root, ['text/plain']), false);
    });
});
