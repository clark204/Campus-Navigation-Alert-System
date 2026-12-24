// Admin > Concerns, Accounts (desk.js) and Settings (admin-settings.js): the parts without the page.
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

globalThis.matchMedia ??= () => ({ matches: false });
const { isEdited, versionLine } = await import('../../resources/js/admin-settings.js');
const { pageOf, typedIn } = await import('../../resources/js/desk.js');

const formWith = (typed, ...values) => ({ dataset: { deskTyped: typed }, querySelectorAll: () => values.map(([value, defaultValue = '']) => ({ value, defaultValue })) });

describe('the list and what is open beside it', () => {
    test('the address without its #', () => {
        assert.equal(pageOf('http://site.test/admin/concerns?open=3#reply'), 'http://site.test/admin/concerns?open=3');
        assert.equal(pageOf('http://site.test/admin/concerns'), 'http://site.test/admin/concerns');
    });

    test('names what was typed and not sent', () => {
        assert.equal(typedIn([formWith('saved the name'), formWith('sent your reply', ['On our way'])]), 'sent your reply');
    });

    test('blank words and what the page came with are not typed', () => {
        assert.equal(typedIn([formWith('sent your reply', ['   ']), formWith('saved the name', ['Maria', 'Maria'])]), null);
    });
});

describe('admin settings', () => {
    const field = (more) => ({ tagName: 'INPUT', type: 'text', value: 'a', defaultValue: 'a', ...more });

    test('Save wakes up for a changed field, not for a hidden one or a button', () => {
        assert.equal(isEdited({ elements: [field()] }), false);
        assert.equal(isEdited({ elements: [field({ type: 'hidden', value: 'b' }), field({ tagName: 'BUTTON', value: 'b' })] }), false);
        assert.equal(isEdited({ elements: [field(), field({ value: 'b' })] }), true);
        assert.equal(isEdited({ elements: [field({ type: 'checkbox', checked: true, defaultChecked: false })] }), true);
    });

    test('the app card names the version only when there is one', () => {
        assert.equal(versionLine(' 1.0.8 '), 'For Android, version 1.0.8');
        assert.equal(versionLine('  '), 'For Android');
    });
});
