// Live updates: the poll helper (resources/js/live-poll.js) and the row and toast rules (resources/js/live-page.js).
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import { MAX_RETRY_MS, nextDelay, outcomeOf, POLL_HEADER, POLL_MS, startLivePoll } from '../../resources/js/live-poll.js';
import { isTypingField, newKeysOf, toastTitle, toastTitles } from '../../resources/js/live-page.js';

// A page whose visibility the test sets, with a visibilitychange it can fire.
function fakeDoc(state = 'visible') {
    const listeners = new Set();
    return {
        visibilityState: state,
        addEventListener: (type, listener) => listeners.add(listener),
        removeEventListener: (type, listener) => listeners.delete(listener),
        show(next) {
            this.visibilityState = next;
            listeners.forEach((listener) => listener());
        },
    };
}

// Timers the test runs by hand: `pending` is the one waiting (the poller only ever keeps one).
function fakeTimers() {
    const timers = { pending: null, delays: [] };
    timers.set = (fn, delay) => {
        timers.pending = fn;
        timers.delays.push(delay);
        return fn;
    };
    timers.clear = (id) => {
        if (id && timers.pending === id) timers.pending = null;
    };
    return timers;
}

const response = (status, extra = {}) => ({ status, ok: status >= 200 && status < 300, type: 'basic', redirected: false, text: async () => '', ...extra });

function setup({ answers = [], state = 'visible', onChange = async () => 'v2' } = {}) {
    const doc = fakeDoc(state);
    const timers = fakeTimers();
    const requests = [];
    const queue = [...answers];
    const fetchImpl = (url, options) => {
        requests.push({ url, options });
        const next = queue.shift() ?? response(304);
        return next instanceof Error ? Promise.reject(next) : Promise.resolve(next);
    };
    const stops = [];
    const poller = startLivePoll({ url: () => '/admin/concerns', version: 'v1', onChange, onStop: (reason) => stops.push(reason), fetchImpl, doc, setTimer: timers.set, clearTimer: timers.clear });
    return { doc, timers, requests, poller, stops };
}

describe('live poll: timing', () => {
    test('waits 15 s, then 30 s, then 60 s after failures in a row, and 15 s again once one works', () => {
        assert.equal(nextDelay(0), POLL_MS);
        assert.equal(nextDelay(1), 30_000);
        assert.equal(nextDelay(2), MAX_RETRY_MS);
        assert.equal(nextDelay(9), MAX_RETRY_MS);
    });

    test('backs off after errors and goes back to 15 s after a success', async () => {
        const { timers, poller } = setup({ answers: [new Error('offline'), response(500), response(429), response(304)] });
        for (let i = 0; i < 4; i++) await poller.poll();
        // The first delay is the start; then one per poll.
        assert.deepEqual(timers.delays, [POLL_MS, POLL_MS, 30_000, 60_000, POLL_MS]);
    });

    test('sends the version it has and marks the request as a poll', async () => {
        const { requests, poller } = setup({ answers: [response(200), response(304)] });
        await poller.poll();
        await poller.poll();
        assert.equal(requests[0].options.headers['If-None-Match'], '"v1"');
        assert.equal(requests[0].options.headers[POLL_HEADER], '1');
        assert.equal(requests[0].options.redirect, 'manual');
        // onChange returned v2: the next poll asks with it.
        assert.equal(requests[1].options.headers['If-None-Match'], '"v2"');
    });

    test('keeps the old version when the page could not use the answer yet (someone was typing)', async () => {
        const { requests, poller } = setup({ answers: [response(200), response(304)], onChange: async () => null });
        await poller.poll();
        await poller.poll();
        assert.equal(requests[1].options.headers['If-None-Match'], '"v1"');
    });
});

describe('live poll: visibility and overlap', () => {
    test('does nothing while the tab is hidden and asks at once when it comes back', async () => {
        const { doc, timers, requests, poller } = setup({ state: 'hidden' });
        await poller.poll();
        assert.equal(requests.length, 0);

        doc.show('visible');
        await new Promise((resolve) => setImmediate(resolve));
        assert.equal(requests.length, 1);
        assert.ok(timers.pending, 'the next poll is planned');
    });

    test('hiding the tab cancels the planned poll', () => {
        const { doc, timers } = setup();
        assert.ok(timers.pending);
        doc.show('hidden');
        assert.equal(timers.pending, null);
    });

    test('never sends two requests at once', async () => {
        let release;
        const slow = new Promise((resolve) => (release = resolve));
        const doc = fakeDoc();
        const timers = fakeTimers();
        let calls = 0;
        const poller = startLivePoll({
            url: () => '/x', version: 'v1', onChange: async () => 'v2', doc, setTimer: timers.set, clearTimer: timers.clear,
            fetchImpl: () => {
                calls++;
                return slow;
            },
        });
        const first = poller.poll();
        await poller.poll();
        doc.show('visible');
        assert.equal(calls, 1);
        release(response(304));
        await first;
    });
});

describe('live poll: signing out', () => {
    for (const [name, answer] of [
        ['a redirect to sign in', response(0, { type: 'opaqueredirect', ok: false })],
        ['401', response(401)],
        ['419 (session expired)', response(419)],
    ]) {
        test(`stops for good after ${name}`, async () => {
            const { timers, stops, poller, requests } = setup({ answers: [answer] });
            await poller.poll();
            assert.deepEqual(stops, ['signed-out']);
            assert.equal(timers.pending, null);
            await poller.poll();
            assert.equal(requests.length, 1);
        });
    }

    test('sorts answers', () => {
        assert.equal(outcomeOf(response(304)), 'unchanged');
        assert.equal(outcomeOf(response(200)), 'changed');
        assert.equal(outcomeOf(response(503)), 'failed');
        assert.equal(outcomeOf(response(429)), 'failed');
        assert.equal(outcomeOf(response(200, { redirected: true })), 'signed-out');
    });
});

describe('live page: new rows and toasts', () => {
    test('a row is new when it was not there and, for ids, is newer than every row before', () => {
        assert.deepEqual(newKeysOf(['5', '4'], ['7', '6', '5', '4']), ['7', '6']);
        // Moved onto this page (paging, a reopened concern): not new.
        assert.deepEqual(newKeysOf(['9', '8'], ['9', '8', '3']), []);
        assert.deepEqual(newKeysOf([], ['2', '1']), ['2', '1']);
        // Notification ids are not numbers: any new one counts.
        assert.deepEqual(newKeysOf(['b7c2'], ['f1a9', 'b7c2']), ['f1a9']);
    });

    test('says how many, in the right number', () => {
        assert.equal(toastTitle('new concern|new concerns', 1), '1 new concern');
        assert.equal(toastTitle('new reply|new replies', 3), '3 new replies');
    });

    test("the bell's toast only when nothing else said it", () => {
        assert.deepEqual(toastTitles({ 'bell-panel': ['new notification|new notifications', 1], 'concern-list': ['new concern|new concerns', 1] }), ['1 new concern']);
        assert.deepEqual(toastTitles({ 'bell-panel': ['new notification|new notifications', 2] }), ['2 new notifications']);
        assert.deepEqual(toastTitles({}), []);
    });

    test('waits while someone types, not while they tick a box', () => {
        assert.equal(isTypingField({ tagName: 'TEXTAREA' }), true);
        assert.equal(isTypingField({ tagName: 'INPUT', type: 'search' }), true);
        assert.equal(isTypingField({ tagName: 'SELECT' }), true);
        assert.equal(isTypingField({ tagName: 'INPUT', type: 'checkbox' }), false);
        assert.equal(isTypingField({ tagName: 'BUTTON' }), false);
        assert.equal(isTypingField(null), false);
    });
});
