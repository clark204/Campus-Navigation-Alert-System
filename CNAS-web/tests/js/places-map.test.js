import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { nearestPin } from '../../resources/js/places-map.js';

describe('saved places: tapping the map', () => {
    const pins = [{ code: 'r1', x: 0.2, y: 0.5 }, { code: 'r2', x: 0.4, y: 0.5 }, { code: 'r3', x: 0.2, y: 0.8 }];

    it('shows the place closest to the tap', () => {
        assert.equal(nearestPin(pins, [0.38, 0.45], 2).code, 'r2');
        assert.equal(nearestPin(pins, [0, 1], 2).code, 'r3');
    });

    it('measures on the drawing, which is wider than it is high', () => {
        // 0.12 across is farther than 0.2 down when the map is twice as wide as high.
        assert.equal(nearestPin(pins, [0.32, 0.65], 4).code, 'r2');
        assert.equal(nearestPin(pins, [0.22, 0.64], 4).code, 'r1');
    });

    it('is null without places', () => assert.equal(nearestPin([], [0.5, 0.5], 2), null));
});
