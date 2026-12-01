// Light polling for pages that update on their own (live-page.js, App\Services\LiveUpdates). Asks `url()` every
// POLL_MS while the tab is visible, sending the version it has (If-None-Match), so the usual answer is an empty 304.
// Pauses while the tab is hidden and asks right away when it comes back. Never two requests at once. After a failure
// (offline, a 5xx, 429 too many) it waits longer each time: 15 s, 30 s, then 60 s, back to 15 s once one works.
// Stops for good when the user is signed out (a redirect to sign in, 401, 403 or 419).

export const POLL_MS = 15_000;
export const MAX_RETRY_MS = 60_000;
export const POLL_HEADER = 'X-Live-Poll';

/** Milliseconds until the next request after `failures` failed ones in a row: 15 s, 30 s, 60 s, 60 s… */
export function nextDelay(failures) {
    return Math.min(POLL_MS * 2 ** Math.max(0, failures), MAX_RETRY_MS);
}

/** What a response means for the poller. */
export function outcomeOf(response) {
    if (response.type === 'opaqueredirect' || response.redirected || [401, 403, 419].includes(response.status)) return 'signed-out';
    if (response.status === 304) return 'unchanged';
    if (response.ok) return 'changed';
    return 'failed';
}

/**
 * Starts polling. `onChange(response)` gets each changed answer and returns the new version, or null when it could
 * not use it yet (the next poll asks again). `onStop(reason)` is called once when polling stops for good.
 *
 * @param {{
 *   url: () => string, version: string, onChange: (response: Response) => Promise<string|null>|string|null,
 *   onStop?: (reason: string) => void, fetchImpl?: typeof fetch, doc?: Document,
 *   setTimer?: typeof setTimeout, clearTimer?: typeof clearTimeout,
 * }} options
 */
export function startLivePoll({ url, version, onChange, onStop = () => {}, fetchImpl = (...args) => fetch(...args), doc = document, setTimer = setTimeout, clearTimer = clearTimeout }) {
    let current = version;
    let timer = null;
    let busy = false;
    let stopped = false;
    let failures = 0;

    const schedule = (delay) => {
        clearTimer(timer);
        timer = setTimer(poll, delay);
    };

    const stop = (reason) => {
        if (stopped) return;
        stopped = true;
        clearTimer(timer);
        doc.removeEventListener('visibilitychange', onVisibility);
        onStop(reason);
    };

    async function poll() {
        clearTimer(timer);
        timer = null;
        // Hidden: no timer; visibilitychange starts again. Busy: the running request schedules the next one.
        if (stopped || busy || doc.visibilityState !== 'visible') return;
        busy = true;
        let outcome = 'failed';
        try {
            const response = await fetchImpl(url(), {
                headers: { Accept: 'text/html', [POLL_HEADER]: '1', 'If-None-Match': `"${current}"` },
                credentials: 'same-origin',
                cache: 'no-store',
                redirect: 'manual',
            });
            outcome = outcomeOf(response);
            if (outcome === 'changed') {
                const next = await onChange(response);
                if (next) current = next;
            }
        } catch {
            outcome = 'failed';
        } finally {
            busy = false;
        }

        if (outcome === 'signed-out') return stop('signed-out');
        if (stopped) return;
        failures = outcome === 'failed' ? failures + 1 : 0;
        if (doc.visibilityState === 'visible') schedule(failures ? nextDelay(failures - 1) : POLL_MS);
    }

    function onVisibility() {
        if (doc.visibilityState === 'visible') poll();
        else {
            clearTimer(timer);
            timer = null;
        }
    }

    doc.addEventListener('visibilitychange', onVisibility);
    schedule(POLL_MS);

    return {
        /** Ask now (for tests, or after the user did something that changes the page). */
        poll,
        stop: () => stop('stopped'),
        get version() {
            return current;
        },
    };
}
