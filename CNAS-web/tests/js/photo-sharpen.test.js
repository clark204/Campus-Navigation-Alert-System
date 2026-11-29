import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import {
    asJpeg,
    copyOf,
    createHdGuard,
    debugBadgeText,
    debugCopyUrl,
    hdDecision,
    isPhone,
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
        assert.equal(sharpCopy(NODE_HD, hdDecision({ maxTexture: 16384 }).hd), '/pn5-hd.jpg');
        assert.equal(sharpCopy(NODE_HD, hdDecision({ maxTexture: 8192, phone: true }).hd), '/pn5-hd.jpg');
        const small = hdDecision({ maxTexture: 4096 });
        assert.equal(sharpCopy(NODE_HD, small.hd), '/pn5.jpg');
        assert.equal(small.reason, 'GPU max texture 4096 is under 8192');
    });

    test('desktops always get HD: a crash memory or a slow-looking link (privacy browsers fake them) never blocks it', () => {
        const crashed = { allowed: () => false };
        assert.deepEqual(hdDecision({ maxTexture: 16384, phone: false, slow: true, guard: crashed }), { hd: true, reason: 'desktop: HD always' });
    });

    test('phones get HD unless on Data Saver or 2G, or after an HD crash', () => {
        assert.equal(hdDecision({ maxTexture: 8192, phone: true }).hd, true);
        assert.deepEqual(hdDecision({ maxTexture: 8192, phone: true, slow: true }), { hd: false, reason: 'phone on Data Saver or 2G' });
        assert.equal(hdDecision({ maxTexture: 8192, phone: true, guard: { allowed: () => false } }).hd, false);
        assert.equal(hdDecision({ maxTexture: 8192, phone: true, guard: { allowed: () => true } }).hd, true);
    });

    test('phones and desktops are told apart by the browser, else the user agent', () => {
        assert.equal(isPhone({ userAgentData: { mobile: false }, userAgent: 'Mozilla/5.0 (Linux; Android 14) Mobile' }), false);
        assert.equal(isPhone({ userAgentData: { mobile: true } }), true);
        assert.equal(isPhone({ userAgent: 'Mozilla/5.0 (Linux; Android 14; SM-A155F) AppleWebKit/537.36 Chrome/131 Mobile Safari/537.36' }), true);
        assert.equal(isPhone({ userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)' }), true);
        assert.equal(isPhone({ userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/131 Safari/537.36' }), false);
        assert.equal(isPhone({}), false);
    });

    test('the debug badge names the copy by its file, not by its size, and shows the real texture size', () => {
        assert.deepEqual(copyOf('/storage/panoramas/pn1-8l6zwgoe-hd.jpg'), { name: 'HD', width: 8192 });
        assert.deepEqual(copyOf('/storage/panoramas/pn1-8l6zwgoe-phone.jpg?v=2'), { name: 'phone', width: 2048 });
        assert.deepEqual(copyOf('/storage/panoramas/pn1-8l6zwgoe.jpg'), { name: 'web', width: 4096 });
        assert.equal(
            debugBadgeText({ url: '/storage/panoramas/pn1-a-hd.jpg', width: 8192, height: 4096, maxTexture: 16384, decision: { hd: true, reason: 'desktop: HD always' }, status: 'swapped in' }),
            'On screen: HD copy pn1-a-hd.jpg, texture 8192×4096\nGPU max texture: 16384\nHD: yes, desktop: HD always\nswapped in',
        );
        assert.match(debugBadgeText({}), /On screen: loading/);
    });

    test('the debug badge flags a copy that arrived smaller than its file (a resizing CDN)', () => {
        const text = debugBadgeText({ url: '/storage/panoramas/pn1-a-hd.jpg', width: 1600, height: 800, maxTexture: 16384 });
        assert.match(text, /HD copy pn1-a-hd\.jpg, texture 1600×800/);
        assert.match(text, /SMALLER than the 8192 file/);
        assert.doesNotMatch(debugBadgeText({ url: '/p-phone.jpg', width: 2048, height: 1024 }), /SMALLER/);
    });

    test('plain bytes from /panorama-data become a JPEG image again; an image stays as it is', async () => {
        const plain = new Blob([new Uint8Array([0xff, 0xd8, 0xff])], { type: 'application/octet-stream' });
        const jpeg = asJpeg(plain);
        assert.equal(jpeg.type, 'image/jpeg');
        assert.deepEqual([...new Uint8Array(await jpeg.arrayBuffer())], [0xff, 0xd8, 0xff]);
        const image = new Blob([], { type: 'image/jpeg' });
        assert.equal(asJpeg(image), image);
        assert.equal(asJpeg(new Blob([1])).type, 'image/jpeg');
    });

    test('?debug=1&copy= picks one copy to show on its own', () => {
        const web = { panorama: '/pn1.jpg', data: { hd: '/pn1-hd.jpg' } };
        assert.equal(debugCopyUrl('?debug=1&copy=hd', web), '/pn1-hd.jpg');
        assert.equal(debugCopyUrl('?debug=1&copy=web', web), '/pn1.jpg');
        assert.equal(debugCopyUrl('?debug=1&copy=web', NODE), '/storage/panoramas/pn5.jpg');
        assert.equal(debugCopyUrl('?debug=1&copy=hd', NODE), null);
        assert.equal(debugCopyUrl('?copy=hd', web), null);
        assert.equal(debugCopyUrl('?debug=1', web), null);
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
        assert.equal(hdDecision({ maxTexture: 8192, phone: true, guard: next }).hd, false);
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
        assert.equal(Math.round(zoomLevelFor(DEFAULT_FOV, 30, 90)), 17);
        assert.equal(DEFAULT_FOV, 80);
        assert.equal(zoomLevelFor(90, 30, 90), 0);
        assert.equal(zoomLevelFor(30, 30, 90), 100);
    });
});
