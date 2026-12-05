import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { MOTION_KEY, motionWanted, setMotionWanted } from '../../resources/js/photo-motion.js';

describe('move the phone to look around (photo-motion.js)', () => {
    test('off until turned on, then remembered, and off again', () => {
        const values = new Map();
        const storage = { getItem: (k) => values.get(k) ?? null, setItem: (k, v) => values.set(k, v), removeItem: (k) => values.delete(k) };
        assert.equal(motionWanted(storage), false);
        setMotionWanted(true, storage);
        assert.equal(values.get(MOTION_KEY), '1');
        assert.equal(motionWanted(storage), true);
        setMotionWanted(false, storage);
        assert.equal(motionWanted(storage), false);
    });

    test('blocked or missing storage is never an error', () => {
        const blocked = {
            getItem: () => {
                throw new Error('blocked');
            },
            setItem: () => {
                throw new Error('blocked');
            },
            removeItem: () => {
                throw new Error('blocked');
            },
        };
        assert.equal(motionWanted(blocked), false);
        assert.doesNotThrow(() => setMotionWanted(true, blocked));
        assert.equal(motionWanted(null), false);
        assert.doesNotThrow(() => setMotionWanted(true, null));
    });
});
