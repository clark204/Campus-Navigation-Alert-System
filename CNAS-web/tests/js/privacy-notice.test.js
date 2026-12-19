// The data privacy notice pop-up on the first registration step (docs/registration.md).
import assert from 'node:assert/strict';
import test from 'node:test';
import { closesNotice } from '../../resources/js/privacy-notice.js';

test('only a new or changed alert closes the privacy notice', () => {
    assert.equal(closesNotice({ status: 'active', version: '1-a' }, undefined), true);
    assert.equal(closesNotice({ status: 'active', version: '1-b' }, '1-a'), true);
    assert.equal(closesNotice({ status: 'active', version: '1-a' }, '1-a'), false);
    assert.equal(closesNotice({ status: 'resolved', version: '1-c' }, '1-a'), false);
    assert.equal(closesNotice(null, undefined), false);
});
