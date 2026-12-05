// "Street view photos" on portal Settings → Navigation (partials/street-view-offline, loaded from app.js): saves every
// 360° photo's web copy in this browser's photo cache (photo-cache.js, photo-prefetch.js createOfflineSaver), with a
// progress bar, and removes them again. The app's Account screen does the same through its photo page.
import { loadMapData } from './map-data.js';
import { panoramasFrom } from './panoramas.js';
import { sharedPhotoCache } from './photo-cache.js';
import { createOfflineSaver } from './photo-prefetch.js';

// The web copies are 1.8–2.0 MB each (docs/navigation.md "Sharp copies").
export const WEB_COPY_MB = 2;

const photos = (count) => `${count} photo${count === 1 ? '' : 's'}`;
export const sizeLabel = (count, mbEach = WEB_COPY_MB) => `about ${Math.max(1, Math.round(count * mbEach))} MB`;

/**
 * What the card says and shows for a state: { status, save (button text, null hides it), saveDisabled, remove }.
 * `state` is { phase: 'unavailable' | 'failed' | 'ready' | 'saving', saved, total, done, offline }.
 */
export function offlineView({ phase, saved = 0, total = 0, done = 0, offline = false }) {
    if (phase === 'unavailable') return { status: "This browser can't keep photos (a private window, or a page not on https).", save: null, remove: false, bar: false };
    if (phase === 'failed') return { status: "Couldn't get the list of photos. Reload the page to try again.", save: null, remove: false, bar: false };
    if (!total) return { status: 'There are no street view photos yet.', save: null, remove: false, bar: false };
    if (phase === 'saving') return { status: `Saving photos… ${done} of ${total}. Keep this page open.`, save: 'Saving…', saveDisabled: true, remove: false, bar: true };
    if (saved >= total) {
        const kept = `All ${photos(total)} are saved on this browser.`;
        return { status: offline ? `${kept} New photos are added when you open street view.` : kept, save: null, remove: true, bar: true };
    }
    const missing = total - saved;
    return {
        status: saved ? `${saved} of ${photos(total)} saved on this browser.` : `No photos saved on this browser yet (${photos(total)} in all).`,
        save: saved ? `Save the other ${photos(missing)} (${sizeLabel(missing)})` : `Save all photos (${sizeLabel(total)})`,
        saveDisabled: false,
        remove: saved > 0,
        bar: true,
    };
}

export async function initPhotoOffline(container) {
    const cache = sharedPhotoCache();
    const saver = createOfflineSaver({ cache });
    const part = (name) => container.querySelector(`[data-photo-offline-${name}]`);
    const [status, bar, fill, save, remove] = ['status', 'bar', 'fill', 'save', 'remove'].map(part);
    let state = { phase: cache.available() ? 'ready' : 'unavailable' };

    const render = () => {
        const view = offlineView(state);
        status.textContent = view.status;
        bar.hidden = !view.bar;
        const filled = state.phase === 'saving' ? state.done : (state.saved ?? 0);
        bar.setAttribute('aria-valuemax', String(state.total ?? 0));
        bar.setAttribute('aria-valuenow', String(filled));
        fill.style.width = state.total ? `${Math.round((filled / state.total) * 100)}%` : '0%';
        save.hidden = view.save === null;
        if (view.save !== null) save.textContent = view.save;
        save.disabled = Boolean(view.saveDisabled);
        remove.hidden = !view.remove;
    };
    container.hidden = false;
    render();
    if (state.phase === 'unavailable') return;

    let urls = [];
    try {
        urls = panoramasFrom((await loadMapData(container.dataset.mapUrl)).panoramas)
            .map((point) => point.image)
            .filter(Boolean);
    } catch {
        state = { phase: 'failed' };
        render();
        return;
    }
    const refresh = async () => {
        state = { phase: 'ready', ...(await saver.status(urls)) };
        render();
    };
    await refresh();

    save.addEventListener('click', async () => {
        state = { ...state, phase: 'saving', done: 0 };
        render();
        await saver.save(urls, (done) => {
            state = { ...state, done };
            render();
        });
        await refresh();
    });
    remove.addEventListener('click', async () => {
        await saver.forget();
        await refresh();
        save.focus();
    });
}
