// Downloads 360° photos before they are needed, into the device's photo cache (photo-cache.js), one at a time so the
// photo in view always gets the connection first:
// - along a route: the sharp copies of the next SHARP_AHEAD spots, then the first (fast) copies of the rest of the
//   route, moving on as the person walks;
// - "Save street view photos for offline": every photo's first copy, with progress.
// Anything already kept is skipped. No DOM here, so it can be tested in Node.
import { savedOffline, setSavedOffline } from './photo-cache.js';

export const SHARP_AHEAD = 2;
// A route is never this long; the cap only guards against a broken `next` chain.
export const MAX_ROUTE_STEPS = 200;

/** The photo ids after `currentId` on the route, in order, following `nextFor(id)` (null at the end). */
export function routeAhead(currentId, nextFor, max = MAX_ROUTE_STEPS) {
    const ids = [];
    const seen = new Set([currentId]);
    let id = currentId;
    while (ids.length < max) {
        id = nextFor(id);
        if (!id || seen.has(id)) break;
        seen.add(id);
        ids.push(id);
    }
    return ids;
}

/**
 * What to download ahead on a route, in route order: the sharp copy (`sharpFor(node)`, null for none) of the next
 * SHARP_AHEAD photos, the first copies of the others. A photo whose sharp copy comes first needs no first copy:
 * the viewer opens it from the sharp one.
 */
export function routeDownloads(ids, byId, sharpFor = () => null) {
    const urls = ids
        .map((id) => byId.get(id))
        .filter(Boolean)
        .map((node, index) => (index < SHARP_AHEAD ? sharpFor(node) : null) ?? node.panorama);
    return [...new Set(urls.filter(Boolean))];
}

// `cache` is photo-cache.js's. run(urls, onProgress) downloads the missing ones in order, one at a time, and resolves
// true once it got through the list (a failed photo is skipped) or false when a newer run() or stop() replaced it.
// A newer run() keeps the download under way when its list still wants that photo (someone walking on along a route
// must not restart the next spot's download at every step); otherwise it is aborted. onProgress(done, total) counts
// kept and skipped photos alike.
export function createPrefetcher({ cache }) {
    // The list being worked through: { urls (still to do), done, total, onProgress, resolve }, or null.
    let job = null;
    // The download under way: { url, controller }, or null.
    let active = null;
    let working = false;

    const fetchOne = async (url) => {
        if (await cache.has(url)) return;
        const controller = new AbortController();
        active = { url, controller };
        try {
            await cache.fetchPhoto(url, { signal: controller.signal });
        } finally {
            active = null;
        }
    };

    const work = async () => {
        if (working) return;
        working = true;
        while (job) {
            const current = job;
            if (!current.urls.length) {
                job = null;
                current.resolve(true);
                break;
            }
            const url = current.urls.shift();
            try {
                await fetchOne(url);
            } catch {
                // Failed or aborted: on to the next one.
            }
            if (job === current) {
                current.done += 1;
                current.onProgress(current.done, current.total);
            }
        }
        working = false;
    };

    const replace = (keep = []) => {
        job?.resolve(false);
        job = null;
        if (active && !keep.includes(active.url)) active.controller.abort();
    };

    return {
        run(urls, onProgress = () => {}) {
            replace(urls);
            if (!urls.length) return Promise.resolve(true);
            return new Promise((resolve) => {
                job = { urls: [...urls], done: 0, total: urls.length, onProgress, resolve };
                work();
            });
        },
        stop: () => replace(),
        /** Stops the list (someone tapped to another photo), but keeps the download under way if it is one of `keep`. */
        pause: (keep = []) => replace(keep),
    };
}

/**
 * "Save street view photos for offline": every photo's first copy (`urls`) kept on this device, with progress, and the
 * flag that tops up photos added later (photo-cache.js savedOffline). Used by the portal settings card and, through
 * the app's photo page, the app's Account screen.
 */
export function createOfflineSaver({ cache, prefetcher = createPrefetcher({ cache }), storage = undefined }) {
    return {
        /** { saved, total, offline, available }: how many of `urls` are kept, whether this device saved them all. */
        async status(urls) {
            return { saved: await cache.count(urls), total: urls.length, offline: savedOffline(storage), available: cache.available() };
        },
        /** Downloads the missing ones; resolves true when done, false when stopped. */
        save(urls, onProgress = () => {}) {
            setSavedOffline(true, storage);
            return prefetcher.run(urls, onProgress);
        },
        /** Removes every kept photo, and stops topping up. */
        async forget() {
            prefetcher.stop();
            setSavedOffline(false, storage);
            await cache.clear();
        },
    };
}
