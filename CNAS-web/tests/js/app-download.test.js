import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import {
    STORAGE_KEY,
    alertIsActive,
    finished,
    isDismissed,
    readChoice,
    shouldAutoPrompt,
    snoozed,
    writeChoice,
} from '../../resources/js/app-download-state.js';

const DAY = 24 * 60 * 60 * 1000;
const now = Date.UTC(2026, 10, 25);
const base = { ios: false, standalone: false, alertActive: false, choice: null, now };

describe('app download prompt: when it opens by itself', () => {
    test('it opens on Android and desktop browsers with nothing remembered', () => {
        assert.equal(shouldAutoPrompt(base), true);
    });

    test('never on iPhone or iPad, inside the installed web app, or during an active alert', () => {
        assert.equal(shouldAutoPrompt({ ...base, ios: true }), false);
        assert.equal(shouldAutoPrompt({ ...base, standalone: true }), false);
        assert.equal(shouldAutoPrompt({ ...base, alertActive: true }), false);
    });

    test('"Not now" hides it for 14 days, then it can open again', () => {
        const choice = snoozed(now);
        assert.equal(shouldAutoPrompt({ ...base, choice, now: now + 13 * DAY }), false);
        assert.equal(shouldAutoPrompt({ ...base, choice, now: now + 14 * DAY }), true);
    });

    test('Download and Done hide it for good', () => {
        assert.equal(isDismissed(finished(), now + 3650 * DAY), true);
    });

    test('only an active alert counts, not an all clear', () => {
        assert.equal(alertIsActive({ status: 'active' }), true);
        assert.equal(alertIsActive({ status: 'resolved' }), false);
        assert.equal(alertIsActive(null), false);
    });
});

describe('app download prompt: storage', () => {
    test('the choice is saved and read back', () => {
        const store = new Map();
        const storage = { getItem: (key) => store.get(key) ?? null, setItem: (key, value) => store.set(key, value) };
        writeChoice(storage, finished());
        assert.deepEqual(readChoice(storage), { done: true });
        assert.ok(store.has(STORAGE_KEY));
    });

    test('blocked storage or a broken value never throws', () => {
        const blocked = { getItem: () => { throw new Error('SecurityError'); }, setItem: () => { throw new Error('QuotaExceeded'); } };
        assert.equal(readChoice(blocked), null);
        assert.doesNotThrow(() => writeChoice(blocked, finished()));
        assert.equal(readChoice({ getItem: () => '{not json' }), null);
        assert.equal(readChoice(null), null);
    });
});
