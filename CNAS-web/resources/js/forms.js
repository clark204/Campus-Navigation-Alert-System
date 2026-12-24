// What every form on the site can ask for. desk.js calls it again for the forms it puts on the page.

/** Wires the forms in `root`: data-confirm asks first, data-submit-once is sent only once. */
export function wireForms(root) {
    // Ask before submitting forms that change something important (e.g. the current academic term). Registered before
    // data-submit-once so a cancelled confirm doesn't leave the submit button disabled. The message is read at submit
    // time, so scripts may update it (the alert send form does).
    root.querySelectorAll('form[data-confirm]').forEach((form) => {
        form.addEventListener('submit', (event) => {
            if (!window.confirm(form.dataset.confirm)) {
                event.preventDefault();
                event.stopImmediatePropagation();
            }
        });
    });

    // Block double submits on forms that create something (the server is idempotent too). A button with
    // data-loading-text also shows a spinner ([data-submit-spinner]) and that text ([data-submit-label]) while the
    // request runs (the sign-in button).
    root.querySelectorAll('form[data-submit-once]').forEach((form) => {
        const buttons = form.querySelectorAll('[type="submit"]');
        const setBusy = (busy) => buttons.forEach((button) => {
            button.disabled = busy;
            const label = button.querySelector('[data-submit-label]');
            if (!label || !button.dataset.loadingText) return;
            label.dataset.idleText ??= label.textContent;
            label.textContent = busy ? button.dataset.loadingText : label.dataset.idleText;
            button.querySelector('[data-submit-spinner]')?.toggleAttribute('hidden', !busy);
        });

        form.addEventListener('submit', () => setBusy(true));
        // Coming back with the Back button can restore the page as it was left (busy): make it usable again.
        window.addEventListener('pageshow', (event) => {
            if (event.persisted) setBusy(false);
        });
    });
}
