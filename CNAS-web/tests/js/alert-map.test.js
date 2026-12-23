import assert from 'node:assert/strict';
import { test } from 'node:test';
import { agoText } from '../../resources/js/alert-map.js';

test('how long ago an alert was sent', () => {
    assert.equal(agoText(20), 'just now');
    assert.equal(agoText(60), '1 minute ago');
    assert.equal(agoText(59 * 60 + 59), '59 minutes ago');
    assert.equal(agoText(2 * 3600), '2 hours ago');
    assert.equal(agoText(26 * 3600), '1 day ago');
});
