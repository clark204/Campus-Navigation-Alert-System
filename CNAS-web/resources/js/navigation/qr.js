// What a scanned QR code says, for /navigate's "Scan QR" (qr-scanner.js). Room and building door codes hold
// <APP_URL>/navigate?from=<place id> (App\Services\PlaceQrCodes); a code may also carry ?to=. A bare place id works
// too. The site's address may differ from the one printed (a code made on localhost), so only the query counts.
// Same rules as the app's Scan QR (CNAS-mobile/src/lib/navigation/places.ts readQr).

/**
 * @param {string} text the decoded QR text
 * @param {(id: string) => boolean} isPlace whether an id is a place on the map
 * @returns {{ from: string|null, to: string|null } | null} null when the code isn't a CNAS place code
 */
export function readPlaceCode(text, isPlace) {
    const value = String(text ?? '').trim();
    let from = null;
    let to = null;
    if (value.includes('?')) {
        const query = value.slice(value.indexOf('?') + 1).split('#')[0];
        for (const pair of query.split('&')) {
            const [key, raw = ''] = pair.split('=');
            let decoded;
            try {
                decoded = decodeURIComponent(raw.replace(/\+/g, ' '));
            } catch {
                continue;
            }
            if (key === 'from') from = decoded;
            if (key === 'to') to = decoded;
        }
    } else if (/^[\w-]+$/.test(value)) {
        from = value;
    }
    from = from && isPlace(from) ? from : null;
    to = to && isPlace(to) ? to : null;
    return from || to ? { from, to } : null;
}
