import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { createSharpener, isSlowConnection } from '../../resources/js/photo-sharpen.js';

const NODE = { id: 'pn5', panorama: '/storage/panoramas/pn5-phone.jpg', data: { full: '/storage/panoramas/pn5.jpg' } };

// A download that finishes when the test says so, and notices being aborted.
function deferredDownload() {
    const calls = [];
    const download = (url, signal) =>
        new Promise((resolve, reject) => {
            const call = { url, signal, resolve, reject, aborted: false };
            signal.addEventListener('abort', () => {
                call.aborted = true;
                reject(new Error('aborted'));
            });
            calls.push(call);
        });
    return { calls, download };
}

// A timer the test fires by hand.
function manualTimer() {
    const timers = [];
    return {
        timers,
        timer: {
            set: (callback, ms) => timers.push({ callback, ms, cleared: false }) - 1,
            clear: (index) => {
                if (timers[index]) timers[index].cleared = true;
            },
        },
        fire: () => timers.filter((t) => !t.cleared).forEach((t) => t.callback()),
    };
}

function setup(options = {}) {
    const { calls, download } = deferredDownload();
    const clock = manualTimer();
    const applied = [];
    const disposed = [];
    const sharpener = createSharpener({
        download,
        toTexture: async (blob, node) => ({ blob, node: node.id }),
        apply: (texture, node) => applied.push({ texture, node: node.id }),
        dispose: (texture) => disposed.push(texture),
        timer: clock.timer,
        ...options,
    });
    return { sharpener, calls, clock, applied, disposed };
}

describe('the sharp photo after the phone copy', () => {
    test('downloads the full photo of the photo in view and swaps it in', async () => {
        const { sharpener, calls, applied } = setup();
        const done = sharpener.sharpen(NODE);
        assert.equal(calls.length, 1);
        assert.equal(calls[0].url, '/storage/panoramas/pn5.jpg');
        calls[0].resolve('full-blob');
        assert.equal(await done, true);
        assert.deepEqual(applied, [{ texture: { blob: 'full-blob', node: 'pn5' }, node: 'pn5' }]);
    });

    test('does nothing for a photo that has no separate full copy', async () => {
        const { sharpener, calls, applied } = setup();
        assert.equal(await sharpener.sharpen({ id: 'pn1', panorama: '/a.jpg' }), false);
        assert.equal(await sharpener.sharpen({ id: 'pn1', panorama: '/a.jpg', data: { full: '/a.jpg' } }), false);
        assert.equal(calls.length, 0);
        assert.equal(applied.length, 0);
    });

    test('keeps the phone copy, without an error, when the full photo fails', async () => {
        const { sharpener, calls, applied } = setup();
        const done = sharpener.sharpen(NODE);
        calls[0].reject(new Error('404'));
        assert.equal(await done, false);
        assert.equal(applied.length, 0);
    });

    test('keeps the phone copy when the texture cannot be made', async () => {
        const { sharpener, calls, applied } = setup({ toTexture: async () => Promise.reject(new Error('decode')) });
        const done = sharpener.sharpen(NODE);
        calls[0].resolve('bad-blob');
        assert.equal(await done, false);
        assert.equal(applied.length, 0);
    });

    test('gives up on a slow download and keeps the phone copy', async () => {
        const { sharpener, calls, clock, applied } = setup({ timeoutMs: 25000 });
        const done = sharpener.sharpen(NODE);
        assert.equal(clock.timers[0].ms, 25000);
        clock.fire();
        assert.equal(await done, false);
        assert.equal(calls[0].aborted, true);
        assert.equal(applied.length, 0);
    });

    test('does not download at all on a slow or data-saving connection', async () => {
        const { sharpener, calls } = setup({ slow: () => true });
        assert.equal(await sharpener.sharpen(NODE), false);
        assert.equal(calls.length, 0);
    });

    test('stops when the viewer moves to another photo before it arrives', async () => {
        const { sharpener, calls, applied } = setup();
        const done = sharpener.sharpen(NODE);
        sharpener.cancel();
        assert.equal(await done, false);
        assert.equal(calls[0].aborted, true);
        assert.equal(applied.length, 0);
    });

    test('throws away a texture that finishes after the viewer moved on', async () => {
        let finishTexture;
        const { sharpener, calls, applied, disposed } = setup({
            toTexture: (blob) =>
                new Promise((resolve) => {
                    finishTexture = () => resolve({ blob });
                }),
        });
        const done = sharpener.sharpen(NODE);
        calls[0].resolve('full-blob');
        await new Promise((resolve) => setImmediate(resolve));
        sharpener.cancel();
        finishTexture();
        assert.equal(await done, false);
        assert.equal(applied.length, 0);
        assert.deepEqual(disposed, [{ blob: 'full-blob' }]);
    });

    test('a new photo replaces the one still downloading', async () => {
        const { sharpener, calls, applied } = setup();
        const first = sharpener.sharpen(NODE);
        const second = sharpener.sharpen({ id: 'pn6', panorama: '/pn6-phone.jpg', data: { full: '/pn6.jpg' } });
        assert.equal(calls[0].aborted, true);
        calls[1].resolve('pn6-blob');
        assert.equal(await first, false);
        assert.equal(await second, true);
        assert.deepEqual(applied.map((a) => a.node), ['pn6']);
    });
});

describe('a slow connection', () => {
    test('is data saver or 2G', () => {
        assert.equal(isSlowConnection({ saveData: true, effectiveType: '4g' }), true);
        assert.equal(isSlowConnection({ effectiveType: '2g' }), true);
        assert.equal(isSlowConnection({ effectiveType: 'slow-2g' }), true);
        assert.equal(isSlowConnection({ effectiveType: '3g' }), false);
        assert.equal(isSlowConnection({ effectiveType: '4g' }), false);
        assert.equal(isSlowConnection(undefined), false);
    });
});
