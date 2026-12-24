// Replacing photos on the admin 360° photos list (the rules are in panorama-replace.js):
// - "Replace photo" under the open photo picks one file and sends its form straight away;
// - "Replace photos" opens a dialog: pick many files, see which photo each replaces (p3.jpg → pn3), then they are sent
//   one by one, each with its own result, and "Done" shows the list again.
// Positions, north, names, links and visibility are kept by the server.
import { failureMessage, matchFiles, summary, toSend, withStatus } from './panorama-replace.js';

const STATUS_TEXT = { ready: 'Ready', sending: 'Replacing…', replaced: 'Replaced', failed: 'Failed', skipped: 'Skipped' };
const STATUS_CLASS = {
    ready: 'text-text-muted',
    sending: 'text-primary',
    replaced: 'text-emerald-700',
    failed: 'text-red-700',
    skipped: 'text-amber-800',
};

const csrf = () => document.querySelector('meta[name="csrf-token"]')?.content ?? '';

// The open photo's own "Replace photo": the file picker is inside a label; picking a file sends the form.
function initReplaceOne(root, { maxBytes, tooBig }) {
    root.querySelectorAll('form[data-replace-one]').forEach((form) => {
        const input = form.querySelector('input[type="file"]');
        const label = form.querySelector('[data-replace-label]');
        input.addEventListener('change', () => {
            if (!input.files.length) return;
            // Bigger than post_max_size, it would end on an error page.
            if (input.files[0].size > maxBytes) {
                form.closest('[data-bar]').querySelector('[data-unsaved]').textContent = tooBig;
                input.value = '';
                return;
            }
            label.textContent = 'Replacing…';
            form.setAttribute('aria-busy', 'true');
            form.submit();
        });
    });
}

export function initPanoramasReplace(modal) {
    const input = modal.querySelector('[data-replace-files]');
    const list = modal.querySelector('[data-replace-rows]');
    const note = modal.querySelector('[data-replace-summary]');
    const start = modal.querySelector('[data-replace-start]');
    const trigger = document.querySelector('[data-open-replace]');
    const points = JSON.parse(modal.dataset.points);
    const limits = { maxBytes: Number(modal.dataset.maxBytes), tooBig: modal.dataset.tooBig };
    initReplaceOne(document, limits);
    const urlFor = (code) => modal.dataset.replaceUrl.replace('__CODE__', encodeURIComponent(code));

    let rows = [];
    let files = [];
    let sending = false;
    let finished = false;

    const render = () => {
        list.replaceChildren(
            ...rows.map((row) => {
                const item = document.createElement('li');
                item.className = 'flex items-start justify-between gap-3 py-2';
                const what = document.createElement('div');
                what.className = 'min-w-0';
                const file = document.createElement('p');
                file.className = 'truncate text-sm font-semibold';
                file.textContent = row.file;
                const target = document.createElement('p');
                target.className = 'text-xs text-text-muted';
                target.textContent = row.photo ? `Replaces ${row.photo} (${row.code})` : row.message;
                what.append(file, target);
                if (row.photo && row.message) {
                    const why = document.createElement('p');
                    why.className = 'text-xs text-red-700';
                    why.textContent = row.message;
                    what.append(why);
                }
                const status = document.createElement('span');
                status.className = `shrink-0 text-xs font-semibold ${STATUS_CLASS[row.status]}`;
                status.textContent = STATUS_TEXT[row.status];
                item.append(what, status);
                return item;
            }),
        );
        list.hidden = rows.length === 0;
        const count = toSend(rows).length;
        start.disabled = sending || (!finished && count === 0);
        start.textContent = finished ? 'Done' : sending ? 'Replacing…' : count === 1 ? 'Replace 1 photo' : `Replace ${count} photos`;
        note.textContent = finished || sending ? summary(rows) : '';
        input.disabled = sending || finished;
    };

    const open = () => {
        rows = [];
        files = [];
        finished = false;
        input.value = '';
        modal.hidden = false;
        document.documentElement.classList.add('overflow-hidden');
        render();
        input.focus();
    };
    const close = () => {
        if (sending) return;
        if (finished) {
            window.location.reload();
            return;
        }
        modal.hidden = true;
        document.documentElement.classList.remove('overflow-hidden');
        trigger?.focus();
    };

    const send = async (row) => {
        const body = new FormData();
        body.append('photo', files[row.index]);
        try {
            const response = await fetch(urlFor(row.code), {
                method: 'POST',
                headers: { Accept: 'application/json', 'X-CSRF-TOKEN': csrf() },
                body,
            });
            if (response.ok) return ['replaced', ''];
            const answer = await response.json().catch(() => null);
            return ['failed', failureMessage(response.status, answer)];
        } catch {
            return ['failed', 'No connection to the server. Check the connection and try again.'];
        }
    };

    trigger?.addEventListener('click', open);
    modal.querySelectorAll('[data-replace-close]').forEach((button) => button.addEventListener('click', close));
    modal.addEventListener('click', (event) => {
        if (event.target === modal) close();
    });
    modal.addEventListener('keydown', (event) => {
        if (event.key === 'Escape') {
            event.preventDefault();
            close();
        }
    });

    input.addEventListener('change', () => {
        files = [...input.files];
        rows = matchFiles(files, points, limits);
        render();
    });

    start.addEventListener('click', async () => {
        if (finished) {
            window.location.reload();
            return;
        }
        sending = true;
        render();
        for (const row of toSend(rows)) {
            rows = withStatus(rows, row.index, 'sending');
            render();
            const [status, message] = await send(row);
            rows = withStatus(rows, row.index, status, message);
            render();
        }
        sending = false;
        finished = true;
        render();
        start.focus();
    });
}
