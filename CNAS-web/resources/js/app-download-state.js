// The rules behind "Get the TCC NAV app" (partials/app-download, app-download.js): when the prompt may open by itself and
// what this browser remembers. "Not now" hides it for 14 days; Download (Android) and Done (desktop) hide it for good.

export const STORAGE_KEY = 'cnas.app-download';

/** How long after the page has loaded the prompt opens. */
export const PROMPT_DELAY_MS = 3000;

export const SNOOZE_DAYS = 14;

const DAY_MS = 24 * 60 * 60 * 1000;

/** The remembered choice, or null. localStorage can throw (private mode, blocked site data): then nothing is kept. */
export function readChoice(storage) {
    try {
        const raw = storage?.getItem(STORAGE_KEY);
        return raw ? JSON.parse(raw) : null;
    } catch {
        return null;
    }
}

export function writeChoice(storage, choice) {
    try {
        storage?.setItem(STORAGE_KEY, JSON.stringify(choice));
    } catch {
        // Not remembered: it may open again on the next page.
    }
}

/** "Not now": hidden until 14 days from now. */
export const snoozed = (now) => ({ until: now + SNOOZE_DAYS * DAY_MS });

/** Download or Done: never again on this browser. */
export const finished = () => ({ done: true });

export function isDismissed(choice, now) {
    if (!choice || typeof choice !== 'object') return false;
    if (choice.done === true) return true;
    return typeof choice.until === 'number' && now < choice.until;
}

/** Whether an alert from the poll (or the server-rendered banner) is still going on. Alerts always win. */
export const alertIsActive = (alert) => alert?.status === 'active';

/**
 * Whether the prompt may open by itself: never on iPhone/iPad, never inside the installed web app (display-mode
 * standalone), never during an active alert, and not while a "Not now" or a download is remembered.
 */
export function shouldAutoPrompt({ ios, standalone, alertActive, choice, now }) {
    return !ios && !standalone && !alertActive && !isDismissed(choice, now);
}
