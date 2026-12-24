// Signed-in pages that update on their own (App\Services\LiveUpdates, docs/portal.md "Live updates"). The bell
// (partials/notification-bell) carries data-live-poll: the version the page was rendered with and, on a page that is
// not live itself, the bell's own URL. live-poll.js asks every 15 s; when something changed, the answer is the page
// (or the bell) again and only its [data-live-region] parts, matched by id, are swapped in. So scroll, filters, open
// menus, the reply box and anything typed outside them are kept.
//
// While someone types inside a region the swap waits for the next poll. Rows with data-live-key that are new get a
// short highlight, and a region with data-live-toast="new reply|new replies" says how many in a toast (the bell's own
// toast only when nothing else said it).

import { POLL_MS, startLivePoll } from './live-poll.js';
import { showToast } from './toasts.js';

export const HIGHLIGHT_MS = 4000;
const BELL_PANEL = 'bell-panel';

/**
 * The keys in `fresh` that are new rows: not in `previous`, and when the keys are numbers (database ids), newer than
 * every previous one. So a row that only moved onto this page (paging, a reopened concern) isn't "new".
 */
export function newKeysOf(previous, fresh) {
    const before = new Set(previous);
    const numbers = previous.map(Number).filter(Number.isFinite);
    const newest = numbers.length ? Math.max(...numbers) : -Infinity;
    return fresh.filter((key) => {
        if (before.has(key)) return false;
        const number = Number(key);
        return !Number.isFinite(number) || number > newest;
    });
}

/** "1 new concern", "3 new replies" from data-live-toast="new concern|new concerns". */
export function toastTitle(labels, count) {
    const [one, many = one] = labels.split('|');
    return `${count} ${count === 1 ? one : many}`;
}

/**
 * The toasts for one update: { regionId: [label, count] } → titles. The bell's only when no other region has one
 * (a new concern also brings a "New message" notification: one toast, not two).
 */
export function toastTitles(found) {
    const others = Object.entries(found).filter(([id, [, count]]) => id !== BELL_PANEL && count > 0);
    const chosen = others.length ? others : Object.entries(found).filter(([, [, count]]) => count > 0);
    return chosen.map(([, [labels, count]]) => toastTitle(labels, count));
}

/** Whether the element is something the user types or picks in (the swap waits while it has focus). */
export function isTypingField(element) {
    if (!element) return false;
    if (element.isContentEditable) return true;
    const tag = element.tagName;
    if (tag === 'TEXTAREA' || tag === 'SELECT') return true;
    return tag === 'INPUT' && !['checkbox', 'radio', 'button', 'submit', 'reset', 'hidden'].includes(element.type);
}

const keysIn = (region) => [...region.querySelectorAll('[data-live-key]')].map((row) => row.dataset.liveKey);

function copyAttributes(from, to) {
    for (const { name } of [...to.attributes]) if (!from.hasAttribute(name)) to.removeAttribute(name);
    for (const { name, value } of [...from.attributes]) if (to.getAttribute(name) !== value) to.setAttribute(name, value);
}

/**
 * Swaps the regions of `doc` with those of the fresh HTML. Returns the new version, or null when it waited (typing).
 */
export function applyUpdate(doc, html, lastHtml) {
    const fresh = new DOMParser().parseFromString(html, 'text/html');
    const regions = [...doc.querySelectorAll('[data-live-region][id]')];
    const active = doc.activeElement;
    if (isTypingField(active) && regions.some((region) => region.contains(active))) return null;

    const found = {};
    for (const region of regions) {
        const next = fresh.getElementById(region.id);
        if (!next || lastHtml.get(region.id) === next.innerHTML) continue;

        const previousKeys = keysIn(region);
        const openMenus = [...region.querySelectorAll('details[open][id]')].map((details) => details.id);
        const focusedId = region.contains(active) && active.id ? active.id : null;

        lastHtml.set(region.id, next.innerHTML);
        copyAttributes(next, region);
        // Our own server's Blade output (every value escaped) for this same page, from this site, signed in.
        region.innerHTML = next.innerHTML;

        openMenus.forEach((id) => doc.getElementById(id)?.setAttribute('open', ''));
        if (focusedId) doc.getElementById(focusedId)?.focus({ preventScroll: true });

        const added = newKeysOf(previousKeys, keysIn(region));
        added.forEach((key) => {
            const row = region.querySelector(`[data-live-key="${CSS.escape(key)}"]`);
            row?.classList.add('live-new');
            setTimeout(() => row?.classList.remove('live-new'), HIGHLIGHT_MS);
        });
        if (region.dataset.liveToast && added.length) found[region.id] = [region.dataset.liveToast, added.length];
    }

    toastTitles(found).forEach((title) => showToast({ title }));
    return fresh.querySelector('[data-live-poll]')?.dataset.liveVersion ?? null;
}

export function initLivePage(marker, doc = document) {
    const fixedUrl = marker.dataset.liveUrl;
    // The last HTML swapped in per region, so an unchanged region is left alone (and screen readers stay quiet).
    const lastHtml = new Map();
    const remember = () => doc.querySelectorAll('[data-live-region][id]').forEach((region) => lastHtml.set(region.id, region.innerHTML));
    remember();
    // Another message or account was opened in place (desk.js).
    doc.addEventListener('desk:shown', remember);

    const poller = startLivePoll({
        // A live page asks its own address as it is now (the accounts search and paging change it in place).
        url: () => fixedUrl || window.location.href.split('#')[0],
        version: marker.dataset.liveVersion,
        onChange: async (response) => {
            const asked = response.url;
            const html = await response.text();
            // The address changed while asking (the accounts search): the next poll asks for the new one.
            if (!fixedUrl && asked && asked.split('#')[0] !== window.location.href.split('#')[0]) return null;
            return applyUpdate(doc, html, lastHtml);
        },
        onStop: (reason) => {
            if (reason === 'signed-out') {
                showToast({ title: 'Live updates paused', body: 'You were signed out. Reload the page to sign in again.' });
            }
        },
    });
    // Something on the page changed it (a message sent from Help & contact): ask now instead of at the next turn.
    doc.addEventListener('live:refresh', () => poller.poll());
    return poller;
}

export { POLL_MS };
