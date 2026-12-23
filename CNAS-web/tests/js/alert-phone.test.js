import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fillPhone } from '../../resources/js/alert-wording.js';

const part = (dataset = {}) => ({ dataset, textContent: 'Whole campus', hidden: false, toggleAttribute(name, on) { this[name] = on; } });

function phone() {
    const icons = ['fire', 'flood'].map((typeIcon) => part({ typeIcon }));
    const words = Object.fromEntries(['kind', 'title', 'what_to_do', 'location'].map((name) => [name, [part(), part()]]));
    return {
        icons,
        words,
        ...part(),
        querySelectorAll: (selector) => selector === '[data-type-icon]' ? icons : words[selector.match(/data-preview="(\w+)"/)[1]],
    };
}

test('puts an alert on every screen of the phone', () => {
    const shown = phone();
    fillPhone(shown, { severity: 'warning', type: 'flood', typeLabel: 'Flood', title: 'Flooding on campus', whatToDo: 'Go to an upper floor.' });

    assert.equal(shown.dataset.severity, 'warning');
    assert.equal(shown['data-drill'], false);
    assert.deepEqual(shown.icons.map((icon) => icon.hidden), [true, false]);
    assert.deepEqual(shown.words.kind.map((word) => word.textContent), ['WARNING · FLOOD', 'WARNING · FLOOD']);
    assert.equal(shown.words.title[1].textContent, 'Flooding on campus');
    assert.equal(shown.words.what_to_do[0].textContent, 'Go to an upper floor.');
    // No location given: it stays.
    assert.equal(shown.words.location[0].textContent, 'Whole campus');
});
