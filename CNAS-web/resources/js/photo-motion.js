// "Move your phone to look around" in the 360° viewer (panorama-viewer.js, the Gyroscope plugin): off until the person
// turns it on, then remembered on this device, so the next photo (and the next visit) opens with it on. Only the
// button changes this: a finger drag turns the motion off for now but keeps the choice. No DOM here, so it can be
// tested in Node.
export const MOTION_KEY = 'cnas:photo-motion';

const localStore = () => {
    try {
        return globalThis.localStorage ?? null;
    } catch {
        return null;
    }
};

/** Whether this device turned on looking around by moving the phone. */
export function motionWanted(storage = localStore()) {
    try {
        return storage?.getItem(MOTION_KEY) === '1';
    } catch {
        return false;
    }
}

export function setMotionWanted(on, storage = localStore()) {
    try {
        if (on) storage?.setItem(MOTION_KEY, '1');
        else storage?.removeItem(MOTION_KEY);
    } catch {
        // Storage blocked: the motion is just not remembered.
    }
}
