import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, test } from 'node:test';
import {
    buildingAt,
    buildingInFront,
    buildingName,
    createFacingCheck,
    directionText,
    faceText,
    namedBuildings,
    sideFor,
    stretchFace,
} from '../../resources/js/navigation/ahead.js';
import { createCompass, createHeading, headingFromOrientation, shortestBearing } from '../../resources/js/navigation/heading.js';
import { buildGraph, listPlaces } from '../../resources/js/navigation/graph.js';
import { buildManeuvers } from '../../resources/js/navigation/instructions.js';
import { findRoute } from '../../resources/js/navigation/router.js';

// ~1 m in degrees near the campus (8.54° N).
const ORIGIN = [124.7, 8.54];
const M = 1 / 111320;
const K = Math.cos(ORIGIN[1] * (Math.PI / 180));
// The point `distance` meters from ORIGIN at compass bearing `bearing`.
const at = (bearing, distance) => {
    const r = (bearing * Math.PI) / 180;
    return [ORIGIN[0] + (Math.sin(r) * distance * M) / K, ORIGIN[1] + Math.cos(r) * distance * M];
};
// A square building `size` meters wide centered `distance` meters away at `bearing`.
const square = (id, name, bearing, distance, size = 10) => {
    const [lng, lat] = at(bearing, distance);
    const [dx, dy] = [(size / 2) * (M / K), (size / 2) * M];
    return {
        type: 'Feature',
        properties: { id, name, type: 'building' },
        geometry: { type: 'Polygon', coordinates: [[[lng - dx, lat - dy], [lng + dx, lat - dy], [lng + dx, lat + dy], [lng - dx, lat + dy], [lng - dx, lat - dy]]] },
    };
};
const list = (...features) => namedBuildings({ type: 'FeatureCollection', features });

describe('the building in front', () => {
    test('a building within the ±30° cone counts; one outside it does not', () => {
        const buildings = list(square('b1', 'Library', 25, 40), square('b2', 'Gym', 35, 40));
        assert.equal(buildingInFront(buildings, ORIGIN, 0)?.label, 'Library');
        assert.equal(buildingInFront(list(square('b2', 'Gym', 35, 40)), ORIGIN, 0), null);
    });

    test('up to about 80 m away', () => {
        assert.equal(buildingInFront(list(square('b1', 'Library', 0, 70)), ORIGIN, 0)?.label, 'Library');
        assert.equal(buildingInFront(list(square('b1', 'Library', 0, 95)), ORIGIN, 0), null);
    });

    test('of several, the nearest', () => {
        const buildings = list(square('b1', 'Library', 10, 60), square('b2', 'Gym', -15, 25), square('b3', 'Canteen', 0, 45));
        const ahead = buildingInFront(buildings, ORIGIN, 0);
        assert.equal(ahead.label, 'Gym');
        assert.ok(Math.abs(ahead.distance - 20) < 1.5, `distance ${ahead.distance}`);
    });

    test('works across north: 359° and 1° see the same building', () => {
        const buildings = list(square('b1', 'Library', 5, 40));
        assert.equal(buildingInFront(buildings, ORIGIN, 359)?.label, 'Library');
        assert.equal(buildingInFront(list(square('b1', 'Library', 350, 40)), ORIGIN, 2)?.label, 'Library');
        assert.equal(buildingInFront(list(square('b1', 'Library', 180, 40)), ORIGIN, 359), null);
    });

    test('a wide building straight ahead counts even when its middle is off to the side', () => {
        // 100 m wide, its middle 40 m to the right of the person's line, 10 m ahead: the line still runs into it.
        const [lng, lat] = at(0, 15);
        const wide = {
            type: 'Feature',
            properties: { id: 'b1', name: 'Gym', type: 'building' },
            geometry: { type: 'Polygon', coordinates: [[[lng - (10 * M) / K, lat - 5 * M], [lng + (90 * M) / K, lat - 5 * M], [lng + (90 * M) / K, lat + 5 * M], [lng - (10 * M) / K, lat + 5 * M], [lng - (10 * M) / K, lat - 5 * M]]] },
        };
        assert.equal(buildingInFront(namedBuildings({ features: [wide] }), ORIGIN, 0)?.label, 'Gym');
    });

    test('the building the person is in, and unknown headings, give nothing', () => {
        assert.equal(buildingInFront(list(square('b1', 'Library', 0, 0, 30)), ORIGIN, 0), null);
        assert.equal(buildingInFront(list(square('b1', 'Library', 0, 40)), ORIGIN, null), null);
    });

    test('names students know: the landmark name, else the name, never a code', () => {
        const feature = (props) => ({ properties: { type: 'building', ...props } });
        assert.equal(buildingName(feature({ id: 'b8', name: 'Library Building' }), { buildings: { b8: 'the Library' } }), 'the Library');
        assert.equal(buildingName(feature({ id: 'b3', name: 'Registrar' }), {}), 'Registrar');
        assert.equal(buildingName(feature({ id: 'b7', name: 'b7' }), {}), null);
        assert.deepEqual(list(square('b1', 'b1', 0, 40)), []);
        assert.equal(list(square('b1', 'the Library', 0, 40))[0].label, 'Library');
    });

    test('a tap on a building, or just beside it, picks it', () => {
        const buildings = list(square('b1', 'Library', 0, 40), square('b2', 'Gym', 90, 40));
        assert.equal(buildingAt(buildings, at(0, 40))?.label, 'Library');
        assert.equal(buildingAt(buildings, at(0, 51))?.label, 'Library');
        assert.equal(buildingAt(buildings, at(45, 30)), null);
    });
});

describe('which way to go', () => {
    test('ahead, left, right and behind, across north', () => {
        assert.equal(sideFor(350, 10), 'ahead');
        assert.equal(sideFor(0, 90), 'right');
        assert.equal(sideFor(10, 280), 'left');
        assert.equal(sideFor(359, 175), 'behind');
        assert.equal(directionText('left'), 'Your destination is on your left');
        assert.equal(directionText('behind', { stairs: true }), 'The stairs are behind you');
    });

    test('facing the wrong way starts over 135° and clears under 90°, once', () => {
        const check = createFacingCheck();
        assert.deepEqual(check.update(120), { turnAround: false, started: false });
        assert.deepEqual(check.update(-150), { turnAround: true, started: true });
        assert.deepEqual(check.update(170), { turnAround: true, started: false });
        // Wobbling back to 100° keeps it; 80° clears it.
        assert.equal(check.update(100).turnAround, true);
        assert.equal(check.update(80).turnAround, false);
        assert.equal(check.update(140).started, true);
        // Unknown heading: no warning.
        assert.equal(check.update(null).turnAround, false);
    });

    test('"Face …, then walk straight …" shows for the first meters of the stretch only', () => {
        assert.equal(faceText('the Library', 41), 'Face the Library, then walk straight 40 meters');
        assert.equal(faceText('the Library', 1.2), 'Face the Library, then walk straight 1 meter');
        const maneuvers = [
            { type: 'depart', along: 0, face: { from: 2, text: 'Face A' } },
            { type: 'turn', along: 40, face: null },
            { type: 'turn', along: 70, face: { from: 70, text: 'Face B' } },
            { type: 'arrive', along: 120 },
        ];
        assert.equal(stretchFace(maneuvers, 10), 'Face A');
        assert.equal(stretchFace(maneuvers, 20), null);
        assert.equal(stretchFace(maneuvers, 45), null);
        assert.equal(stretchFace(maneuvers, 80), 'Face B');
        assert.equal(stretchFace(maneuvers, 90), null);
    });
});

describe('heading sources', () => {
    const tracker = ({ gps = null, gpsAt = 0, start = null } = {}) => ({
        filter: { heading: gps === null ? { value: null, source: 'unknown' } : { value: gps, source: 'gps', at: gpsAt } },
        startFacing: start === null ? null : { value: start, source: 'door' },
    });

    test('compass readings are smoothed across north, not averaged to south', () => {
        const compass = createCompass({ smoothing: 0.5 });
        compass.push(358, { t: 0 });
        compass.push(4, { t: 10 });
        const value = compass.value(20);
        assert.ok(value > 359 || value < 2, `smoothed ${value}`);
        // One wild reading moves it only part way.
        compass.push(90, { t: 30 });
        assert.ok(compass.value(40) < 60);
    });

    test('an inaccurate or silent compass is not used', () => {
        const compass = createCompass({ keepMs: 1000 });
        compass.push(80, { accurate: false, t: 0 });
        assert.equal(compass.value(10), null);
        assert.equal(compass.status(10), 'inaccurate');
        compass.push(80, { t: 100 });
        assert.equal(Math.round(compass.value(200)), 80);
        assert.equal(compass.value(2000), null);
        assert.equal(compass.status(2000), 'quiet');
    });

    test('best first: compass, then walking, then the start door', () => {
        const heading = createHeading();
        assert.deepEqual(heading.resolve(tracker({ start: 30 }), 0), { value: 30, source: 'door' });
        assert.equal(heading.resolve(tracker({ gps: 90, start: 30 }), 0).source, 'gps');
        heading.compass.push(200, { t: 0 });
        const compass = heading.resolve(tracker({ gps: 90, start: 30 }), 10);
        assert.equal(compass.source, 'compass');
        assert.equal(Math.round(compass.value), 200);
        assert.deepEqual(createHeading().resolve(tracker(), 0), { value: null, source: 'unknown' });
    });

    test('"I\'m facing…" beats the start door and an older walking direction, until a newer one comes', () => {
        const heading = createHeading();
        heading.setManual(-90, 5000);
        assert.deepEqual(heading.resolve(tracker({ start: 30 }), 5000), { value: 270, source: 'manual' });
        assert.equal(heading.resolve(tracker({ gps: 90, gpsAt: 4000 }), 6000).source, 'manual');
        assert.equal(heading.resolve(tracker({ gps: 90, gpsAt: 7000 }), 7000).source, 'gps');
    });

    test('the debug panel can force one source (here: no compass)', () => {
        const heading = createHeading();
        heading.compass.push(200, { t: 0 });
        heading.force = 'gps';
        assert.equal(heading.resolve(tracker({ gps: 90, start: 30 }), 10).source, 'gps');
        heading.force = 'door';
        assert.equal(heading.resolve(tracker({ gps: 90, start: 30 }), 10).source, 'door');
        heading.force = 'none';
        assert.equal(heading.resolve(tracker({ gps: 90 }), 10).value, null);
    });

    test('the map turns the short way round', () => {
        assert.equal(shortestBearing(350, 10), 370);
        assert.equal(shortestBearing(10, 350), -10);
        assert.equal(shortestBearing(720, 90), 810);
    });

    test('a browser orientation event gives a compass heading', () => {
        assert.equal(headingFromOrientation({ webkitCompassHeading: 123 }), 123);
        // Lying flat: the heading is 360 - alpha.
        assert.ok(Math.abs(headingFromOrientation({ alpha: 90, beta: 0, gamma: 0 }) - 270) < 1e-6);
        // Held upright (beta 90°), the back camera looks the same way.
        assert.ok(Math.abs(headingFromOrientation({ alpha: 90, beta: 90, gamma: 0 }) - 270) < 1e-6);
        assert.ok(Math.abs(headingFromOrientation({ alpha: 90, beta: 45, gamma: 0 }) - 270) < 1e-6);
        assert.equal(headingFromOrientation({ alpha: null, beta: 0, gamma: 0 }), null);
    });
});

describe('campus: the building to face at the start and after turns', () => {
    const load = (file) => JSON.parse(readFileSync(new URL(`../../database/data/maps/${file}`, import.meta.url)));
    const campus = { paths: load('paths.geojson'), entrances: load('entrances.geojson'), stairs: load('stairs.geojson'), buildings: load('buildings.geojson'), landmarks: load('landmarks.json') };

    test('names the building ahead in what is said at the start and at a turn, by the names students know', () => {
        const graph = buildGraph(campus);
        const places = listPlaces(graph, campus.paths);
        const from = places.find((p) => p.id === 'p1');
        const to = places.find((p) => p.name.includes('ComLab 1'));
        const maneuvers = buildManeuvers(findRoute(graph, from.nodeId, to.nodeId), graph, {
            landmarks: campus.landmarks,
            buildings: campus.buildings,
            originName: from.name,
            destinationName: to.name,
        });
        const faced = maneuvers.filter((m) => m.face);
        assert.ok(faced.some((m) => m.type === 'depart') && faced.some((m) => m.type === 'turn'));
        for (const m of faced) {
            assert.match(m.face.text, /^Face .+, then walk straight \d+ meters?$/);
            assert.doesNotMatch(m.face.name, /^b\d+$/);
            assert.ok(m.now.endsWith(m.face.text));
            // The screen text stays short; only what is said gains the building.
            assert.ok(!m.text.includes('Face '));
        }
    });
});
