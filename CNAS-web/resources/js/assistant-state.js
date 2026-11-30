// "Ask TCC NAV": the rules of the panel that don't touch the page (tests/js/assistant.test.js).

/** Show the character counter once a question gets this close to the limit. */
export const COUNTER_FROM = 100;

/**
 * Where a button under a reply goes. `links` = {navigate, pages: {help, map, schedule, settings}} from the panel's
 * data attributes. Null for anything unknown (the button is then not drawn).
 */
export function actionHref(action, links) {
    switch (action?.type) {
        case 'route':
            return typeof action.room === 'string' && action.room !== '' ? `${links.navigate}?to=${encodeURIComponent(action.room)}` : null;
        case 'page':
            return links.pages?.[action.page] ?? null;
        case 'call':
            return typeof action.tel === 'string' && action.tel.startsWith('tel:') ? action.tel : null;
        default:
            return null;
    }
}

/**
 * What to show when a question fails: the server's own words when it sent some (rate limit, too long, gateway down),
 * and whether "Try again" makes sense (not after the daily limit or a question that is too long).
 */
export function failure(status, body) {
    const message = typeof body?.message === 'string' && body.message !== '' ? body.message : null;

    if (status === 0) return { message: 'Can’t reach TCC NAV. Check your internet connection and try again.', retry: true };
    if (status === 422) return { message: body?.errors?.message?.[0] ?? message ?? 'Check your question and try again.', retry: false };
    if (status === 429) return { message: message ?? 'You’re asking quickly. Wait a minute, then try again.', retry: body?.limit !== 'day' };
    if (status === 419 || status === 401) return { message: 'Your session ended. Reload the page and sign in again.', retry: false };
    return { message: message ?? 'Ask TCC NAV can’t answer right now. Please try again in a moment, or use Help & contact.', retry: true };
}

/** "37 left" near the limit, nothing before. */
export function counterText(length, max) {
    const left = max - length;
    return left <= COUNTER_FROM ? `${left} left` : '';
}

/** The severity's colour on the alert card: red for emergencies, gold for warnings, maroon for advisories. */
export function severityTone(severity) {
    return { emergency: 'alarm', warning: 'secondary', advisory: 'primary' }[severity] ?? 'primary';
}
