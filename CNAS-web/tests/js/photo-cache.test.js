import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { CACHE_NAME, createPhotoCache, keptUrls, MAX_HD, savedOffline, setSavedOffline } from '../../resources/js/photo-cache.js';

const BASE = 'https://cnas.test/';

// Cache Storage in memory: one cache per name, keys in the order they were first put (like Chromium's).
function fakeCaches() {
    const stores = new Map();
    const opened = [];
    const cacheFor = (name) => {
        if (!stores.has(name)) stores.set(name, new Map());
        const entries = stores.get(name);
        return {
            match: async (url) => entries.get(url)?.clone() ?? undefined,
            put: async (url, response) => {
                entries.set(url, response);
            },
            keys: async () => [...entries.keys()].map((url) => ({ url })),
            delete: async (request) => entries.delete(request.url ?? request),
        };
    };
    return {
        stores,
        opened,
        open: async (name) => {
            opened.push(name);
            return cacheFor(name);
        },
        delete: async (name) => stores.delete(name),
    };
}

// A server answering every URL with its own name as the body, and recording the requests.
function fakeServer({ status = 200 } = {}) {
    const requests = [];
    const fetcher = async (url, init) => {
        requests.push({ url, init });
        return new Response(`bytes of ${url}`, { status, headers: { 'Content-Type': 'application/octet-stream' } });
    };
    return { requests, fetcher };
}

function setup(options = {}) {
    const caches = options.caches === null ? undefined : fakeCaches();
    const server = fakeServer(options);
    const cache = createPhotoCache({ caches, fetcher: server.fetcher, storage: options.storage ?? null, base: BASE });
    return { caches, server, cache };
}

describe('the photo cache (photo-cache.js)', () => {
    test('a photo is downloaded once, then comes from this device as an image/jpeg Blob', async () => {
        const { cache, server, caches } = setup();
        const first = await cache.fetchPhoto('/panorama-data/p5.jpg');
        const again = await cache.fetchPhoto('/panorama-data/p5.jpg');
        assert.equal(server.requests.length, 1);
        assert.equal(first.type, 'image/jpeg');
        assert.equal(again.type, 'image/jpeg');
        assert.equal(await again.text(), 'bytes of /panorama-data/p5.jpg');
        assert.deepEqual([...caches.stores.get(CACHE_NAME).keys()], ['https://cnas.test/panorama-data/p5.jpg']);
    });

    test('a failed download is not kept and rejects', async () => {
        const { cache } = setup({ status: 404 });
        await assert.rejects(cache.fetchPhoto('/panorama-data/gone.jpg'), /404/);
        assert.equal(await cache.has('/panorama-data/gone.jpg'), false);
    });

    test('the abort signal goes to the download', async () => {
        const { cache, server } = setup();
        const signal = new AbortController().signal;
        await cache.fetchPhoto('/panorama-data/p5.jpg', { signal });
        assert.equal(server.requests[0].init.signal, signal);
    });

    test('without Cache Storage every photo is a plain download, and nothing breaks', async () => {
        const { cache, server } = setup({ caches: null });
        assert.equal(cache.available(), false);
        await cache.fetchPhoto('/storage/panoramas/p5-phone.jpg');
        await cache.fetchPhoto('/storage/panoramas/p5-phone.jpg');
        assert.equal(server.requests.length, 2);
        assert.equal(await cache.match('/storage/panoramas/p5-phone.jpg'), null);
        assert.equal(await cache.count(['/storage/panoramas/p5-phone.jpg']), 0);
        await assert.doesNotReject(cache.prune([]));
        await assert.doesNotReject(cache.clear());
    });

    test('a photo downloaded elsewhere (the viewer) can be kept, and counted', async () => {
        const { cache } = setup();
        await cache.store('/storage/panoramas/p6-phone.jpg', new Blob(['x'], { type: 'image/jpeg' }));
        assert.equal(await cache.has('/storage/panoramas/p6-phone.jpg'), true);
        assert.equal(await cache.count(['/storage/panoramas/p6-phone.jpg', '/storage/panoramas/p7-phone.jpg']), 1);
    });

    test(`at most ${MAX_HD} HD copies are kept, the oldest dropped first; other copies are not limited`, async () => {
        const { cache } = setup();
        for (let i = 1; i <= MAX_HD + 2; i++) await cache.fetchPhoto(`/panorama-data/p${i}-hd.jpg`);
        for (let i = 1; i <= MAX_HD + 2; i++) await cache.fetchPhoto(`/panorama-data/p${i}.jpg`);
        assert.equal(await cache.has('/panorama-data/p1-hd.jpg'), false);
        assert.equal(await cache.has('/panorama-data/p2-hd.jpg'), false);
        assert.equal(await cache.has('/panorama-data/p3-hd.jpg'), true);
        assert.equal(await cache.has(`/panorama-data/p${MAX_HD + 2}-hd.jpg`), true);
        assert.equal(await cache.count(Array.from({ length: MAX_HD + 2 }, (_, i) => `/panorama-data/p${i + 1}.jpg`)), MAX_HD + 2);
    });

    test('prune drops photos that were replaced or hidden, and keeps the rest', async () => {
        const { cache } = setup();
        await cache.fetchPhoto('/panorama-data/old.jpg');
        await cache.fetchPhoto('/panorama-data/p5.jpg');
        await cache.prune(['/panorama-data/p5.jpg', null]);
        assert.equal(await cache.has('/panorama-data/old.jpg'), false);
        assert.equal(await cache.has('/panorama-data/p5.jpg'), true);
    });

    test('clear removes every kept photo', async () => {
        const { cache } = setup();
        await cache.fetchPhoto('/panorama-data/p5.jpg');
        await cache.clear();
        assert.equal(await cache.has('/panorama-data/p5.jpg'), false);
    });

    test('two asking for the same photo at once share one download', async () => {
        const { cache, server } = setup();
        const [one, two] = await Promise.all([cache.fetchPhoto('/a.jpg'), cache.fetchPhoto('/a.jpg')]);
        assert.equal(server.requests.length, 1);
        assert.equal(await one.text(), await two.text());
        assert.equal(cache.pending('/a.jpg'), null, 'forgotten once kept');
    });

    test("a download made elsewhere (the viewer's own) is joined while it runs, and kept", async () => {
        const { cache, server } = setup();
        let finish;
        const viewerDownload = new Promise((resolve) => (finish = resolve));
        const kept = cache.track('/a.jpg', viewerDownload);
        assert.equal(cache.pending('https://cnas.test/a.jpg'), kept, 'found by absolute URL too');
        const joined = cache.fetchPhoto('/a.jpg');
        finish(new Blob(['viewer bytes'], { type: 'image/jpeg' }));
        assert.equal(await (await joined).text(), 'viewer bytes');
        assert.equal(server.requests.length, 0);
        assert.equal(await (await cache.match('/a.jpg')).text(), 'viewer bytes');
    });

    test('a joined download that fails is started again, and a failed one is forgotten', async () => {
        const { cache, server } = setup();
        const failed = cache.track('/a.jpg', Promise.reject(new Error('aborted by its owner')));
        const joined = cache.fetchPhoto('/a.jpg');
        await assert.rejects(failed);
        assert.equal(await (await joined).text(), 'bytes of /a.jpg');
        assert.equal(server.requests.length, 1);
        assert.equal(cache.pending('/a.jpg'), null);
    });

    test('asks the browser once to keep the photos under storage pressure', async () => {
        let asked = 0;
        const { cache } = setup({ storage: { persist: async () => asked++ } });
        await cache.has('/a.jpg');
        await cache.has('/b.jpg');
        assert.equal(asked, 1);
    });
});

describe('which copies can be kept, and the offline flag', () => {
    test('every node\'s first copy and its web and HD copies', () => {
        const nodes = [
            { panorama: '/p5-phone.jpg', data: { full: '/p5.jpg', hd: '/p5-hd.jpg' } },
            { panorama: '/p6.jpg' },
        ];
        assert.deepEqual(keptUrls(nodes), ['/p5-phone.jpg', '/p5.jpg', '/p5-hd.jpg', '/p6.jpg']);
    });

    test('the offline flag is remembered, and blocked storage is never an error', () => {
        const values = new Map();
        const storage = { getItem: (k) => values.get(k) ?? null, setItem: (k, v) => values.set(k, v), removeItem: (k) => values.delete(k) };
        assert.equal(savedOffline(storage), false);
        setSavedOffline(true, storage);
        assert.equal(savedOffline(storage), true);
        setSavedOffline(false, storage);
        assert.equal(savedOffline(storage), false);
        const blocked = {
            getItem: () => {
                throw new Error('blocked');
            },
            setItem: () => {
                throw new Error('blocked');
            },
        };
        assert.equal(savedOffline(blocked), false);
        assert.doesNotThrow(() => setSavedOffline(true, blocked));
    });
});
