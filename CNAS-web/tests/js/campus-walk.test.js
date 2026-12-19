import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, test } from 'node:test';
import { MIN_WALK, measure, nextRoom, pointAt, tripStages } from '../../resources/js/campus-walk/walk.js';
import { campusFrom } from '../../resources/js/landing/campus-data.js';

const load = (file) => JSON.parse(readFileSync(new URL(`../../database/data/maps/${file}`, import.meta.url)));
const campus = campusFrom({
    paths: load('paths.geojson'),
    entrances: load('entrances.geojson'),
    stairs: load('stairs.geojson'),
    buildings: load('buildings.geojson'),
    landmarks: load('landmarks.json'),
});
const rooms = campus.places.filter((place) => place.floor === 1);

describe('the student walking behind the sign in page', () => {
    test('a trip stops halfway with "Continue walking", then goes on to the room', () => {
        const stages = tripStages('ComLab 4', 120);
        assert.deepEqual(stages.map((stage) => stage.to ?? stage.say[0]), ['Going to', 60, 'Continue walking', 120, 'You have arrived']);
        assert.equal(stages[2].say[1], '60 m to ComLab 4');
    });

    test('a point along the walk lies on the path, and never past its ends', () => {
        const points = [[0, 0], [10, 0], [10, 10]];
        const along = measure(points);
        assert.deepEqual(along, [0, 10, 20]);
        assert.deepEqual(pointAt(points, along, 15), [10, 5]);
        assert.deepEqual(pointAt(points, along, -1), [0, 0]);
        assert.deepEqual(pointAt(points, along, 99), [10, 10]);
    });

    test('from the gate and from every room there is another room to walk to', () => {
        for (const from of [campus.gate, ...rooms]) {
            const next = nextRoom(rooms, from, [], campus.walkBetween);
            assert.ok(next, from.name);
            assert.notEqual(next.room, from);
            assert.ok(measure(next.points).at(-1) >= MIN_WALK, from.name);
        }
    });

    test('a room just visited is left out while there are others', () => {
        const [a, b, c] = rooms;
        const far = () => [[0, 0], [100, 0]];
        assert.equal(nextRoom([a, b, c], a, [b], far).room, c);
        assert.equal(nextRoom([a, b], a, [b], far).room, b);
        assert.equal(nextRoom([a, b], a, [], () => null), null);
    });
});
