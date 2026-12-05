// The sharp photo after the first one. A photo opens from a copy that downloads fast (the app: the 2048 px phone copy;
// the website: the 4096 web copy), which looks soft, as each view shows only a slice of the 360°. Once a photo is in
// view, the sharpest copy the device can show is downloaded and swapped in without moving the view: the 8192 HD copy
// (`node.data.hd`, when the original was that big) where the GPU takes 8192 px textures and the phone has the memory,
// else the 4096 web copy (`node.data.full`, the app only). A photo whose sharp copy is already kept on the device
// (photo-cache.js; on a route the next spots' sharp copies are downloaded ahead, photo-prefetch.js) opens from it
// with no swap. A failed or slow download keeps the first copy, with no error.
// No DOM here, so it can be tested in Node (panorama-viewer.js gives it the real download and texture).

// A slow link gives up after this long; the phone copy stays.
export const FULL_TIMEOUT_MS = 30000;

export const HD_WIDTH = 8192;

/**
 * A phone or tablet (the app's WebView is one): the browser's own answer (navigator.userAgentData.mobile) where it
 * gives one, else the user agent. Desktop and laptop browsers are never phones, touch screen or not.
 */
export function isPhone({ userAgentData, userAgent = '' } = {}) {
    if (typeof userAgentData?.mobile === 'boolean') return userAgentData.mobile;
    return /Android|iPhone|iPad|iPod|Mobile/i.test(userAgent);
}

/**
 * Whether this device gets the HD copy, and why (shown by the ?debug=1 badge).
 * - Every device: only when the GPU takes 8192 px textures; a smaller limit would make the viewer shrink it again.
 * - Desktop and laptop: always. Memory and connection are not looked at: privacy browsers (Brave) hide or fake them.
 * - Phone: not on Data Saver or 2G (`slow`), and not after an HD photo crashed the page here before (createHdGuard).
 *   A missing memory or connection value is unknown, not weak, so it never blocks HD.
 */
export function hdDecision({ maxTexture = 0, phone = false, slow = false, guard = null } = {}) {
    if (maxTexture < HD_WIDTH) return { hd: false, reason: `GPU max texture ${maxTexture || 'unknown'} is under ${HD_WIDTH}` };
    if (!phone) return { hd: true, reason: 'desktop: HD always' };
    if (slow) return { hd: false, reason: 'phone on Data Saver or 2G' };
    if (guard && !guard.allowed()) return { hd: false, reason: 'an HD photo crashed this page before on this phone' };
    return { hd: true, reason: 'phone: GPU allows HD' };
}

// Each copy's file name ends the same way (PanoramaImages): '-hd.jpg', '-phone.jpg', or the bare web copy.
const COPIES = [
    { suffix: '-hd.jpg', name: 'HD', width: HD_WIDTH },
    { suffix: '-phone.jpg', name: 'phone', width: 2048 },
];
const WEB_COPY = { name: 'web', width: 4096 };

/** Which copy a photo URL is, from its file name: { name: 'HD' | 'phone' | 'web', width: the file's width }. */
export function copyOf(url = '') {
    const path = String(url).split(/[?#]/)[0];
    const copy = COPIES.find((candidate) => path.endsWith(candidate.suffix));
    return copy ? { name: copy.name, width: copy.width } : WEB_COPY;
}

/**
 * ?debug=1&copy=hd or &copy=web: the URL of that one copy of `node`, shown on its own with no swap (to compare the
 * copies cleanly), or null for the normal progressive load. The web copy is `data.full` in the app (whose first copy
 * is the phone one), else the node's own panorama.
 */
export function debugCopyUrl(search, node) {
    const params = new URLSearchParams(search ?? '');
    if (!params.has('debug')) return null;
    const copy = params.get('copy');
    if (copy === 'hd') return node?.data?.hd ?? null;
    if (copy === 'web') return node?.data?.full ?? node?.panorama ?? null;
    return null;
}

/** The ?debug=1 badge: the file on screen and the texture's real size, the GPU limit, the HD decision and what the swap did. */
export function debugBadgeText({ url = '', width = 0, height = 0, maxTexture = 0, decision = null, status = '' }) {
    const copy = copyOf(url);
    const file = url ? String(url).split('/').pop() : '';
    // The texture narrower than the file: something between the server and the viewer resized the photo (a CDN's
    // image optimisation sent 1600×800 for every copy once).
    const shrunk = width && url && width < copy.width ? `\nSMALLER than the ${copy.width} file: resized on the way (CDN image optimisation?)` : '';
    return [
        `On screen: ${width ? `${copy.name} copy ${file}, texture ${width}×${height}${shrunk}` : 'loading'}`,
        `GPU max texture: ${maxTexture || 'unknown'}`,
        `HD: ${decision ? `${decision.hd ? 'yes' : 'no'}, ${decision.reason}` : 'not decided yet'}`,
        status,
    ]
        .filter(Boolean)
        .join('\n');
}

/**
 * The web and HD copies come from /panorama-data as application/octet-stream, so the host's CDN can't shrink them
 * (PanoramaDataController): their bytes are put back into an image/jpeg Blob before the viewer decodes them. A Blob
 * that is already an image is returned as it is.
 */
export function asJpeg(blob) {
    if (!blob || String(blob.type).startsWith('image/')) return blob;
    return new Blob([blob], { type: 'image/jpeg' });
}

/** The copy to swap in once the photo is in view: HD where allowed, else the web copy (the app), else none. */
export const sharpCopy = (node, hd) => (hd && node?.data?.hd) || node?.data?.full || null;

const HD_KEY = 'cnas:photo-hd';

// Remembers, in `storage` (localStorage), whether an HD photo was being put on the GPU when the page last died. A
// phone that runs out of GPU memory kills the page (the app's WebView renderer), and the app's Retry would load the
// same HD photo again: with this, that phone keeps the 4096 copy from then on.
export function createHdGuard(storage) {
    const read = () => {
        try {
            return storage?.getItem(HD_KEY) ?? null;
        } catch {
            return null;
        }
    };
    const write = (value) => {
        try {
            storage?.setItem(HD_KEY, value);
        } catch {
            // Storage blocked (private mode): no memory of crashes, HD stays allowed.
        }
    };
    if (read() === 'trying') write('off');
    return {
        allowed: () => read() !== 'off',
        /** An HD photo is about to be decoded and put on the GPU. */
        trying: () => {
            if (read() !== 'off') write('trying');
        },
        /** It was drawn, or the swap stopped without a crash (the page was closed normally: `pagehide`). */
        done: () => {
            if (read() === 'trying') write('ok');
        },
    };
}

// The view: 80° tall, a normal wide view (A-Frame's default, which renderstuff.com's viewer uses); the viewer's own
// default is 60°. Wider also means each photo pixel covers fewer screen pixels.
export const DEFAULT_FOV = 80;
export const MAX_FOV = 90;
// Zooming stops where one photo pixel would cover more than this many screen pixels: past it there is only blur.
export const MAX_STRETCH = 2.5;
const MIN_FOV = 20;

/**
 * The narrowest view (vertical field of view, degrees) worth zooming to for a texture `textureWidth` px wide (360°)
 * on a view `viewHeight` CSS px tall. The pixel ratio counts up to 2: on denser screens the eye can't tell the extra
 * pixels apart, so they don't make the photo look blurrier.
 */
export function minFovFor({ textureWidth, viewHeight, pixelRatio = 1 }) {
    if (!(textureWidth > 0) || !(viewHeight > 0)) return 30;
    const screenPixels = viewHeight * Math.min(Math.max(pixelRatio, 1), 2);
    const fov = (screenPixels * 360) / (textureWidth * MAX_STRETCH);
    return Math.min(DEFAULT_FOV, Math.max(MIN_FOV, Math.round(fov)));
}

/** The viewer's zoom level (0 = widest, 100 = narrowest) for a field of view between maxFov and minFov. */
export const zoomLevelFor = (fov, minFov, maxFov) => Math.min(100, Math.max(0, ((maxFov - fov) / (maxFov - minFov)) * 100));

/** Data saver on, or a 2G link (navigator.connection, where the browser has it): don't download the full photo. */
export function isSlowConnection(connection) {
    if (!connection) return false;
    return connection.saveData === true || connection.effectiveType === '2g' || connection.effectiveType === 'slow-2g';
}

// Wrapped: browsers throw "Illegal invocation" when setTimeout is called as a method of another object.
const BROWSER_TIMER = { set: (callback, ms) => setTimeout(callback, ms), clear: (handle) => clearTimeout(handle) };

// `pick(node)` is the copy to swap in (sharpCopy) or null; `download(url, signal)` resolves to the file;
// `toTexture(file, node, url)` makes the viewer's texture; `apply(texture, node, url)` swaps it in; `dispose(texture,
// url)` frees one that came too late.
export function createSharpener({
    download,
    toTexture,
    apply,
    pick = (node) => node?.data?.full ?? null,
    dispose = () => {},
    slow = () => false,
    timeoutMs = FULL_TIMEOUT_MS,
    timer = BROWSER_TIMER,
}) {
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
            if (slow()) return false;
            const full = pick(node);
            if (!full || full === node.panorama) return false;
            const controller = new AbortController();
            const mine = { controller, timeout: timer.set(() => controller.abort(), timeoutMs) };
            current = mine;
            let texture;
            try {
                texture = await toTexture(await download(full, controller.signal), node, full);
            } catch {
                if (current === mine) stop();
                return false;
            }
            if (current !== mine || controller.signal.aborted) {
                dispose(texture, full);
                return false;
            }
            timer.clear(mine.timeout);
            current = null;
            apply(texture, node, full);
            return true;
        },
        /** The viewer moves to another photo: stop the download. */
        cancel: stop,
    };
}
