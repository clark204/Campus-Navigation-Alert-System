import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { buttonLabel } from '../../resources/js/sidebar.js';

describe('sidebar menu button', () => {
    it('says what it does beside the page', () => {
        assert.equal(buttonLabel({ beside: true, small: false, open: false }), 'Make the menu smaller');
        assert.equal(buttonLabel({ beside: true, small: true, open: false }), 'Show menu names');
    });

    it('says what it does for the drawer, whatever size was saved on a wide screen', () => {
        assert.equal(buttonLabel({ beside: false, small: true, open: false }), 'Open navigation');
        assert.equal(buttonLabel({ beside: false, small: true, open: true }), 'Close navigation');
    });
});
