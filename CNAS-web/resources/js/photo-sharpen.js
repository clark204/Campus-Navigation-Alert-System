// The sharp photo after the phone copy (the app's viewer page, photo-viewer-bridge.js viewerNodes): a 2048 px phone
// copy opens fast but looks soft on a phone, where each view shows only a slice of the 360°. Once a photo is in view,
// its full web copy (`node.data.full`) is downloaded and swapped in without moving the view. Only the photo in view:
// the next spot is preloaded as a phone copy only. A failed or slow download keeps the phone copy, with no error.
// No DOM here, so it can be tested in Node (panorama-viewer.js gives it the real download and texture).

// A slow link gives up after this long; the phone copy stays.
export const FULL_TIMEOUT_MS = 30000;

/** Data saver on, or a 2G link (navigator.connection, where the browser has it): don't download the full photo. */
export function isSlowConnection(connection) {
    if (!connection) return false;
    return connection.saveData === true || connection.effectiveType === '2g' || connection.effectiveType === 'slow-2g';
}

// Wrapped: browsers throw "Illegal invocation" when setTimeout is called as a method of another object.
const BROWSER_TIMER = { set: (callback, ms) => setTimeout(callback, ms), clear: (handle) => clearTimeout(handle) };

// `download(url, signal)` resolves to the file; `toTexture(file, node)` makes the viewer's texture; `apply(texture,
// node)` swaps it in; `dispose(texture)` frees one that came too late.
export function createSharpener({ download, toTexture, apply, dispose = () => {}, slow = () => false, timeoutMs = FULL_TIMEOUT_MS, timer = BROWSER_TIMER }) {
    // The download under way: { controller, timeout }, or null.
    let current = null;

    const stop = () => {
        if (!current) return;
        timer.clear(current.timeout);
        current.controller.abort();
        current = null;
    };

    return {
        /** Resolves true when the full photo was swapped in, false when the phone copy stays. */
        async sharpen(node) {
            stop();
            const full = node?.data?.full;
            if (!full || full === node.panorama || slow()) return false;
            const controller = new AbortController();
            const mine = { controller, timeout: timer.set(() => controller.abort(), timeoutMs) };
            current = mine;
            let texture;
            try {
                texture = await toTexture(await download(full, controller.signal), node);
            } catch {
                if (current === mine) stop();
                return false;
            }
            if (current !== mine || controller.signal.aborted) {
                dispose(texture);
                return false;
            }
            timer.clear(mine.timeout);
            current = null;
            apply(texture, node);
            return true;
        },
        /** The viewer moves to another photo: stop the download. */
        cancel: stop,
    };
}
