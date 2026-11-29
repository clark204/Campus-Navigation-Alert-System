import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import {
    canShowHd,
    createHdGuard,
    createSharpener,
    DEFAULT_FOV,
    isSlowConnection,
    minFovFor,
    sharpCopy,
    zoomLevelFor,
} from '../../resources/js/photo-sharpen.js';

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

    test('downloads the copy picked for this device and says which one it swapped in', async () => {
        const hdNode = { ...NODE, data: { full: '/pn5.jpg', hd: '/pn5-hd.jpg' } };
        const { sharpener, calls, applied } = setup({
            pick: (node) => sharpCopy(node, true),
            apply: (texture, node, url) => applied.push(url),
        });
        const done = sharpener.sharpen(hdNode);
        assert.equal(calls[0].url, '/pn5-hd.jpg');
        calls[0].resolve('hd-blob');
        assert.equal(await done, true);
        assert.deepEqual(applied, ['/pn5-hd.jpg']);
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

describe('the sharpest copy a device gets', () => {
    const NODE_HD = { id: 'pn5', panorama: '/pn5-phone.jpg', data: { full: '/pn5.jpg', hd: '/pn5-hd.jpg' } };

    test('HD where the GPU takes 8192 px textures, the web copy where it does not', () => {
        assert.equal(sharpCopy(NODE_HD, canShowHd({ maxTexture: 16384 })), '/pn5-hd.jpg');
        assert.equal(sharpCopy(NODE_HD, canShowHd({ maxTexture: 8192 })), '/pn5-hd.jpg');
        assert.equal(sharpCopy(NODE_HD, canShowHd({ maxTexture: 4096 })), '/pn5.jpg');
    });

    test('phones short of memory or on 3G keep the web copy; unknown memory is allowed', () => {
        assert.equal(canShowHd({ maxTexture: 8192, deviceMemory: 2 }), false);
        assert.equal(canShowHd({ maxTexture: 8192, deviceMemory: 4 }), true);
        assert.equal(canShowHd({ maxTexture: 8192, deviceMemory: undefined }), true);
        assert.equal(canShowHd({ maxTexture: 8192, connection: { effectiveType: '3g' } }), false);
        assert.equal(canShowHd({ maxTexture: 8192, connection: { effectiveType: '4g' } }), true);
    });

    test('a photo without an HD copy gets its web copy (the app) or nothing (the website)', () => {
        assert.equal(sharpCopy({ data: { full: '/pn5.jpg' } }, true), '/pn5.jpg');
        assert.equal(sharpCopy({ panorama: '/pn5.jpg' }, true), null);
        assert.equal(sharpCopy({ data: { hd: '/pn5-hd.jpg' } }, false), null);
    });
});

describe('the HD crash guard', () => {
    const memoryStorage = (initial = {}) => {
        const values = new Map(Object.entries(initial));
        return { getItem: (key) => values.get(key) ?? null, setItem: (key, value) => values.set(key, value), values };
    };

    test('a page that died while showing an HD photo keeps the web copy from then on', () => {
        const storage = memoryStorage();
        const first = createHdGuard(storage);
        first.trying();
        // The page dies here (out of GPU memory); the next page load notices.
        const next = createHdGuard(storage);
        assert.equal(next.allowed(), false);
        assert.equal(canShowHd({ maxTexture: 8192, guard: next }), false);
    });

    test('an HD photo that was drawn keeps HD allowed', () => {
        const storage = memoryStorage();
        const guard = createHdGuard(storage);
        guard.trying();
        guard.done();
        assert.equal(createHdGuard(storage).allowed(), true);
    });

    test('blocked storage leaves HD allowed', () => {
        const blocked = {
            getItem: () => {
                throw new Error('blocked');
            },
            setItem: () => {
                throw new Error('blocked');
            },
        };
        const guard = createHdGuard(blocked);
        guard.trying();
        assert.equal(guard.allowed(), true);
        assert.equal(createHdGuard(null).allowed(), true);
    });
});

describe('how far zooming goes', () => {
    test('a sharper photo can be zoomed further', () => {
        const phone = { viewHeight: 503, pixelRatio: 2.625 };
        const fromPhoneCopy = minFovFor({ textureWidth: 2048, ...phone });
        const fromWebCopy = minFovFor({ textureWidth: 4096, ...phone });
        const fromHd = minFovFor({ textureWidth: 8192, ...phone });
        assert.ok(fromPhoneCopy > fromWebCopy && fromWebCopy > fromHd, `${fromPhoneCopy} > ${fromWebCopy} > ${fromHd}`);
        // 4096 px on a 503 px tall view at 2× : one photo pixel may cover 2.5 screen pixels at most.
        assert.equal(fromWebCopy, Math.round((503 * 2 * 360) / (4096 * 2.5)));
    });

    test('never narrower than 20° nor than the default view', () => {
        assert.equal(minFovFor({ textureWidth: 8192, viewHeight: 300, pixelRatio: 1 }), 20);
        assert.equal(minFovFor({ textureWidth: 2048, viewHeight: 2000, pixelRatio: 3 }), DEFAULT_FOV);
        assert.equal(minFovFor({ textureWidth: 0, viewHeight: 500 }), 30);
    });

    test('the zoom level that opens the photo at the default view', () => {
        assert.equal(Math.round(zoomLevelFor(DEFAULT_FOV, 30, 90)), 33);
        assert.equal(zoomLevelFor(90, 30, 90), 0);
        assert.equal(zoomLevelFor(30, 30, 90), 100);
    });
});
