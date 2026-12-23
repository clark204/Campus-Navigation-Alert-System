import assert from 'node:assert/strict';
import { test } from 'node:test';
import { canBeCor, sizeText } from '../../resources/js/cor-import.js';

test('only a PDF of up to 5 MB can be a COR', () => {
    const MB = 1024 * 1024;
    assert.ok(canBeCor({ name: 'cor.pdf', type: 'application/pdf', size: 5 * MB }));
    assert.ok(canBeCor({ name: 'COR.PDF', type: '', size: 100 }));
    assert.ok(!canBeCor({ name: 'cor.jpg', type: 'image/jpeg', size: 100 }));
    assert.ok(!canBeCor({ name: 'cor.pdf', type: 'application/pdf', size: 5 * MB + 1 }));
});

test('the size of the file in words', () => {
    assert.equal(sizeText(10), '1 KB');
    assert.equal(sizeText(312 * 1024), '312 KB');
    assert.equal(sizeText(1.25 * 1024 * 1024), '1.3 MB');
});
