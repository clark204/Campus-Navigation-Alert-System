// The alert wording fields (admin/alert-wording-fields), on the send form and Edit alert: a live counter for the title
// and "What to do now", "What to do now" required only for an emergency (like the server), and the phone preview
// (admin/alert-phone-preview): the takeover for an emergency, the popup for a warning, the banner for an advisory.
// The counter's rule is shared with the name fields' counters (char-counter.js).
import { counterState } from './char-counter.js';

export { counterState };

/** "EMERGENCY · FIRE", "DRILL · FIRE", "WARNING · FLOOD": the same words as the push and the app. */
export function kindLabel({ severity, typeLabel, isDrill }) {
    const level = isDrill ? 'DRILL' : String(severity ?? '').toUpperCase();
    return `${level} · ${String(typeLabel ?? '').toUpperCase()}`;
}

/** Puts an alert on the small phone. The location stays as it is when none is given. */
export function fillPhone(phone, { severity, type, typeLabel, isDrill = false, title, whatToDo, location = null }) {
    phone.dataset.severity = severity;
    phone.toggleAttribute('data-drill', isDrill);
    phone.querySelectorAll('[data-type-icon]').forEach((icon) => icon.toggleAttribute('hidden', icon.dataset.typeIcon !== type));
    const fill = (name, text) => phone.querySelectorAll(`[data-preview="${name}"]`).forEach((element) => (element.textContent = text));
    fill('kind', kindLabel({ severity, typeLabel, isDrill }));
    fill('title', title);
    fill('what_to_do', whatToDo);
    if (location !== null) fill('location', location);
}

export function initAlertWording(form) {
    const root = form.querySelector('[data-alert-wording]');
    const preview = form.querySelector('[data-phone-preview]');
    const sendLabel = form.querySelector('[data-send-label]');
    if (!root || !preview) return;

    const title = form.elements.namedItem('title');
    const whatToDo = form.elements.namedItem('what_to_do');
    const optional = root.querySelector('[data-what-to-do-optional]');

    const severity = () => form.querySelector('input[name="severity"]:checked')?.value ?? preview.dataset.severity;
    const typeInput = () => form.querySelector('input[name="type"]:checked');

    function counters() {
        for (const input of [title, whatToDo]) {
            const counter = root.querySelector(`[data-count-for="${input.name}"]`);
            const { text, near } = counterState(input.value.length, Number(input.maxLength));
            counter.textContent = text;
            counter.classList.toggle('text-alarm', near);
            counter.classList.toggle('font-semibold', near);
        }
    }

    function render() {
        const type = typeInput();
        const typeValue = type?.value ?? preview.dataset.type;
        const typeLabel = type?.dataset.typeLabel ?? preview.dataset.typeLabel;
        const drill = form.querySelector('[data-picker-drill]');
        const isDrill = drill ? drill.checked : preview.hasAttribute('data-drill');
        const level = severity();

        fillPhone(preview, {
            severity: level,
            type: typeValue,
            typeLabel,
            isDrill,
            title: title.value.trim() || 'No title yet',
            whatToDo: whatToDo.value.trim() || (level === 'emergency' ? 'Say what to do now' : ''),
            location: form.querySelector('[data-picker-location]')?.textContent.trim() ?? null,
        });

        if (sendLabel) sendLabel.textContent = isDrill ? 'Send drill' : 'Send alert';

        // Required for an emergency only, like UpdateAlertRequest::wordingRules().
        whatToDo.required = level === 'emergency';
        if (optional) optional.hidden = level === 'emergency';
        counters();
    }

    form.addEventListener('input', render);
    form.addEventListener('change', render);
    // The send form's map picker changes the location without an input event.
    form.addEventListener('alert-location-change', render);
    render();
}
