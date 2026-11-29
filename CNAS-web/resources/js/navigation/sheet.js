// The bottom sheet on /navigate at phone and tablet width: open (as tall as its panel) or closed (only the handle and a
// one-line summary peek out), like Google Maps. Toggled by a tap or a drag on the handle, closed by a tap on the map,
// opened by focus inside it, a QR scan or an emergency. The state lasts for this visit only (no storage). From 1024 px
// the sheet is a card and never closes. The rules (where a drag settles, the summary line) have no DOM, so they are
// tested in Node; createSheet wires them to the page.

// A drag shorter than this is a tap.
export const TAP_PIXELS = 6;
// A flick faster than this (px per ms) settles the way it was going, however short it was.
export const FLICK_SPEED = 0.3;

/**
 * Where a drag on the handle settles: true = open, false = closed. `dy` is how far the finger moved (down is
 * positive), `velocity` its speed at the end (px/ms, down positive), `closedOffset` how far down a closed sheet sits.
 */
export function settleOpen({ wasOpen, dy, velocity = 0, closedOffset }) {
    if (Math.abs(velocity) >= FLICK_SPEED) return velocity < 0;
    const position = Math.min(closedOffset, Math.max(0, (wasOpen ? 0 : closedOffset) + dy));
    return position < closedOffset / 2;
}

/** How far down the sheet sits while being dragged: under the finger, never above open or below closed. */
export const dragOffset = ({ wasOpen, dy, closedOffset }) => Math.min(closedOffset, Math.max(0, (wasOpen ? 0 : closedOffset) + dy));

/**
 * The one line a closed sheet shows, for the panel on screen: planning "Where to?" or "Entrance Gate → Library";
 * walking the next turn ("20 m · Turn left"); the emergency and arrived panels their heading.
 */
export function sheetSummary({ panel, start = '', destination = '', distance = '', instruction = '', arrived = '' }) {
    if (panel === 'nav') return [distance, instruction].filter(Boolean).join(' · ') || 'Directions';
    if (panel === 'emergency') return 'Get to the evacuation area';
    if (panel === 'arrived') return arrived || 'You have arrived';
    if (start && destination) return `${start} → ${destination}`;
    if (destination) return `To ${destination}`;
    return 'Where to?';
}

export const toggleLabel = (open) => (open ? 'Hide directions panel' : 'Show directions panel');

/**
 * Wires the sheet. `toggle` is the handle button, `summaryEl` its summary line, `desktop` the 1024 px media query,
 * `summary()` the current summary text, `onChange(open)` hears every change (the map's padding follows it).
 * Returns { open(), close(), isOpen(), visibleHeight(), refresh() }.
 */
export function createSheet({ sheet, toggle, summaryEl, desktop, summary, onChange = () => {} }) {
    let open = true;
    const phone = () => !desktop.matches;

    // The handle (with the summary) plus the sheet's bottom padding (the safe area): what a closed sheet leaves showing.
    const peek = () => toggle.offsetTop + toggle.offsetHeight + parseFloat(getComputedStyle(sheet).paddingBottom || '0');
    const closedOffset = () => Math.max(0, sheet.offsetHeight - peek());

    const place = () => {
        sheet.style.transform = phone() && !open ? `translateY(${closedOffset()}px)` : '';
    };
    const render = () => {
        sheet.toggleAttribute('data-collapsed', phone() && !open);
        toggle.setAttribute('aria-expanded', String(open || !phone()));
        toggle.setAttribute('aria-label', toggleLabel(open));
        // Only when it changed: writing the text is itself a change the observer below would answer.
        const text = summary();
        if (summaryEl.textContent !== text) summaryEl.textContent = text;
        place();
    };
    const set = (next) => {
        if (next === open) return;
        open = next;
        render();
        onChange(open);
    };

    // Tap or drag the handle. Pointer events cover mouse, touch and pen; touch-action: none on the handle keeps the
    // page from scrolling under the finger.
    let drag = null;
    // The click a browser may send after a drag ends is not a tap. A touch drag sends none, so this expires.
    let swallowUntil = 0;
    toggle.addEventListener('pointerdown', (event) => {
        if (!phone() || event.button > 0) return;
        drag = { id: event.pointerId, y: event.clientY, wasOpen: open, closed: closedOffset(), moved: false, last: { y: event.clientY, t: event.timeStamp }, velocity: 0 };
        toggle.setPointerCapture?.(event.pointerId);
    });
    toggle.addEventListener('pointermove', (event) => {
        if (!drag || event.pointerId !== drag.id) return;
        const dy = event.clientY - drag.y;
        if (!drag.moved && Math.abs(dy) < TAP_PIXELS) return;
        if (!drag.moved) {
            drag.moved = true;
            sheet.style.transition = 'none';
        }
        const dt = event.timeStamp - drag.last.t;
        if (dt > 0) drag.velocity = (event.clientY - drag.last.y) / dt;
        drag.last = { y: event.clientY, t: event.timeStamp };
        sheet.style.transform = `translateY(${dragOffset({ wasOpen: drag.wasOpen, dy, closedOffset: drag.closed })}px)`;
    });
    const endDrag = (event) => {
        if (!drag || event.pointerId !== drag.id) return;
        const finished = drag;
        drag = null;
        if (!finished.moved) return;
        sheet.style.transition = '';
        swallowUntil = performance.now() + 400;
        // A finger that stopped before lifting is not a flick.
        const velocity = event.timeStamp - finished.last.t > 80 ? 0 : finished.velocity;
        const next = settleOpen({ wasOpen: finished.wasOpen, dy: event.clientY - finished.y, velocity, closedOffset: finished.closed });
        if (next === open) place();
        else set(next);
    };
    toggle.addEventListener('pointerup', endDrag);
    toggle.addEventListener('pointercancel', endDrag);
    toggle.addEventListener('click', () => {
        if (performance.now() < swallowUntil) return;
        set(!open);
    });

    // Tabbing (or a script) into a closed sheet opens it.
    sheet.addEventListener('focusin', (event) => {
        if (event.target !== toggle) set(true);
    });
    // The summary follows the panels (a route picked, the next turn), and a closed sheet stays closed at its new height.
    let queued = false;
    const refresh = () => {
        if (queued) return;
        queued = true;
        requestAnimationFrame(() => {
            queued = false;
            render();
        });
    };
    new MutationObserver(refresh).observe(sheet, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['hidden'] });
    new ResizeObserver(refresh).observe(sheet);
    desktop.addEventListener('change', render);
    render();

    return {
        open: () => set(true),
        close: () => set(false),
        isOpen: () => open || !phone(),
        /** How much of the sheet covers the bottom of the map now. */
        visibleHeight: () => (phone() && !open ? peek() : sheet.offsetHeight),
        refresh,
    };
}
