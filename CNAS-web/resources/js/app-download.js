// "Get the TCC NAV app" (partials/app-download, app-download-link, app-download-card; rules in app-download-state.js).
// Its own entry point, since the map layout doesn't load app.js. The prompt is a modal <dialog>: the page behind is
// inert, Tab stays inside, Esc and "Not now" snooze it for 14 days, focus goes back where it was. It opens by itself
// about 3 s after load where the server marked it data-auto, steps aside for the "Enable emergency sound" prompt and
// closes the moment an emergency alert arrives (the `cnas:alert` event from resources/js/alerts).
import { isIos, isStandalone } from './alerts/device.js';
import {
    alertIsActive,
    finished,
    PROMPT_DELAY_MS,
    readChoice,
    shouldAutoPrompt,
    snoozed,
    writeChoice,
} from './app-download-state.js';

const storage = (() => {
    try {
        return window.localStorage;
    } catch {
        return null;
    }
})();

/** An alert is up: from the last poll, the server-rendered banner, or the alarm takeover on screen. */
function alertShowing() {
    if (window.cnasAlert !== undefined) return alertIsActive(window.cnasAlert);
    const banner = document.querySelector('[data-alert-banner]');
    const takeover = document.querySelector('[data-alert-takeover]');
    return banner?.dataset.state === 'active' || (takeover !== null && !takeover.hidden);
}

/** "Copy link": the clipboard, or the link shown selected in a box when the clipboard is blocked. */
function initCopy(root) {
    const button = root.querySelector('[data-copy-button]');
    const status = root.querySelector('[data-copy-status]');
    const fallback = root.querySelector('[data-copy-fallback]');
    const input = fallback.querySelector('input');
    let resetTimer;
    button.addEventListener('click', async () => {
        clearTimeout(resetTimer);
        try {
            await navigator.clipboard.writeText(input.value);
            status.textContent = 'Link copied';
            resetTimer = setTimeout(() => { status.textContent = ''; }, 4000);
        } catch {
            fallback.hidden = false;
            input.focus();
            input.select();
            status.textContent = 'Copy it from the box below.';
        }
    });
}

function initPrompt(dialog) {
    const android = dialog.dataset.platform === 'android';
    const offer = dialog.querySelector('[data-app-download-offer]');
    const steps = dialog.querySelector('[data-app-download-steps]');
    let returnFocus = null;

    const focusable = () => [...dialog.querySelectorAll('a[href], button, input')].filter((el) => !el.disabled && el.offsetParent !== null);

    const showSteps = (installing) => {
        if (!android) return;
        offer.hidden = installing;
        steps.hidden = !installing;
    };

    const open = ({ installing = false } = {}) => {
        if (dialog.open) return;
        returnFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
        showSteps(installing);
        dialog.showModal();
        if (installing) dialog.querySelector('[data-app-download-steps-heading]')?.focus();
        else (dialog.querySelector('[data-app-download-get]') ?? dialog.querySelector('[data-app-download-done]'))?.focus();
    };

    // choice: what to remember (null: nothing, e.g. when an alert closes it).
    const close = (choice) => {
        if (!dialog.open) return;
        if (choice) writeChoice(storage, choice);
        dialog.close();
        if (returnFocus?.isConnected) returnFocus.focus();
        returnFocus = null;
    };

    dialog.querySelectorAll('[data-app-download-later]').forEach((button) => button.addEventListener('click', () => close(snoozed(Date.now()))));
    dialog.querySelectorAll('[data-app-download-done]').forEach((button) => button.addEventListener('click', () => close(finished())));

    // Android: the link downloads the APK (the browser handles it); the sheet then shows the install steps.
    dialog.querySelector('[data-app-download-get]')?.addEventListener('click', () => {
        writeChoice(storage, finished());
        showSteps(true);
        dialog.querySelector('[data-app-download-steps-heading]')?.focus();
    });

    // Esc closes ("Not now"); so does a click on the dimmed page around it.
    dialog.addEventListener('cancel', (event) => {
        event.preventDefault();
        close(snoozed(Date.now()));
    });
    dialog.addEventListener('click', (event) => {
        if (event.target === dialog) close(snoozed(Date.now()));
    });
    // Tab stays inside the dialog (showModal makes the page inert, but Tab could still leave for the browser's bar).
    dialog.addEventListener('keydown', (event) => {
        if (event.key !== 'Tab') return;
        const items = focusable();
        if (!items.length) return;
        const first = items[0];
        const last = items.at(-1);
        if (event.shiftKey && (document.activeElement === first || !dialog.contains(document.activeElement))) {
            event.preventDefault();
            last.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
            event.preventDefault();
            first.focus();
        }
    });

    // Alerts always win: an alert arriving closes the prompt, without remembering anything.
    window.addEventListener('cnas:alert', (event) => {
        if (alertIsActive(event.detail)) close(null);
    });

    // The footer and landing links. On Android the download goes ahead and the sheet shows the steps.
    document.querySelectorAll('[data-app-download-open]').forEach((link) => link.addEventListener('click', (event) => {
        if (android) {
            writeChoice(storage, finished());
            open({ installing: true });
            return;
        }
        event.preventDefault();
        open();
    }));

    if (!('auto' in dialog.dataset)) return;

    const soundPrompt = document.querySelector('[data-sound-prompt]');
    const tryAutoOpen = () => {
        const allowed = shouldAutoPrompt({
            ios: isIos(navigator),
            standalone: isStandalone(window),
            alertActive: alertShowing(),
            choice: readChoice(storage),
            now: Date.now(),
        });
        if (!allowed || dialog.open) return;
        // The one-time "Enable emergency sound" prompt goes first; ask again 3 s after it has gone.
        if (soundPrompt && !soundPrompt.hidden) {
            const observer = new MutationObserver(() => {
                if (!soundPrompt.hidden) return;
                observer.disconnect();
                setTimeout(tryAutoOpen, PROMPT_DELAY_MS);
            });
            observer.observe(soundPrompt, { attributes: true, attributeFilter: ['hidden'] });
            return;
        }
        open();
    };
    const start = () => setTimeout(tryAutoOpen, PROMPT_DELAY_MS);
    if (document.readyState === 'complete') start();
    else window.addEventListener('load', start, { once: true });
}

const dialog = document.querySelector('dialog[data-app-download]');
if (dialog && typeof dialog.showModal === 'function') initPrompt(dialog);
document.querySelectorAll('[data-app-download-copy]').forEach(initCopy);
