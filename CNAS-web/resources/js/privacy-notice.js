// The data privacy notice on the first registration step (pages/register-page): ticking "I have read…" or clicking its
// link opens it in a <dialog>, and "I agree" ticks the box. Closing it any other way leaves the box as it was.

/** An alert closes the notice when it is new or changed, not on every poll of one that was already there. */
export const closesNotice = (alert, versionAtOpening) => alert?.status === 'active' && alert.version !== versionAtOpening;

export function setUpPrivacyNotice(dialog, form) {
    const box = form.elements.consent;
    let agreed = box.checked;
    let alertVersion;

    const open = (event) => {
        event.preventDefault();
        dialog.returnValue = '';
        alertVersion = window.cnasAlert?.version;
        dialog.showModal();
    };
    box.addEventListener('click', (event) => {
        if (box.checked && !agreed) open(event);
    });
    const link = form.querySelector('[data-privacy-open]');
    link.setAttribute('aria-haspopup', 'dialog');
    link.addEventListener('click', open);

    dialog.addEventListener('close', () => {
        if (dialog.returnValue !== 'agree') return;
        agreed = true;
        box.checked = true;
    });
    // A click on the dimmed page closes it, also where the browser doesn't know closedby="any".
    dialog.addEventListener('click', (event) => event.target === dialog && dialog.close());
    // An emergency alert always wins: the notice would cover it.
    window.addEventListener('cnas:alert', (event) => closesNotice(event.detail, alertVersion) && dialog.close());
}
