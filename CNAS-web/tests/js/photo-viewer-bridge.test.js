import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { offset } from '../../resources/js/panoramas.js';
import { createPhotoViewerBridge, viewerNodes } from '../../resources/js/photo-viewer-bridge.js';

const START = [124.7482424, 8.5412066];
const at = (east) => offset(START, 90, east);

// GET /api/map's data with one straight walkway and photos along it.
function mapData(photos) {
    return {
        paths: { type: 'FeatureCollection', features: [{ type: 'Feature', properties: { id: 'p2', type: 'walkway', floor: 1 }, geometry: { type: 'LineString', coordinates: [at(-20), at(80)] } }] },
        entrances: { type: 'FeatureCollection', features: [] },
        buildings: { type: 'FeatureCollection', features: [] },
        stairs: { type: 'FeatureCollection', features: [] },
        landmarks: { buildings: {}, paths: { p2: 'the main walkway' } },
        panoramas: {
            type: 'FeatureCollection',
            features: photos.map(([id, east, name = `Photo ${id}`]) => ({
                type: 'Feature',
                properties: { id, name, floor: 1, north_offset: 0, image: `/storage/panoramas/${id}.jpg`, thumb: `/storage/panoramas/${id}-thumb.jpg`, phone: `/storage/panoramas/${id}-phone.jpg` },
                geometry: { type: 'Point', coordinates: at(east) },
            })),
        },
    };
}

const DATA = mapData([
    ['pn5', 0],
    ['pn6', 15],
    ['pn7', 30],
]);

// A fake loadViewer: records each call, and resolves (or rejects) when the test says so.
function fakeLoad({ failShow = false } = {}) {
    const calls = [];
    const shows = [];
    let refreshed = 0;
    const load = (container, options) => {
        let resolve;
        let reject;
        const promise = new Promise((res, rej) => {
            resolve = res;
            reject = rej;
        });
        calls.push({
            container,
            options,
            resolve: () =>
                resolve({
                    show: async (id, yaw) => {
                        if (failShow) throw new Error('404');
                        shows.push({ id, yaw });
                    },
                    refreshArrow: () => refreshed++,
                    destroy: () => {},
                }),
            reject: () => reject(new Error('no WebGL')),
        });
        return promise;
    };
    return { load, calls, shows, refreshed: () => refreshed };
}

// A photo cache in memory: `kept` holds what is on the device, `fetched` every download.
function memoryCache(kept = []) {
    const files = new Set(kept);
    const fetched = [];
    return {
        files,
        fetched,
        has: async (url) => files.has(url),
        fetchPhoto: async (url) => {
            fetched.push(url);
            files.add(url);
            return url;
        },
        count: async (urls) => urls.filter((url) => files.has(url)).length,
        clear: async () => files.clear(),
        available: () => true,
    };
}

function bridgeWith(fake, data = DATA, { cache = memoryCache(), slow = () => false } = {}) {
    const posted = [];
    const bridge = createPhotoViewerBridge({ container: 'box', load: fake.load, post: (message) => posted.push(message), nodes: async () => viewerNodes(data), cache, slow });
    return { bridge, posted, cache };
}

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));
// Lets the bridge get its nodes and call load; `opening` resolves once the test lets the load finish.
async function opened(fake, bridge, message) {
    const opening = bridge.receive(message);
    await settle();
    return { opening };
}

describe('the photos the viewer page shows (from /api/map, never from a message)', () => {
    test('are the phone copies, with names escaped and arrows along the walkway', () => {
        const nodes = viewerNodes(mapData([
            ['pn5', 0, '<img src=x onerror=alert(1)>'],
            ['pn6', 15],
        ]));
        assert.deepEqual(nodes.map((node) => node.id), ['pn5', 'pn6']);
        assert.equal(nodes[0].panorama, '/storage/panoramas/pn5-phone.jpg');
        assert.equal(nodes[0].name, '&lt;img src=x onerror=alert(1)&gt;');
        assert.equal(nodes[0].caption, '&lt;img src=x onerror=alert(1)&gt;');
        assert.deepEqual(nodes[0].links.map((link) => link.nodeId), ['pn6']);
        assert.match(nodes[0].links[0].data.label, /main walkway/i);
        assert.equal('markers' in nodes[0], false);
    });

    test('carry the web copy as the sharp photo swapped in after the phone copy', () => {
        const nodes = viewerNodes(mapData([['pn5', 0]]));
        assert.equal(nodes[0].data.full, '/storage/panoramas/pn5.jpg');
    });

    test('carry the HD copy too, for phones that can show it', () => {
        const data = mapData([['pn5', 0]]);
        data.panoramas.features[0].properties.hd = '/storage/panoramas/pn5-hd.jpg';
        const [node] = viewerNodes(data);
        assert.equal(node.panorama, '/storage/panoramas/pn5-phone.jpg');
        assert.deepEqual(node.data, { hd: '/storage/panoramas/pn5-hd.jpg', full: '/storage/panoramas/pn5.jpg' });
    });

    test('use the web copy when the site sends no phone copy', () => {
        const data = mapData([['pn5', 0]]);
        delete data.panoramas.features[0].properties.phone;
        const [node] = viewerNodes(data);
        assert.equal(node.panorama, '/storage/panoramas/pn5.jpg');
        assert.equal(node.data?.full, undefined);
    });
});

describe('photo viewer bridge (the page the app shows)', () => {
    test('tells the app where the photo looks, for the cone on its map', async () => {
        const fake = fakeLoad();
        const { bridge, posted } = bridgeWith(fake);
        const { opening } = await opened(fake, bridge, { type: 'open', id: 'pn6', yaw: 90 });
        fake.calls[0].resolve();
        await opening;
        fake.calls[0].options.onView({ yaw: -10.04, fov: 74.96 });
        fake.calls[0].options.onView({ yaw: 725.56, fov: 60 });
        assert.deepEqual(posted.filter((message) => message.type === 'view'), [
            { type: 'view', yaw: 350, fov: 75 },
            { type: 'view', yaw: 5.6, fov: 60 },
        ]);
    });

    test('open starts the viewer at the photo without the bottom bar, then says it is shown', async () => {
        const fake = fakeLoad();
        const { bridge, posted } = bridgeWith(fake);
        const { opening } = await opened(fake, bridge, { type: 'open', id: 'pn6', yaw: 90, arrows: { pn6: 45 } });
        assert.equal(fake.calls.length, 1);
        const { container, options } = fake.calls[0];
        assert.equal(container, 'box');
        assert.equal(options.startId, 'pn6');
        assert.equal(options.yaw, 90);
        assert.deepEqual(options.nodes.map((node) => node.id), ['pn5', 'pn6', 'pn7']);
        assert.equal(options.navbar, false);
        assert.equal(options.arrowFor('pn6'), 45);
        assert.equal(options.arrowFor('pn5'), null);
        fake.calls[0].resolve();
        await opening;
        assert.deepEqual(posted, [{ type: 'shown', id: 'pn6' }]);
    });

    test('a message cannot bring photos of its own: nodes in it are ignored', async () => {
        const fake = fakeLoad();
        const { bridge } = bridgeWith(fake);
        const evil = [{ id: 'pn5', panorama: 'https://evil.test/x.jpg', markers: [{ id: 'm', html: '<img src=x onerror=alert(1)>' }] }];
        await opened(fake, bridge, { type: 'open', id: 'pn5', yaw: 0, nodes: evil });
        assert.equal(fake.calls[0].options.nodes[0].panorama, '/storage/panoramas/pn5-phone.jpg');
        assert.equal('markers' in fake.calls[0].options.nodes[0], false);
    });

    test('unknown photo ids and bad numbers are dropped', async () => {
        const fake = fakeLoad();
        const { bridge } = bridgeWith(fake);
        await bridge.receive({ type: 'open', id: 'nope', yaw: 0 });
        await settle();
        assert.equal(fake.calls.length, 0);
        await opened(fake, bridge, { type: 'open', id: 'pn5', yaw: 'east', arrows: { pn5: 'up', pn6: 30, zz: 10 }, next: { pn5: 'zz', pn6: 'pn7' } });
        const { options } = fake.calls[0];
        assert.equal(options.yaw, 0);
        assert.equal(options.arrowFor('pn5'), null);
        assert.equal(options.arrowFor('pn6'), 30);
        assert.equal(options.arrowFor('zz'), null);
        assert.equal(options.preload({ id: 'pn5' }, { nodeId: 'zz' }), false);
        assert.equal(options.preload({ id: 'pn6' }, { nodeId: 'pn7' }), true);
    });

    test('a second open or a show while loading waits for the viewer, then moves it once', async () => {
        const fake = fakeLoad();
        const { bridge } = bridgeWith(fake);
        const { opening: first } = await opened(fake, bridge, { type: 'open', id: 'pn5', yaw: 0, arrows: {} });
        await bridge.receive({ type: 'open', id: 'pn6', yaw: 10, arrows: {} });
        await bridge.receive({ type: 'show', id: 'pn7', yaw: 20, arrows: { pn7: 180 } });
        assert.equal(fake.calls.length, 1);
        fake.calls[0].resolve();
        await first;
        await settle();
        assert.deepEqual(fake.shows, [{ id: 'pn7', yaw: 20 }]);
        assert.equal(fake.calls[0].options.arrowFor('pn7'), 180);
    });

    test('show replaces the route arrows and moves the viewer', async () => {
        const fake = fakeLoad();
        const { bridge } = bridgeWith(fake);
        const { opening } = await opened(fake, bridge, { type: 'open', id: 'pn5', yaw: 0, arrows: { pn5: 30 } });
        fake.calls[0].resolve();
        await opening;
        await bridge.receive({ type: 'show', id: 'pn6', yaw: 75, arrows: { pn6: 75 } });
        assert.deepEqual(fake.shows, [{ id: 'pn6', yaw: 75 }]);
        assert.equal(fake.calls[0].options.arrowFor('pn5'), null);
        assert.equal(fake.calls[0].options.arrowFor('pn6'), 75);
    });

    test('a new route (reroute) replaces the arrows and redraws the one on the photo in view', async () => {
        const fake = fakeLoad();
        const { bridge } = bridgeWith(fake);
        const { opening } = await opened(fake, bridge, { type: 'open', id: 'pn5', yaw: 0, arrows: { pn5: 30 }, next: { pn5: 'pn6' } });
        fake.calls[0].resolve();
        await opening;
        await bridge.receive({ type: 'route', arrows: {}, next: {} });
        const { options } = fake.calls[0];
        assert.equal(options.arrowFor('pn5'), null);
        assert.equal(options.nextFor('pn5'), null);
        assert.equal(options.preload({ id: 'pn5' }, { nodeId: 'pn6' }), true);
        assert.equal(fake.refreshed(), 1);
        assert.deepEqual(fake.shows, []);
    });

    test('a walk to another photo with an arrow is told to the app', async () => {
        const fake = fakeLoad();
        const { bridge, posted } = bridgeWith(fake);
        const { opening } = await opened(fake, bridge, { type: 'open', id: 'pn5', yaw: 0, arrows: {} });
        fake.calls[0].resolve();
        await opening;
        fake.calls[0].options.onNode('pn6');
        assert.deepEqual(posted.at(-1), { type: 'node', id: 'pn6' });
    });

    test('on a route only the next photo is preloaded and the viewer follows the route ahead; off a route every arrow is', async () => {
        const fake = fakeLoad();
        const { bridge } = bridgeWith(fake);
        const { opening } = await opened(fake, bridge, { type: 'open', id: 'pn5', yaw: 0, arrows: { pn5: 10 }, next: { pn5: 'pn6', pn6: 'pn7' } });
        const { preload, nextFor } = fake.calls[0].options;
        assert.equal(preload({ id: 'pn5' }, { nodeId: 'pn6' }), true);
        assert.equal(preload({ id: 'pn5' }, { nodeId: 'pn7' }), false);
        assert.equal(nextFor('pn5'), 'pn6');
        assert.equal(nextFor('pn6'), 'pn7');
        assert.equal(nextFor('pn7'), null);
        fake.calls[0].resolve();
        await opening;
        await bridge.receive({ type: 'show', id: 'pn5', yaw: 0, arrows: {} });
        assert.equal(preload({ id: 'pn5' }, { nodeId: 'pn6' }), true);
        assert.equal(preload({ id: 'pn5' }, { nodeId: 'pn7' }), true);
        assert.equal(nextFor('pn5'), null);
    });

    test('a viewer that fails to load says so, and the next open tries again', async () => {
        const fake = fakeLoad();
        const { bridge, posted } = bridgeWith(fake);
        const { opening } = await opened(fake, bridge, { type: 'open', id: 'pn5', yaw: 0, arrows: {} });
        fake.calls[0].reject();
        await opening;
        assert.deepEqual(posted, [{ type: 'failed' }]);
        const { opening: retry } = await opened(fake, bridge, { type: 'open', id: 'pn5', yaw: 0, arrows: {} });
        assert.equal(fake.calls.length, 2);
        fake.calls[1].resolve();
        await retry;
        assert.deepEqual(posted.at(-1), { type: 'shown', id: 'pn5' });
    });

    test('a later photo that fails to load (Next spot, an arrow) says so too', async () => {
        const fake = fakeLoad({ failShow: true });
        const { bridge, posted } = bridgeWith(fake);
        const { opening } = await opened(fake, bridge, { type: 'open', id: 'pn5', yaw: 0, arrows: {} });
        fake.calls[0].resolve();
        await opening;
        await assert.doesNotReject(bridge.receive({ type: 'show', id: 'pn6', yaw: 0, arrows: {} }));
        assert.deepEqual(posted.at(-1), { type: 'failed' });
        posted.length = 0;
        fake.calls[0].options.onError();
        assert.deepEqual(posted, [{ type: 'failed' }]);
    });

    test('photo data that fails to load says so', async () => {
        const fake = fakeLoad();
        const posted = [];
        const bridge = createPhotoViewerBridge({ container: 'box', load: fake.load, post: (m) => posted.push(m), nodes: async () => Promise.reject(new Error('offline')) });
        await bridge.receive({ type: 'open', id: 'pn5', yaw: 0 });
        assert.deepEqual(posted, [{ type: 'failed' }]);
        assert.equal(fake.calls.length, 0);
    });

    test('anything that is not a known message is ignored', async () => {
        const fake = fakeLoad();
        const { bridge, posted } = bridgeWith(fake);
        for (const message of [null, 'open', 42, {}, { type: 7 }, { type: 'zoom' }, { type: 'show', id: 'pn5', yaw: 0 }, { type: 'route', arrows: {} }]) {
            await assert.doesNotReject(bridge.receive(message));
        }
        assert.equal(fake.calls.length, 0);
        assert.deepEqual(posted, []);
    });
});

describe('the photo cache through the app page (no viewer needed)', () => {
    const phone = (id) => `/storage/panoramas/${id}-phone.jpg`;

    test('prefetch downloads the known photos it is given, as phone copies, in order', async () => {
        const fake = fakeLoad();
        const { bridge, cache } = bridgeWith(fake);
        await bridge.receive({ type: 'prefetch', ids: ['pn7', 'zz', 'pn5'] });
        await settle();
        await settle();
        assert.deepEqual(cache.fetched, [phone('pn7'), phone('pn5')]);
        assert.equal(fake.calls.length, 0);
    });

    test('prefetch downloads nothing on Data Saver or 2G', async () => {
        const { bridge, cache } = bridgeWith(fakeLoad(), DATA, { slow: () => true });
        await bridge.receive({ type: 'prefetch', ids: ['pn5', 'pn6'] });
        await settle();
        assert.deepEqual(cache.fetched, []);
    });

    test('cacheStatus says how many photos are kept', async () => {
        const { bridge, posted } = bridgeWith(fakeLoad(), DATA, { cache: memoryCache([phone('pn6')]) });
        await bridge.receive({ type: 'cacheStatus' });
        assert.deepEqual(posted.at(-1), { type: 'cache', saved: 1, total: 3, offline: false, available: true });
    });

    test('saveAll downloads the missing photos with progress, then forgetSaved removes them', async () => {
        const { bridge, posted, cache } = bridgeWith(fakeLoad(), DATA, { cache: memoryCache([phone('pn6')]) });
        await bridge.receive({ type: 'saveAll' });
        assert.deepEqual(cache.fetched, [phone('pn5'), phone('pn7')]);
        assert.deepEqual(
            posted.filter((message) => message.type === 'saving'),
            [
                { type: 'saving', done: 1, total: 3 },
                { type: 'saving', done: 2, total: 3 },
                { type: 'saving', done: 3, total: 3 },
            ],
        );
        assert.equal(posted.at(-1).saved, 3);
        await bridge.receive({ type: 'forgetSaved' });
        assert.equal(posted.at(-1).saved, 0);
        assert.equal(posted.at(-1).offline, false);
    });
});
