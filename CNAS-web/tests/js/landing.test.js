import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, test } from 'node:test';
import { campusFrom, distanceText, placeDetail, searchPlaces, walkTime } from '../../resources/js/landing/campus-data.js';

const load = (file) => JSON.parse(readFileSync(new URL(`../../database/data/maps/${file}`, import.meta.url)));
const mapData = () => ({
    paths: load('paths.geojson'),
    entrances: load('entrances.geojson'),
    stairs: load('stairs.geojson'),
    buildings: load('buildings.geojson'),
    landmarks: load('landmarks.json'),
});
const campus = campusFrom(mapData());
const room = (name) => campus.places.find((place) => place.name === name);

describe('landing page campus', () => {
    test('every room can be walked to from the Entrance Gate, with steps that end at its door', () => {
        assert.equal(campus.gate.name, 'Entrance Gate');
        assert.ok(campus.places.length > 0);
        for (const place of campus.places) {
            const route = campus.routeTo(place);
            assert.ok(route, place.name);
            assert.ok(route.meters > 0, place.name);
            assert.ok(Math.hypot(route.points[0][0] - campus.gate.at[0], route.points[0][1] - campus.gate.at[1]) < 0.01, place.name);
            assert.match(route.steps.at(-1).text, /arrived/i, place.name);
        }
    });

    test('meters on campus turn back into the coordinates they came from (the walk on the admin map)', () => {
        const [lng, lat] = campus.toLngLat(campus.toMeters([124.5, 8.54]));
        assert.ok(Math.abs(lng - 124.5) < 1e-9 && Math.abs(lat - 8.54) < 1e-9);
    });

    test('a room upstairs ends its route on its own floor', () => {
        assert.equal(campus.routeTo(room('NEE 201')).points.at(-1)[2], 2);
    });

    test('the court is open ground and the guard post stands', () => {
        assert.ok(campus.areas.some((area) => area.name === 'Court'));
        assert.ok(campus.blocks.some((block) => block.name === 'Guard Post'));
        assert.ok(!campus.blocks.some((block) => block.type === 'campus' || block.type === 'evacuation'));
    });

    test('the way out starts at the room and ends in the evacuation area', () => {
        const wayOut = campus.wayOutFrom(room('ComLab 4'));
        const area = campus.areas.find((shape) => shape.type === 'evacuation');
        const xs = area.ring.map(([x]) => x);
        assert.ok(wayOut.length > 2);
        assert.ok(wayOut.at(-1)[0] > Math.min(...xs) && wayOut.at(-1)[0] < Math.max(...xs));
    });

    test('there is no way out on a map without an evacuation area', () => {
        const data = mapData();
        data.buildings.features = data.buildings.features.filter((f) => f.properties.type !== 'evacuation');
        const other = campusFrom(data);
        assert.equal(other.wayOutFrom(other.places[0]), null);
    });
});

describe('landing page room search', () => {
    test('rooms whose name starts with the words typed come first', () => {
        // Every room of "Building 01" contains "comlab 1"'s words, so only the order tells ComLab 1 apart.
        assert.equal(searchPlaces(campus.places, 'comlab 1')[0].name, 'ComLab 1');
    });

    test('finds rooms by their building and ignores capitals; nothing typed lists every room', () => {
        assert.ok(searchPlaces(campus.places, 'NEE BUILDING').every((place) => place.building === 'NEE Building'));
        assert.deepEqual(searchPlaces(campus.places, 'no such room'), []);
        assert.equal(searchPlaces(campus.places, ' ').length, campus.places.length);
    });
});

describe('landing page wording', () => {
    test('names the floor only upstairs', () => {
        assert.equal(placeDetail({ building: 'Library Building', floor: 1 }), 'Library Building');
        assert.equal(placeDetail({ building: 'Library Building', floor: 2 }), 'Library Building, 2nd floor');
        assert.equal(placeDetail({ building: 'Library Building', floor: 4 }), 'Library Building, 4th floor');
    });

    test('distances are rounded to 5 meters, as on /navigate, except very short ones', () => {
        assert.equal(distanceText(7.4), '7 m');
        assert.equal(distanceText(73.2), '75 m');
    });

    test('a short walk is at least a minute', () => {
        assert.equal(walkTime(10), 'about 1 min walk');
        assert.equal(walkTime(144), 'about 2 min walk');
    });
});
