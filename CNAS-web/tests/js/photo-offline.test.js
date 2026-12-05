import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { offlineView, sizeLabel } from '../../resources/js/photo-offline.js';

describe('the "Street view photos" settings card', () => {
    test('offers every photo with its size when none are saved', () => {
        const view = offlineView({ phase: 'ready', saved: 0, total: 42 });
        assert.equal(view.save, 'Save all photos (about 84 MB)');
        assert.equal(view.remove, false);
    });

    test('offers only the missing ones when some are kept, and can remove them', () => {
        const view = offlineView({ phase: 'ready', saved: 40, total: 42 });
        assert.equal(view.status, '40 of 42 photos saved on this browser.');
        assert.equal(view.save, 'Save the other 2 photos (about 4 MB)');
        assert.equal(view.remove, true);
    });

    test('shows progress while saving, with the button off', () => {
        const view = offlineView({ phase: 'saving', saved: 0, total: 42, done: 7 });
        assert.match(view.status, /7 of 42/);
        assert.equal(view.saveDisabled, true);
        assert.equal(view.remove, false);
    });

    test('says when everything is saved, and that new photos follow', () => {
        const view = offlineView({ phase: 'ready', saved: 42, total: 42, offline: true });
        assert.equal(view.save, null);
        assert.match(view.status, /All 42 photos are saved.*New photos are added/);
    });

    test('explains a browser that cannot keep photos, a failed list and no photos, with no buttons', () => {
        for (const state of [{ phase: 'unavailable' }, { phase: 'failed' }, { phase: 'ready', total: 0 }]) {
            const view = offlineView(state);
            assert.equal(view.save, null);
            assert.equal(view.remove, false);
            assert.equal(view.bar, false);
        }
    });

    test('a size is never under 1 MB', () => {
        assert.equal(sizeLabel(0.1), 'about 1 MB');
    });
});
