import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { actionHref, counterText, failure, severityTone } from '../../resources/js/assistant-state.js';

const links = { navigate: '/navigate', pages: { help: '/student/help', map: '/navigate', schedule: '/student/schedule' } };

describe('Ask TCC NAV: where the buttons go', () => {
    test('Show route opens the campus map with the room as the destination', () => {
        assert.equal(actionHref({ type: 'route', room: 'r5', label: 'Show route' }, links), '/navigate?to=r5');
    });

    test('a room code is encoded, never pasted into the URL as is', () => {
        assert.equal(actionHref({ type: 'route', room: 'r5&from=p1' }, links), '/navigate?to=r5%26from%3Dp1');
    });

    test('pages map to the portal’s own links; unknown ones draw no button', () => {
        assert.equal(actionHref({ type: 'page', page: 'help' }, links), '/student/help');
        assert.equal(actionHref({ type: 'page', page: 'admin' }, links), null);
        assert.equal(actionHref({ type: 'something' }, links), null);
    });

    test('a call is only ever a tel: link', () => {
        assert.equal(actionHref({ type: 'call', tel: 'tel:+639171234567' }, links), 'tel:+639171234567');
        assert.equal(actionHref({ type: 'call', tel: 'javascript:alert(1)' }, links), null);
    });
});

describe('Ask TCC NAV: when a question fails', () => {
    test('the daily limit has no Try again; the minute limit does', () => {
        assert.deepEqual(failure(429, { message: 'Daily limit.', limit: 'day' }), { message: 'Daily limit.', retry: false });
        assert.equal(failure(429, { message: 'Wait.', limit: 'minute' }).retry, true);
    });

    test('a question that is too long shows the field message', () => {
        assert.deepEqual(failure(422, { errors: { message: ['Keep your question under 500 characters.'] } }), {
            message: 'Keep your question under 500 characters.',
            retry: false,
        });
    });

    test('no connection and a server error can be tried again', () => {
        assert.equal(failure(0, null).retry, true);
        assert.equal(failure(503, { message: 'Ask TCC NAV can’t answer right now.' }).message, 'Ask TCC NAV can’t answer right now.');
    });
});

describe('Ask TCC NAV: small rules', () => {
    test('the counter shows only near the limit', () => {
        assert.equal(counterText(10, 500), '');
        assert.equal(counterText(450, 500), '50 left');
    });

    test('alert colours follow the severity', () => {
        assert.equal(severityTone('emergency'), 'alarm');
        assert.equal(severityTone('warning'), 'secondary');
        assert.equal(severityTone('advisory'), 'primary');
    });
});
