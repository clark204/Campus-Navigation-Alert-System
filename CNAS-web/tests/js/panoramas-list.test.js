// Admin > 360° photos (panoramas-list.js): the photos in the viewer's shape, the words under the open one, and what is near
// the mouse on the map.
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { nearestDot, peekAt, photosOf, wordsFor } from '../../resources/js/panoramas-list.js';

describe('360° photos list', () => {
    test('a photo of the page becomes a point of the viewer', () => {
        const [photo] = photosOf([{ code: 'pn3', name: 'Point 3', where: 'Near Court, pn3', is_visible: false, floor: 1, north_offset: 0, latitude: '8.54', longitude: '124.74', image: '/i.jpg', thumb: '/t.jpg' }]);
        assert.deepEqual(photo, { id: 'pn3', name: 'Point 3', where: 'Near Court, pn3', shown: false, floor: 1, northOffset: 0, image: '/i.jpg', thumb: '/t.jpg', coord: [124.74, 8.54] });
    });

    test('without north a photo can’t be shown, and setting it comes first', () => {
        assert.deepEqual(wordsFor({ northOffset: null }), { locked: true, toggle: 'Set north to show it', edit: 'Set north' });
        // North at 0 degrees is set.
        assert.equal(wordsFor({ northOffset: 0 }).locked, false);
    });

    test('a press takes the nearest dot, and none when all are too far', () => {
        const dots = [{ id: 'far', at: { x: 100, y: 100 } }, { id: 'near', at: { x: 112, y: 100 } }];
        assert.equal(nearestDot(dots, { x: 108, y: 100 }).id, 'near');
        assert.equal(nearestDot(dots, { x: 140, y: 100 }), null);
        assert.equal(nearestDot([], { x: 0, y: 0 }), null);
    });

    test('the small picture stays on the map', () => {
        assert.deepEqual(peekAt({ x: 300, y: 300 }, 600), { x: 212, y: 168 }); // above the dot, in its middle
        assert.deepEqual(peekAt({ x: 5, y: 300 }, 600), { x: 8, y: 168 });
        assert.deepEqual(peekAt({ x: 595, y: 40 }, 600), { x: 416, y: 56 }); // under it: no room above
    });
});
