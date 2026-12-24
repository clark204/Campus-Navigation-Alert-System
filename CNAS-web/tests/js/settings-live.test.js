import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { passwordRules } from '../../resources/js/password-rules.js';
import { springStep } from '../../resources/js/settings-live.js';

describe('portal settings: the password rules', () => {
    it('ticks each rule on its own', () => {
        assert.deepEqual(passwordRules('abc', ''), { length: false, letter: true, number: false, match: false });
        assert.deepEqual(passwordRules('12345678', ''), { length: true, letter: false, number: true, match: false });
        assert.deepEqual(passwordRules('abcd1234', 'abcd1234'), { length: true, letter: true, number: true, match: true });
    });

    it('counts letters of every alphabet, and characters like the server does', () => {
        assert.equal(passwordRules('ñ', '').letter, true);
        assert.equal(passwordRules('😀😀😀😀', '').length, false);
    });

    it('says nothing matches while both are empty', () => assert.equal(passwordRules('', '').match, false));
});

describe('portal settings: the swing of the ID card', () => {
    it('swings past the middle and comes to rest there', () => {
        let state = { value: -16, speed: 0 };
        let highest = 0;
        for (let i = 0; i < 1000; i++) {
            state = springStep(state, 0, { pull: 42, drag: 2.1 }, 0.008);
            highest = Math.max(highest, state.value);
        }
        assert.ok(highest > 5 && highest < 16);
        assert.ok(Math.abs(state.value) < 0.05 && Math.abs(state.speed) < 0.4);
    });
});
