// Import from COR (portal/schedule-import-page): shows the chosen file on the sheet and says at once when it can't be a COR.
// The form is sent the normal way; while the server reads the file, a light goes over the sheet (css/cor-import.css).
const MAX_BYTES = 5 * 1024 * 1024; // RegistrationService::COR_RULES

/** Only what the server would refuse for sure: not a PDF, or too big. */
export const canBeCor = ({ name, type, size }) => (type === 'application/pdf' || /\.pdf$/i.test(name)) && size <= MAX_BYTES;

export const sizeText = (bytes) => (bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`);

export function initCorImport(root) {
    const form = root.querySelector('form');
    const input = form.elements.cor;
    const error = root.querySelector('[data-cor-error]');
    const name = root.querySelector('[data-cor-name]');
    const size = root.querySelector('[data-cor-size]');
    const usualSize = size.textContent;

    const show = () => {
        const file = input.files[0];
        root.dataset.state = file ? 'ready' : 'empty';
        size.textContent = file ? sizeText(file.size) : usualSize;
        // The start of a long name is cut by CSS; the ending stays in sight.
        const end = file?.name.match(/.{0,4}\.[^.]*$/)?.[0] ?? '';
        name.textContent = file ? file.name.slice(0, file.name.length - end.length) : '';
        name.nextSibling?.remove();
        name.after(end);
    };

    input.addEventListener('change', () => {
        const file = input.files[0];
        const wrong = file && !canBeCor(file);
        if (wrong) input.value = '';
        error.textContent = wrong ? input.dataset.words : '';
        input.ariaInvalid = wrong ? 'true' : null;
        show();
    });

    // The field takes a dropped file by itself. A file dropped beside it would open in place of the page.
    const holdsFile = (event) => event.dataTransfer?.types.includes('Files');
    document.addEventListener('dragover', (event) => {
        if (!holdsFile(event)) return;
        root.toggleAttribute('data-over', event.target === input);
        if (event.target !== input) event.preventDefault();
    });
    document.addEventListener('drop', (event) => {
        root.removeAttribute('data-over');
        if (holdsFile(event) && event.target !== input) event.preventDefault();
    });
    document.addEventListener('dragleave', (event) => {
        if (!event.relatedTarget) root.removeAttribute('data-over');
    });

    form.addEventListener('submit', () => {
        if (input.files.length) root.dataset.state = 'reading';
    });
    window.addEventListener('pageshow', (event) => {
        if (event.persisted) show();
    });
    show();
}
