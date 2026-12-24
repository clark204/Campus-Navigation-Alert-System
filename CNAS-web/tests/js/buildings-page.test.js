// Admin > Buildings and Rooms (buildings-page.js): where the signs stand, the search, what a press or typing shows on the
// map, and the warnings of the edit form.
import assert from 'node:assert/strict';
import { beforeEach, describe, test } from 'node:test';
import { clashes, connectForm, connectList, initClashes, initHeard, initLeaving, initSearch, placeSigns, sentence, shapeOf, standAt } from '../../resources/js/buildings-page.js';
import { roofEdges } from '../../resources/js/roof-edges.js';

/** A stand-in for an element: attributes, listeners, and fire() to call them. */
function element(more = {}) {
    const attributes = new Map();
    const listeners = {};
    return {
        dataset: {},
        hidden: false,
        textContent: '',
        scrolled: 0,
        setAttribute: (name, value) => attributes.set(name, value),
        getAttribute: (name) => attributes.get(name) ?? null,
        hasAttribute: (name) => attributes.has(name),
        toggleAttribute: (name, on) => (on ? attributes.set(name, '') : attributes.delete(name)),
        addEventListener: (type, listener) => (listeners[type] ??= []).push(listener),
        fire: (type, event = {}) => listeners[type]?.forEach((listener) => listener(event)),
        focus: () => {},
        scrollIntoView() { this.scrolled += 1; },
        ...more,
    };
}

describe('buildings: the signs on the map', () => {
    test('the middle of a shape is its middle, also when one side has more corners', () => {
        const { at, size, spots } = shapeOf([[124.75, 8.5], [124.752, 8.5], [124.754, 8.5], [124.754, 8.502], [124.75, 8.502], [124.75, 8.5]]);
        assert.deepEqual(at.map((degrees) => degrees.toFixed(6)), ['124.752000', '8.501000']);
        assert.ok(size > 0);
        assert.equal(spots[0], at);
        assert.equal(spots.length, 11);
    });

    const sign = (x, more = {}) => ({ spots: [{ x, y: 50 }], width: 40, height: 20, pinned: false, ...more });

    test('a sign takes the first spot where it lies over no other, and waits when there is none', () => {
        assert.deepEqual(placeSigns([sign(50), sign(60), sign(150)], 400), [0, -1, 0]);
        assert.deepEqual(placeSigns([sign(50), sign(60, { spots: [{ x: 60, y: 50 }, { x: 60, y: 90 }] })], 400), [0, 1]);
    });

    test('a sign that would be cut off by the edge of the map waits, but the pressed one always stands', () => {
        assert.deepEqual(placeSigns([sign(10), sign(395), sign(200, { spots: [{ x: 200, y: 10 }] })], 400), [-1, -1, -1]);
        assert.deepEqual(placeSigns([sign(10, { pinned: true }), sign(20)], 400), [0, -1]);
    });

    test('no other sign covers the pressed place', () => {
        const signs = [sign(200, { pinned: true, spots: [{ x: 200, y: 50 }] }), sign(200, { spots: [{ x: 200, y: 80 }] }), sign(300)];
        assert.deepEqual(placeSigns(signs, 400), [0, 0, 0]);
        assert.deepEqual(placeSigns(signs, 400, [{ x: 200, y: 70 }]), [0, -1, 0]);
    });

    test('a pressed place at the edge of the campus moves away from the empty ground, and its sign is never cut off', () => {
        const frame = { width: 700, height: 600 };
        const sign = { width: 200, height: 60, lift: 40 };
        const middle = { x: 350, y: 300 };
        assert.deepEqual(standAt({ place: middle, middle, frame, sign }), [0, 50]);
        assert.deepEqual(standAt({ place: { x: 1350, y: -700 }, middle, frame, sign }), [140, -70]);
        assert.deepEqual(standAt({ place: { x: -650, y: 1300 }, middle, frame, sign }), [-140, 170]);
        // A phone: hardly any room beside the sign, and only as high as the sign fits.
        assert.deepEqual(standAt({ place: { x: 1350, y: -700 }, middle, frame: { width: 350, height: 230 }, sign: { width: 270, height: 80, lift: 40 } }), [28, 17]);
    });

    test('every roof gets a dark edge along the inside of its sides', () => {
        const square = [[124.75, 8.5], [124.751, 8.5], [124.751, 8.501], [124.75, 8.501], [124.75, 8.5]];
        const feature = (type, ring) => ({ properties: { id: 'b1', type, floors: 2 }, geometry: { coordinates: [ring] } });
        for (const ring of [square, square.toReversed()]) {
            const { features } = roofEdges({ features: [feature('building', ring), feature('facility', ring)] });
            assert.equal(features.length, 1);
            assert.deepEqual(features[0].properties, { id: 'b1', floors: 2 });
            assert.equal(features[0].geometry.coordinates.length, 4);
            for (const [lng, lat] of features[0].geometry.coordinates.flat(2)) {
                assert.ok(lng >= 124.75 - 1e-9 && lng <= 124.751 + 1e-9 && lat >= 8.5 - 1e-9 && lat <= 8.501 + 1e-9);
            }
        }
    });
});

describe('buildings: the list', () => {
    let root, input, rows, groups, none, found, showAll, said, view, shown, search;
    const row = (code, text) => {
        const button = element({ disabled: true });
        return Object.assign(element({ dataset: { place: code, search: text }, button }), { querySelector: () => button });
    };
    const group = (members) => {
        const count = element();
        return Object.assign(element({ count }), { querySelector: () => count, querySelectorAll: () => members });
    };
    const escape = () => window.fire('keydown', { key: 'Escape' });
    const type = (words) => {
        input.value = words;
        input.fire('input');
    };
    const pressed = () => rows.filter((each) => each.button.getAttribute('aria-pressed') === 'true').map((each) => each.dataset.place);

    beforeEach(() => {
        globalThis.window = element();
        globalThis.matchMedia = () => ({ matches: false });
        rows = [row('b8', 'library building b8 the library building'), row('b1', 'building 01 b1 building 01 building'), row('b14', 'court b14 the court facility')];
        groups = [group(rows.slice(0, 2)), group(rows.slice(2))];
        [input, none, found, showAll, said] = [element({ value: '' }), element({ hidden: true }), element(), element(), element()];
        const one = { '[data-search-places]': input, '[data-none]': none, '[data-found]': found, '[data-show-all]': showAll, '[data-pressed]': said };
        root = { querySelector: (selector) => one[selector], querySelectorAll: (selector) => (selector === '[data-place]' ? rows : groups) };
        shown = [];
        view = {
            brought: 0,
            press: (code, options) => { shown.push([code, options?.jump ?? false]); return code ? `${code}. “Turn left near it.”` : ''; },
            only: (codes) => (view.codes = codes),
            over: () => {},
            stays: () => true,
            bring: () => (view.brought += 1),
        };
        search = initSearch(root);
    });

    test('search hides what does not match, and a group with nothing left', () => {
        type('LIBRARY  the');
        assert.deepEqual(rows.map((each) => each.hidden), [false, true, true]);
        assert.deepEqual(groups.map((each) => each.hidden), [false, true]);
        assert.equal(groups[0].count.textContent, 1);
        assert.equal(found.textContent, '1 of 3 found');
        assert.equal(none.hidden, true);
    });

    test('rows that came later are searched too when the list is looked through again', () => {
        type('court');
        rows.push(row('b15', 'court two b15'));
        search.filter();
        assert.deepEqual(search.codes, ['b14', 'b15']);
        assert.equal(found.textContent, '2 of 4 found');
    });

    test('a search without a match says so, and "Show all" takes it back', () => {
        type('gym');
        assert.equal(none.hidden, false);
        showAll.fire('click');
        assert.equal(input.value, '');
        assert.equal(none.hidden, true);
        assert.deepEqual(rows.map((each) => each.hidden), [false, false, false]);
    });

    test('a press shows the place, a second press lets go, and only one is pressed at a time', () => {
        connectList(root, view, search, '');
        assert.ok(rows.every((each) => each.button.disabled === false));
        rows[0].button.fire('click');
        rows[2].button.fire('click');
        assert.deepEqual(pressed(), ['b14']);
        assert.ok(rows[2].hasAttribute('data-on') && !rows[0].hasAttribute('data-on'));
        rows[2].button.fire('click');
        assert.deepEqual(pressed(), []);
        assert.deepEqual(shown.slice(1), [['b8', false], ['b14', false], [null, false]]);
    });

    test('a press is read out to screen readers, and Escape lets go of it', () => {
        connectList(root, view, search, '');
        rows[0].button.fire('click');
        assert.equal(said.textContent, 'b8. “Turn left near it.”');
        escape();
        assert.deepEqual([pressed(), said.textContent], [[], '']);
        const presses = shown.length;
        escape();
        assert.equal(shown.length, presses);
    });

    test('on a short screen, where the map scrolls away, a press on a row brings it back and one on the map stays there', () => {
        connectList(root, view, search, '');
        rows[0].button.fire('click');
        assert.equal(view.brought, 0);

        view.stays = () => false;
        rows[1].button.fire('click');
        assert.equal(view.brought, 1);
        rows[1].button.fire('click');
        assert.equal(view.brought, 1);
        view.onPress('b14');
        assert.equal(rows[2].scrolled, 0);
    });

    test('on Rooms a press on a building brings its rooms into view', () => {
        groups[0].dataset = { group: 'b1' };
        rows.forEach((each, i) => (each.dataset.place = `r${i}`));
        connectList(root, view, initSearch(root), '');
        view.onPress('b1');
        assert.deepEqual([groups[0].scrolled, groups[1].scrolled, pressed()], [1, 0, []]);
    });

    test('a press on the map is a press on its row, which comes into view', () => {
        connectList(root, view, search, '');
        view.onPress('b1');
        assert.deepEqual(pressed(), ['b1']);
        assert.equal(rows[1].scrolled, 1);
        view.onPress(null);
        assert.deepEqual(pressed(), []);
    });

    test('searching shows its matches on the map and lets go of the pressed place', () => {
        connectList(root, view, search, '');
        rows[0].button.fire('click');
        type('court');
        assert.deepEqual(view.codes, ['b14']);
        assert.deepEqual(pressed(), []);
        assert.deepEqual(shown.at(-1), [null, false]);
    });

    test('after an edit the list opens at that place; an unknown one is left alone', () => {
        connectList(root, view, search, 'b14');
        assert.deepEqual(pressed(), ['b14']);
        assert.deepEqual(shown, [['b14', true]]);
        assert.equal(rows[2].scrolled, 1);

        connectList(root, view, search, 'b99"]');
        assert.deepEqual(shown.at(-1), [null, true]);
    });
});

describe('buildings: the edit form', () => {
    let form, fields, parts, spoken;

    beforeEach(() => {
        spoken = [];
        globalThis.window = element({ speechSynthesis: {} });
        globalThis.localStorage = { getItem: () => null };
        globalThis.speechSynthesis = { getVoices: () => [], cancel: () => {}, speak: ({ text }) => spoken.push(text), addEventListener: () => {} };
        globalThis.SpeechSynthesisUtterance = class { constructor(text) { this.text = text; } };
        fields = { name: { value: 'Library Building' }, landmark_name: { value: ' the Library ' } };
        parts = { said: element(), spoken: element(), unsaid: element(), listen: element({ hidden: true }) };
        form = element({ elements: fields, querySelector: (selector) => parts[selector.slice(6, -1)] });
    });

    test('the sentence follows the field, and Listen reads what stands there', () => {
        initHeard(form);
        assert.equal(parts.spoken.textContent, 'the Library');
        assert.deepEqual([parts.said.hidden, parts.unsaid.hidden, parts.listen.hidden], [false, true, false]);
        fields.landmark_name.value = 'the Learning Commons';
        form.fire('input');
        parts.listen.fire('click');
        assert.deepEqual(spoken, ['Turn left near the Learning Commons.']);
        assert.equal(spoken[0], sentence('the Learning Commons'));
    });

    test('an empty direction name has nothing to listen to', () => {
        fields.landmark_name.value = '  ';
        initHeard(form);
        assert.deepEqual([parts.said.hidden, parts.unsaid.hidden, parts.listen.hidden], [true, false, true]);
    });

    test('the sign on the map says what is typed, also for a place that directions never name', () => {
        const written = [];
        const view = { press: (code, options) => written.push([code, options]), write: (words) => written.push(words) };
        connectForm(form, 'b8', view);
        assert.deepEqual(written, [['b8', { jump: true }], { name: 'Library Building', spoken: 'the Library' }]);

        delete fields.landmark_name;
        fields.name.value = '';
        assert.doesNotThrow(() => initHeard(form));
        connectForm(form, 'b16', view);
        assert.deepEqual(written.at(-1), { name: '', spoken: undefined });
    });

    test('a name that another place has is found, however it is written', () => {
        const others = [{ name: 'Court', spoken: 'the Court' }, { name: 'Open Field', spoken: null }];
        assert.match(clashes({ name: ' the  COURT', spoken: '' }, others).name, /^Another place has this name too/);
        assert.match(clashes({ name: 'Gym', spoken: 'court' }, others).landmark_name, /^Directions say this for Court too/);
        assert.deepEqual(clashes({ name: 'Gym', spoken: undefined }, others), { name: '', landmark_name: '' });
        assert.deepEqual(clashes({ name: '', spoken: ' ' }, others), { name: '', landmark_name: '' });
    });

    test('the warning is there when the page opens, waits for a pause in the typing, and goes away again', (t) => {
        t.mock.timers.enable({ apis: ['setTimeout'] });
        const boxes = ['name', 'landmark_name'].map((clash) => element({ dataset: { clash } }));
        form.dataset.others = JSON.stringify([{ name: 'Court', spoken: 'the Library' }]);
        form.querySelectorAll = () => boxes;
        initClashes(form);
        assert.deepEqual(boxes.map((box) => box.textContent !== ''), [false, true]);

        [fields.name.value, fields.landmark_name.value] = ['Court', 'the Learning Commons'];
        form.fire('input');
        assert.deepEqual(boxes.map((box) => box.textContent !== ''), [false, true]);
        t.mock.timers.tick(400);
        assert.deepEqual(boxes.map((box) => box.textContent !== ''), [true, false]);
    });

    test('leaving asks only when a typed name is not saved, and saving never asks', () => {
        const leave = () => {
            let asked = false;
            window.fire('beforeunload', { preventDefault: () => (asked = true) });
            return asked;
        };
        fields.name.dataset = { saved: 'Library Building' };
        fields.landmark_name.dataset = { saved: ' the Library ' };
        initLeaving(form);
        assert.equal(leave(), false);
        fields.landmark_name.value = 'the Commons';
        assert.equal(leave(), true);
        form.fire('submit');
        assert.equal(leave(), false);
    });
});
