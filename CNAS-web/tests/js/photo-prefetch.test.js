import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { createOfflineSaver, createPrefetcher, MAX_ROUTE_STEPS, routeAhead, routeDownloads, SHARP_AHEAD } from '../../resources/js/photo-prefetch.js';

const node = (id, { hd = true } = {}) => ({ id, panorama: `/${id}-phone.jpg`, data: { full: `/${id}.jpg`, ...(hd ? { hd: `/${id}-hd.jpg` } : {}) } });

// A photo cache whose downloads finish when the test says so (`finish(url)`), and notice being aborted.
function slowCache(kept = []) {
    const files = new Set(kept);
    const downloads = [];
    const cache = {
        has: async (url) => files.has(url),
        fetchPhoto: (url, { signal } = {}) =>
            new Promise((resolve, reject) => {
                const download = { url, aborted: false, resolve, reject };
                signal?.addEventListener('abort', () => {
                    download.aborted = true;
                    reject(new Error('aborted'));
                });
                downloads.push(download);
            }),
        count: async (urls) => urls.filter((url) => files.has(url)).length,
        clear: async () => files.clear(),
        available: () => true,
    };
    const settle = () => new Promise((resolve) => setTimeout(resolve, 0));
    const finish = async (url, { fail = false } = {}) => {
        await settle();
        const download = downloads.find((d) => d.url === url && !d.done);
        assert.ok(download, `${url} is being downloaded`);
        download.done = true;
        if (fail) download.reject(new Error('500'));
        else {
            files.add(url);
            download.resolve(url);
        }
        await settle();
    };
    return { cache, files, downloads, finish, settle };
}

describe('the way ahead on a route', () => {
    test('follows the next photo to the end of the route', () => {
        const next = { a: 'b', b: 'c', c: null };
        assert.deepEqual(routeAhead('a', (id) => next[id] ?? null), ['b', 'c']);
        assert.deepEqual(routeAhead('c', (id) => next[id] ?? null), []);
    });

    test('stops on a loop and at the step cap', () => {
        assert.deepEqual(routeAhead('a', (id) => ({ a: 'b', b: 'a' })[id]), ['b']);
        assert.equal(routeAhead('0', (id) => String(Number(id) + 1)).length, MAX_ROUTE_STEPS);
    });

    test(`the sharp copies of the next ${SHARP_AHEAD} spots first, then the first copies of the rest`, () => {
        const nodes = ['b', 'c', 'd', 'e'].map((id) => node(id));
        const byId = new Map(nodes.map((n) => [n.id, n]));
        const hd = (n) => n.data.hd;
        assert.deepEqual(routeDownloads(['b', 'c', 'd', 'e', 'zz'], byId, hd), ['/b-hd.jpg', '/c-hd.jpg', '/d-phone.jpg', '/e-phone.jpg']);
    });

    test('a spot with no sharp copy for this device gets its first copy instead', () => {
        const byId = new Map([node('b', { hd: false }), node('c')].map((n) => [n.id, n]));
        assert.deepEqual(routeDownloads(['b', 'c'], byId, (n) => n.data.hd ?? null), ['/b-phone.jpg', '/c-hd.jpg']);
        assert.deepEqual(routeDownloads(['b', 'c'], byId), ['/b-phone.jpg', '/c-phone.jpg']);
    });
});

describe('the prefetcher (one download at a time)', () => {
    test('downloads the missing photos in order, skipping kept ones', async () => {
        const { cache, downloads, finish } = slowCache(['/b.jpg']);
        const progress = [];
        const done = createPrefetcher({ cache }).run(['/a.jpg', '/b.jpg', '/c.jpg'], (n, total) => progress.push([n, total]));
        await finish('/a.jpg');
        await finish('/c.jpg');
        assert.equal(await done, true);
        assert.deepEqual(
            downloads.map((d) => d.url),
            ['/a.jpg', '/c.jpg'],
        );
        assert.deepEqual(progress, [
            [1, 3],
            [2, 3],
            [3, 3],
        ]);
    });

    test('a failed photo is skipped, not retried', async () => {
        const { cache, finish } = slowCache();
        const done = createPrefetcher({ cache }).run(['/a.jpg', '/b.jpg']);
        await finish('/a.jpg', { fail: true });
        await finish('/b.jpg');
        assert.equal(await done, true);
    });

    test('a newer list keeps the download under way when it still wants that photo (walking on)', async () => {
        const { cache, downloads, finish, settle } = slowCache();
        const prefetcher = createPrefetcher({ cache });
        const first = prefetcher.run(['/b-hd.jpg', '/c-hd.jpg', '/d.jpg']);
        await settle();
        const second = prefetcher.run(['/c-hd.jpg', '/d-hd.jpg', '/e.jpg']);
        assert.equal(await first, false);
        await settle();
        assert.equal(downloads[0].aborted, true, 'b is behind now: aborted');
        await finish('/c-hd.jpg');
        assert.equal(downloads.filter((d) => d.url === '/c-hd.jpg').length, 1, 'c is not downloaded twice');
        await finish('/d-hd.jpg');
        await finish('/e.jpg');
        assert.equal(await second, true);
    });

    test('keeps going with the download when the new list still wants it', async () => {
        const { cache, downloads, finish, settle } = slowCache();
        const prefetcher = createPrefetcher({ cache });
        prefetcher.run(['/b.jpg', '/c.jpg']);
        await settle();
        const second = prefetcher.run(['/b.jpg']);
        assert.equal(downloads[0].aborted, false);
        await finish('/b.jpg');
        assert.equal(await second, true);
        assert.deepEqual(
            downloads.map((d) => d.url),
            ['/b.jpg'],
        );
    });

    test('pause (a tap to another photo) keeps the download when it is that photo, and drops the rest', async () => {
        const { cache, downloads, finish, settle } = slowCache();
        const prefetcher = createPrefetcher({ cache });
        const done = prefetcher.run(['/b.jpg', '/c.jpg']);
        await settle();
        prefetcher.pause(['/b.jpg']);
        assert.equal(await done, false);
        assert.equal(downloads[0].aborted, false);
        await finish('/b.jpg');
        await settle();
        assert.deepEqual(
            downloads.map((d) => d.url),
            ['/b.jpg'],
            'c is not started',
        );
    });

    test('pause aborts a download the tap does not need', async () => {
        const { cache, downloads, settle } = slowCache();
        const prefetcher = createPrefetcher({ cache });
        prefetcher.run(['/b.jpg']);
        await settle();
        prefetcher.pause(['/x.jpg']);
        await settle();
        assert.equal(downloads[0].aborted, true);
    });

    test('stop aborts the download and the list', async () => {
        const { cache, downloads, settle } = slowCache();
        const prefetcher = createPrefetcher({ cache });
        const done = prefetcher.run(['/a.jpg', '/b.jpg']);
        await settle();
        prefetcher.stop();
        assert.equal(await done, false);
        await settle();
        assert.equal(downloads[0].aborted, true);
        assert.equal(downloads.length, 1);
    });
});

describe('save street view photos for offline', () => {
    const memory = () => {
        const values = new Map();
        return { getItem: (k) => values.get(k) ?? null, setItem: (k, v) => values.set(k, v), removeItem: (k) => values.delete(k) };
    };

    test('saves every photo with progress, says how many are kept, and forgets them', async () => {
        const { cache, finish } = slowCache(['/a.jpg']);
        const storage = memory();
        const saver = createOfflineSaver({ cache, storage });
        const urls = ['/a.jpg', '/b.jpg'];
        assert.deepEqual(await saver.status(urls), { saved: 1, total: 2, offline: false, available: true });
        const saving = saver.save(urls);
        await finish('/b.jpg');
        assert.equal(await saving, true);
        assert.deepEqual(await saver.status(urls), { saved: 2, total: 2, offline: true, available: true });
        await saver.forget();
        assert.deepEqual(await saver.status(urls), { saved: 0, total: 2, offline: false, available: true });
    });
});
