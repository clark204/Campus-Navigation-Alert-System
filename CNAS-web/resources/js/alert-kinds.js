// The kinds of emergency on Admin > Emergency alerts (admin/alert-ready): pointing at one, or tabbing to it, puts it on the
// phone beside the list, the way everyone would get it. Opening one goes to the send form.
import { fillPhone } from './alert-wording.js';

export function initAlertKinds(root) {
    const phone = root.querySelector('[data-phone-preview]');
    const still = matchMedia('(prefers-reduced-motion: reduce)');

    function show(kind) {
        if (kind.hasAttribute('data-shown')) return;
        root.querySelector('[data-kind][data-shown]')?.removeAttribute('data-shown');
        kind.setAttribute('data-shown', '');
        const { severity, kind: type, label, title, whatToDo } = kind.dataset;
        fillPhone(phone, { severity, type, typeLabel: label, title, whatToDo });
        if (still.matches) return;
        // It arrives like on a real phone: the alarm at once, a popup from below, a banner from above.
        const from = { emergency: 'scale(1.04)', warning: 'translateY(1.5rem)', advisory: 'translateY(-1.5rem)' }[severity];
        const screen = [...phone.children].find((part) => part.tagName === 'DIV' && part.offsetHeight > 0);
        screen?.animate([{ opacity: 0, transform: from }, { opacity: 1, transform: 'none' }], { duration: 220, easing: 'ease-out' });
    }

    for (const event of ['pointerover', 'focusin']) {
        root.addEventListener(event, ({ target }) => {
            const kind = target.closest('[data-kind]');
            if (kind) show(kind);
        });
    }
    // Pointed at before this script was here.
    const already = root.querySelector('[data-kind]:hover, [data-kind]:focus');
    if (already) show(already);
}
