// "Replace photos" on the admin 360° photos list: which photo point each picked file replaces, by the number in its
// file name, the same rule as php artisan panoramas:import ('p3.jpg' → pn3). Pure, so it can be tested in Node; the
// dialog (panoramas-replace.js) sends the files one by one and follows these rows.

export const CODE_PREFIX = 'pn';

/** The photo point a file is for ('p3.JPG', 'pn3.jpg', 'IMG 3.jpg' → 'pn3'), or null when its name has no number. */
export function codeFromFileName(name) {
    const base = String(name).replace(/\.[^.]*$/, '');
    const match = base.match(/\d+/);
    return match ? `${CODE_PREFIX}${Number(match[0])}` : null;
}

/**
 * One row per picked file: the photo point it replaces and whether it will be sent.
 * `files` are { name, size }; `points` are the photo points { code, name }.
 * Status: 'ready' (will be sent) or 'skipped' (with the reason in `message`).
 */
export function matchFiles(files, points, { maxBytes, tooBig }) {
    const byCode = new Map(points.map((point) => [point.code, point]));
    const taken = new Set();
    return [...files].map((file, index) => {
        const code = codeFromFileName(file.name);
        const point = code ? byCode.get(code) : null;
        const row = { index, file: file.name, code, photo: point?.name ?? null, status: 'ready', message: '' };
        if (!code) return { ...row, status: 'skipped', message: 'No number in the file name, so it matches no photo.' };
        if (!point) return { ...row, status: 'skipped', message: `There is no photo ${code}.` };
        if (taken.has(code)) return { ...row, status: 'skipped', message: `Another file already replaces ${code}.` };
        if (file.size > maxBytes) return { ...row, status: 'skipped', message: tooBig };
        taken.add(code);
        return row;
    });
}

/** The rows still to send. */
export const toSend = (rows) => rows.filter((row) => row.status === 'ready');

/** One row's new status: 'sending', 'replaced' or 'failed' (with the server's message). */
export const withStatus = (rows, index, status, message = '') => rows.map((row) => (row.index === index ? { ...row, status, message } : row));

/** "3 replaced, 1 failed, 2 skipped." (parts that are zero are left out). */
export function summary(rows) {
    const count = (status) => rows.filter((row) => row.status === status).length;
    const parts = [
        [count('replaced'), 'replaced'],
        [count('failed'), 'failed'],
        [count('skipped'), 'skipped'],
    ].filter(([n]) => n > 0);
    return parts.length ? `${parts.map(([n, word]) => `${n} ${word}`).join(', ')}.` : '';
}

/** The error to show for a failed upload, from the server's answer. */
export function failureMessage(status, body) {
    const first = body?.errors?.photo?.[0] ?? body?.message;
    if (status === 422 && first) return first;
    if (status === 413) return 'This photo is too big for the server.';
    if (status === 419) return 'Your session expired. Reload the page and try again.';
    return `The server couldn't save it (error ${status}). Try again.`;
}
