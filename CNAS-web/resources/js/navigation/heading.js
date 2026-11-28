import { turnDelta } from './geo.js';

/*
 * Which way the person faces, best source first (docs/navigation.md "Heading"):
 *   1. 'compass'  the phone's compass, only when it has one and says it is accurate (smoothed here)
 *   2. 'gps'      the direction of walking (gps.js: the phone's GPS course, or the last few meters moved)
 *   3. 'manual'   "I'm facing…": the person tapped the building in front of them. Kept until a newer walking
 *                 direction (or the compass) arrives, so it beats the start heading below.
 *   4. the start heading: out of the door at the start point (tracker.js startFacing), source 'door'
 * The test phone has no compass, so 2 to 4 must do the whole job without one.
 */

// How much of each new compass reading the smoothed value takes (the rest is the old value): low = steady, slow.
export const COMPASS_SMOOTHING = 0.2;
// Without a new reading for this long the compass counts as gone (the web gets readings many times a second). The app
// passes Infinity: Android only sends a reading when the heading changes by about 2°, so a phone held still is silent.
export const COMPASS_KEEP_MS = 3000;
// Debug panel: which sources may be used ('auto' = all, in the order above; 'none' = heading always unknown).
export const HEADING_FORCES = ['auto', 'compass', 'gps', 'manual', 'door', 'none'];

const RAD = Math.PI / 180;
export const UNKNOWN_HEADING = Object.freeze({ value: null, source: 'unknown' });

/*
 * Smooths compass readings. The average is taken over the direction's unit vector, so 359° and 1° give 0°, not 180°.
 *   push(degrees, { accurate, t }): one reading; `accurate` false (badly calibrated) makes the compass unusable until
 *     an accurate one comes.
 *   value(t): the smoothed heading (0..360), or null when there is none, it is inaccurate, or it went quiet.
 */
export function createCompass({ smoothing = COMPASS_SMOOTHING, keepMs = COMPASS_KEEP_MS } = {}) {
    let x = null;
    let y = null;
    let at = -Infinity;
    let accurate = false;
    let readings = 0;

    return {
        push(degrees, { accurate: good = true, t = Date.now() } = {}) {
            if (!Number.isFinite(degrees)) return;
            readings++;
            at = t;
            accurate = good;
            if (!good) return;
            const [nx, ny] = [Math.sin(degrees * RAD), Math.cos(degrees * RAD)];
            if (x === null) [x, y] = [nx, ny];
            else [x, y] = [x + (nx - x) * smoothing, y + (ny - y) * smoothing];
        },
        value(t = Date.now()) {
            if (x === null || !accurate || t - at > keepMs || (x === 0 && y === 0)) return null;
            return (Math.atan2(x, y) / RAD + 360) % 360;
        },
        // For the debug panel: 'none' (never a reading), 'inaccurate', 'quiet' or 'ok'.
        status(t = Date.now()) {
            if (!readings) return 'none';
            if (t - at > keepMs) return 'quiet';
            return accurate ? 'ok' : 'inaccurate';
        },
        get readings() {
            return readings;
        },
        reset() {
            x = y = null;
            at = -Infinity;
            accurate = false;
            readings = 0;
        },
    };
}

/*
 * The heading a navigation session uses. Kept by the page (or the app's session) across reroutes; the tracker passed to
 * resolve() is the current one.
 *   compass:            createCompass()
 *   setManual(degrees): "I'm facing…"
 *   force:              one of HEADING_FORCES (debug)
 *   resolve(tracker, t) -> { value, source: 'compass' | 'gps' | 'manual' | 'door' | ... | 'unknown' }
 */
export function createHeading({ compass = createCompass() } = {}) {
    let manual = null; // { value, at }
    const state = {
        compass,
        force: 'auto',
        setManual(value, t = Date.now()) {
            manual = { value: ((value % 360) + 360) % 360, at: t };
        },
        clearManual() {
            manual = null;
        },
        get manual() {
            return manual;
        },
        resolve(tracker, t = Date.now()) {
            const allow = (source) => state.force === 'auto' || state.force === source;
            if (state.force === 'none') return UNKNOWN_HEADING;
            const fromCompass = compass.value(t);
            if (fromCompass !== null && allow('compass')) return { value: fromCompass, source: 'compass' };
            const walking = tracker?.filter.heading ?? UNKNOWN_HEADING;
            // A walking direction measured after the tap is newer news than the tap.
            const walkingIsNewer = walking.value !== null && (!manual || (walking.at ?? Infinity) > manual.at);
            if (walkingIsNewer && allow('gps')) return walking;
            if (manual && allow('manual')) return { value: manual.value, source: 'manual' };
            if (walking.value !== null && state.force === 'gps') return walking;
            const start = tracker?.startFacing ?? null;
            if (start && allow(start.source === 'door' ? 'door' : start.source)) return start;
            return UNKNOWN_HEADING;
        },
    };
    return state;
}

/*
 * The map's bearing (degrees clockwise from north at the top) eased toward `target` along the shorter way round, so
 * 350° → 10° turns 20°, not 340°. Returns an unwrapped value (it may leave 0..360) so animations never spin.
 */
export const shortestBearing = (current, target) => current + turnDelta(current, target);

// Compass heading from a browser deviceorientation event (alpha/beta/gamma in degrees, absolute). iOS gives it
// directly as webkitCompassHeading. "Forward" is where the top of the phone points when it is held flat, and where the
// back camera looks when it is held upright; in between both point forward, so their level parts are added. (The W3C
// example formula uses the camera alone, which is undefined with the phone flat.) `screenAngle` is
// screen.orientation.angle (the phone turned sideways).
export function headingFromOrientation({ alpha, beta, gamma, webkitCompassHeading = null }, screenAngle = 0) {
    if (Number.isFinite(webkitCompassHeading) && webkitCompassHeading >= 0) return (webkitCompassHeading + screenAngle + 360) % 360;
    if (![alpha, beta, gamma].every(Number.isFinite)) return null;
    const [a, b, g] = [alpha * RAD, beta * RAD, gamma * RAD];
    const [cA, sA, cB, sB, cG, sG] = [Math.cos(a), Math.sin(a), Math.cos(b), Math.sin(b), Math.cos(g), Math.sin(g)];
    // East and north parts of the phone's top edge, plus those of the direction the back camera looks.
    const east = -cB * sA + (-cA * sG - sA * sB * cG);
    const north = cA * cB + (-sA * sG + cA * sB * cG);
    if (Math.abs(east) < 1e-9 && Math.abs(north) < 1e-9) return null;
    return (Math.atan2(east, north) / RAD + screenAngle + 720) % 360;
}
