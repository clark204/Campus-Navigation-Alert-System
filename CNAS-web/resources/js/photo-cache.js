// The 360° photos kept on this device (the browser's, or the app WebView's, Cache Storage), so a photo seen once, or
// downloaded ahead along a route (photo-prefetch.js), opens at once the next time, after a reload and after the app
// restarts too. The browser's own HTTP cache is too small for them (the app's WebView drops HD copies, 6–7 MB each).
// Photo URLs never change content: a replaced photo gets new file names, so an entry is right until its photo is gone
// (prune). Where Cache Storage is missing (plain http on a LAN address, some private modes) it is a plain download.
// No DOM here, so it can be tested in Node with a fake `caches`.
import { asJpeg, copyOf } from './photo-sharpen.js';

export const CACHE_NAME = 'cnas-photos-v1';
// HD copies are 6–7 MB: at most this many are kept (about 80 MB), the oldest dropped first. Web and phone copies are
// bounded by the number of photos.
export const MAX_HD = 12;

const isHd = (url) => copyOf(url).name === 'HD';

export function createPhotoCache({
    caches = globalThis.caches,
    fetcher = (url, init) => globalThis.fetch(url, init),
    storage = globalThis.navigator?.storage,
    base = globalThis.location?.href ?? 'http://localhost/',
} = {}) {
    let opened = null;
    // Cache Storage keys requests by absolute URL; /api/map may send root-relative ones.
    const key = (url) => new URL(url, base).href;

    const open = () => {
        if (!caches) return Promise.resolve(null);
        if (!opened) {
            opened = Promise.resolve()
                .then(() => caches.open(CACHE_NAME))
                .catch(() => null);
            // Ask the browser not to clear the photos under storage pressure (it may say no).
            Promise.resolve()
                .then(() => storage?.persist?.())
                .catch(() => {});
        }
        return opened;
    };

    const cached = async (url) => {
        const cache = await open();
        if (!cache) return null;
        try {
            return (await cache.match(key(url))) ?? null;
        } catch {
            return null;
        }
    };

    // Downloads under way, by absolute URL: someone asking for a photo that is already coming (the prefetcher and the
    // viewer, the viewer's preload and the photo being opened) joins that download instead of starting a second one.
    const inflight = new Map();
    const pending = (url) => inflight.get(key(url)) ?? null;

    const keepHdUnderCap = async (cache) => {
        const hd = (await cache.keys()).filter((request) => isHd(request.url));
        for (const request of hd.slice(0, Math.max(0, hd.length - MAX_HD))) await cache.delete(request);
    };

    const store = async (url, blob) => {
        const cache = await open();
        if (!cache) return;
        try {
            await cache.put(key(url), new Response(blob, { headers: { 'Content-Type': blob.type || 'application/octet-stream' } }));
            if (isHd(url)) await keepHdUnderCap(cache);
        } catch {
            // Storage full or blocked: the photo was still downloaded, it just isn't kept.
        }
    };

    return {
        /** The photo as an image/jpeg Blob when it is on this device, else null. */
        async match(url) {
            const response = await cached(url);
            return response ? asJpeg(await response.blob()) : null;
        },
        /** Whether the photo is on this device (without reading it). */
        has: async (url) => (await cached(url)) !== null,
        /** Keeps a photo downloaded some other way. */
        store,
        /** The download of `url` under way (a Promise of its Blob), or null. */
        pending,
        /**
         * Keeps a photo being downloaded some other way (the viewer's own download, `download` is a Promise of its
         * Blob): whoever asks for it meanwhile joins it. Resolves to the Blob once it is kept.
         */
        track(url, download) {
            const id = key(url);
            const kept = Promise.resolve(download).then(async (blob) => {
                await store(url, blob);
                return blob;
            });
            inflight.set(id, kept);
            const forget = () => {
                if (inflight.get(id) === kept) inflight.delete(id);
            };
            kept.then(forget, forget);
            return kept;
        },
        /**
         * The photo from this device, else the download already under way, else downloaded (and kept). Rejects when
         * the download fails or `signal` aborts it. A joined download that someone else aborted is started again.
         */
        async fetchPhoto(url, { signal } = {}) {
            const hit = await this.match(url);
            if (hit) return hit;
            const joined = pending(url);
            if (joined) {
                try {
                    return await joined;
                } catch (error) {
                    if (signal?.aborted) throw error;
                }
            }
            return this.track(
                url,
                fetcher(url, { signal }).then(async (response) => {
                    if (!response.ok) throw new Error(`The photo answered ${response.status}.`);
                    return asJpeg(await response.blob());
                }),
            );
        },
        /** How many of `urls` are on this device. */
        async count(urls) {
            const cache = await open();
            if (!cache) return 0;
            const kept = new Set((await cache.keys()).map((request) => request.url));
            return urls.filter((url) => kept.has(key(url))).length;
        },
        /** Drops every photo that is not one of `keepUrls` (replaced, hidden or deleted photos). */
        async prune(keepUrls) {
            const cache = await open();
            if (!cache) return;
            const keep = new Set(keepUrls.filter(Boolean).map(key));
            try {
                for (const request of await cache.keys()) if (!keep.has(request.url)) await cache.delete(request);
            } catch {
                // Nothing to tidy this time.
            }
        },
        /** Removes every kept photo. */
        async clear() {
            opened = null;
            try {
                await caches?.delete(CACHE_NAME);
            } catch {
                // Already gone.
            }
        },
        /** False where photos can't be kept (no Cache Storage). */
        available: () => Boolean(caches),
    };
}

let shared = null;
/** The page's one photo cache. */
export const sharedPhotoCache = () => (shared ??= createPhotoCache());

/** Every copy of the photos that can be kept: the viewer's first copies, and their web and HD copies. */
export const keptUrls = (nodes) => nodes.flatMap((node) => [node.panorama, node.data?.full, node.data?.hd]).filter(Boolean);

// Set by "Save street view photos for offline" (portal settings, the app's Account screen): every photo's first copy is
// kept on this device, and photos added or replaced since are topped up whenever the viewer opens.
export const OFFLINE_KEY = 'cnas:photos-offline';

const localStore = () => {
    try {
        return globalThis.localStorage ?? null;
    } catch {
        return null;
    }
};

/** Whether this device saved every photo for offline. */
export function savedOffline(storage = localStore()) {
    try {
        return storage?.getItem(OFFLINE_KEY) === '1';
    } catch {
        return false;
    }
}

export function setSavedOffline(on, storage = localStore()) {
    try {
        if (on) storage?.setItem(OFFLINE_KEY, '1');
        else storage?.removeItem(OFFLINE_KEY);
    } catch {
        // Storage blocked: nothing is topped up later.
    }
}
