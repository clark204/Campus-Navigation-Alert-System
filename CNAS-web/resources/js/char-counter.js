// Live character counters on the name fields of the admin forms (partials/char-counter): "12/60" beside the label,
// in the alarm colour once 10 or fewer characters are left. A name saved before the limit existed shows over it
// ("72/60") until it is cut down; the server refuses it until then, with its own message.

/** "12/60". `near` once 10 or fewer characters are left (or the text is already over). */
export function counterState(length, max) {
    return { text: `${length}/${max}`, near: max - length <= 10 };
}

/** Starts every counter under `root`: each one follows the field named in its data-char-counter-for. */
export function initCharCounters(root = document) {
    root.querySelectorAll('[data-char-counter-for]').forEach((counter) => {
        const input = document.getElementById(counter.dataset.charCounterFor);
        if (!input) return;
        const max = Number(counter.dataset.max || input.maxLength);
        const update = () => {
            const { text, near } = counterState(input.value.length, max);
            counter.textContent = text;
            counter.classList.toggle('text-alarm', near);
            counter.classList.toggle('text-text-muted', !near);
            counter.classList.toggle('font-semibold', near);
        };
        input.addEventListener('input', update);
        // Fields filled in by a script (the map editor's panel) say so with this event.
        input.addEventListener('char-counter:refresh', update);
        update();
    });
}
