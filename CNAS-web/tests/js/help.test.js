import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { leftText, noteWords, problemsOf, whyNotSent } from '../../resources/js/help.js';

const limits = { min: 10, max: 2000 };

describe('help & contact: what can be sent', () => {
    it('needs a topic and a message', () => {
        assert.deepEqual(problemsOf({ topic: undefined, message: '' }, limits), { topic: 'topic.required', message: 'message.required' });
        assert.deepEqual(problemsOf({ topic: 'map', message: 'ComLab 3 is in the wrong place.' }, limits), {});
    });

    it('counts like the server: without the spaces around it, and whole characters', () => {
        assert.deepEqual(problemsOf({ topic: 'map', message: '   too short   ' }, limits), { message: 'message.min' });
        assert.deepEqual(problemsOf({ topic: 'map', message: '     \n ' }, limits), { message: 'message.required' });
        assert.deepEqual(problemsOf({ topic: 'map', message: '😀'.repeat(9) }, limits), { message: 'message.min' });
        assert.deepEqual(problemsOf({ topic: 'map', message: '😀'.repeat(10) }, limits), {});
        assert.deepEqual(problemsOf({ topic: 'map', message: 'a'.repeat(2001) }, limits), { message: 'message.max' });
    });
});

describe('help & contact: the note and the words around it', () => {
    it('shows the start of the message on one line', () => {
        assert.equal(noteWords('  Hello\n\n  there '), 'Hello there');
        assert.equal(noteWords('a'.repeat(300)), `${'a'.repeat(160)}…`);
    });

    it('says how much is left only near the limit', () => {
        assert.equal(leftText(1799, 2000), '');
        assert.equal(leftText(1880, 2000), '120 left');
    });

    it('says why it was not sent', () => {
        assert.match(whyNotSent(0), /internet/);
        assert.match(whyNotSent(429), /10 minutes/);
        assert.match(whyNotSent(419), /signed out/);
        assert.match(whyNotSent(500), /Try again/);
    });
});
