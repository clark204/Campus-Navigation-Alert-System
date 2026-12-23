import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { aboutText, campusNow, clockText, stateOf, waitText } from '../../resources/js/day-line.js';

const morning = { subject: 'IT 122', from: 420, to: 600 }; // 7:00 to 10:00 AM

describe('the day line on the portal Home', () => {
    test('the time is campus time, whatever the phone says', () => {
        assert.deepEqual(campusNow(new Date('2026-11-15T23:30:00Z')), { date: '2026-11-16', minute: 450 });
        assert.deepEqual(campusNow(new Date('2026-11-16T16:00:00Z')), { date: '2026-11-17', minute: 0 });
    });

    test('clock times, also at noon and midnight', () => {
        assert.deepEqual([0, 425, 720, 815, 1440].map(clockText), ['12:00 AM', '7:05 AM', '12:00 PM', '1:35 PM', '12:00 AM']);
    });

    test('waiting time in hours and minutes', () => {
        assert.deepEqual([1, 59, 60, 95, 120].map(waitText), ['1 min', '59 min', '1 h', '1 h 35 min', '2 h']);
    });

    test('a class is later, then now from its first minute, then done at its last', () => {
        assert.deepEqual([419, 420, 599, 600].map((now) => stateOf(morning, now)), ['later', 'now', 'now', 'done']);
    });

    test('the words follow the class', () => {
        assert.deepEqual([400, 500, 600].map((now) => aboutText(morning, now)), [
            'IT 122 starts in 20 min',
            'IT 122 until 10:00 AM',
            'IT 122 is finished',
        ]);
    });
});
