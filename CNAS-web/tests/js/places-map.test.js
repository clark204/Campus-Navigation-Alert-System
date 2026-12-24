import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { nearestPin } from '../../resources/js/places-map.js';

describe('saved places: tapping the map', () => {
    const pins = [{ code: 'r1', x: 100, y: 100 }, { code: 'r2', x: 200, y: 100 }, { code: 'r3', x: 100, y: 180 }];

    it('shows the place closest to the tap', () => {
        assert.equal(nearestPin(pins, { x: 190, y: 80 }).code, 'r2');
        assert.equal(nearestPin(pins, { x: 0, y: 300 }).code, 'r3');
    });

    it('is null without places', () => assert.equal(nearestPin([], { x: 1, y: 1 }), null));
});
