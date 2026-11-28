import { turnDelta } from './geo.js';

/*
 * "What's in front of me": the building ahead of the person, which side the destination is on, and whether they face
 * the wrong way. Shared by /navigate and the app (DOM-free, tests/js/navigation-shared.test.js).
 */

// A building is in front when its middle is within this many degrees of the heading, or the heading's line hits it.
export const AHEAD_CONE_DEG = 30;
// ... and some part of it is this close.
export const AHEAD_MAX_METERS = 80;
// "I'm facing…": a tap this close to a building (and not on another) picks it.
export const TAP_BUILDING_METERS = 8;
// Facing more than this far from the way the route goes is the wrong way ("Turn around"); back within
// TURNED_BACK_DEG clears it, so a heading wobbling around the limit doesn't flash the warning.
export const TURN_AROUND_DEG = 135;
export const TURNED_BACK_DEG = 90;
// "Face the Library, then walk straight 40 meters" shows on the card for this many meters of the stretch.
export const FACE_SHOW_METERS = 15;
// Under this many degrees off the heading is "ahead"; over 180 minus it is "behind".
const AHEAD_DEG = 45;

const KINDS = new Set(['building', 'facility']);
const RAD = Math.PI / 180;
const METERS_PER_DEGREE = 111320;

/*
 * The name students know: the landmark name ("the Library"), else the building's name. Never its code ("b7"): a
 * building with neither is not mentioned at all (null).
 */
export function buildingName(feature, landmarks = {}) {
    const id = feature.properties.id;
    const name = (landmarks.buildings?.[id] ?? feature.properties.name ?? '').trim();
    return name && name !== id ? name : null;
}

// "the Library" -> "Library", for labels and chips ("In front of you: Library").
export function plainName(name) {
    const plain = name.replace(/^the\s+/i, '');
    return plain.charAt(0).toUpperCase() + plain.slice(1);
}

// [lng, lat] -> meters east and north of `origin` (flat, fine at campus scale).
function localFrom(origin) {
    const k = Math.cos(origin[1] * RAD) * METERS_PER_DEGREE;
    return ([lng, lat]) => [(lng - origin[0]) * k, (lat - origin[1]) * METERS_PER_DEGREE];
}

const bearingOf = ([x, y]) => (Math.atan2(x, y) / RAD + 360) % 360;

function insideRing([px, py], ring) {
    let inside = false;
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
        const [xi, yi] = ring[i];
        const [xj, yj] = ring[j];
        if (yi > py !== yj > py && px < ((xj - xi) * (py - yi)) / (yj - yi) + xi) inside = !inside;
    }
    return inside;
}

// Distance from the origin (the person) to the ring's edge, in local meters.
function distanceToRing(ring, [px, py] = [0, 0]) {
    let best = Infinity;
    for (let i = 1; i < ring.length; i++) {
        const [ax, ay] = ring[i - 1];
        const [bx, by] = ring[i];
        const [dx, dy] = [bx - ax, by - ay];
        const len2 = dx * dx + dy * dy;
        const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / len2));
        best = Math.min(best, Math.hypot(ax + dx * t - px, ay + dy * t - py));
    }
    return best;
}

// Where the line from the origin along `bearing` first meets the ring, in meters, or null.
function rayHit(ring, bearing) {
    const [ux, uy] = [Math.sin(bearing * RAD), Math.cos(bearing * RAD)];
    let best = null;
    for (let i = 1; i < ring.length; i++) {
        const [ax, ay] = ring[i - 1];
        const [bx, by] = ring[i];
        const [ex, ey] = [bx - ax, by - ay];
        const denominator = ux * ey - uy * ex;
        if (Math.abs(denominator) < 1e-12) continue;
        const along = (ax * ey - ay * ex) / denominator;
        const onEdge = (ax * uy - ay * ux) / denominator;
        if (along >= 0 && onEdge >= 0 && onEdge <= 1 && (best === null || along < best)) best = along;
    }
    return best;
}

const ringCenter = (ring) => {
    const corners = ring.length > 1 && ring[0][0] === ring.at(-1)[0] && ring[0][1] === ring.at(-1)[1] ? ring.slice(0, -1) : ring;
    return [corners.reduce((sum, [lng]) => sum + lng, 0) / corners.length, corners.reduce((sum, [, lat]) => sum + lat, 0) / corners.length];
};

/*
 * The campus buildings that can be named (buildings and facilities with a name students know), for the questions
 * below. Each: { id, name ("the Library"), label ("Library"), ring ([lng, lat][]), center ([lng, lat]) }.
 */
export function namedBuildings(buildings, landmarks = {}) {
    return (buildings?.features ?? [])
        .filter((feature) => KINDS.has(feature.properties.type) && feature.geometry?.type === 'Polygon')
        .map((feature) => {
            const name = buildingName(feature, landmarks);
            if (!name) return null;
            const ring = feature.geometry.coordinates[0];
            return { id: feature.properties.id, name, label: plainName(name), ring, center: ringCenter(ring) };
        })
        .filter(Boolean);
}

/*
 * The building in front of someone at `position` facing `heading`: the nearest one whose middle is within `cone`
 * degrees of the heading (or that the heading's line runs into), with some part of it within `maxMeters`. The
 * building they stand in doesn't count. Returns { ...building, distance } or null.
 */
export function buildingInFront(list, position, heading, { cone = AHEAD_CONE_DEG, maxMeters = AHEAD_MAX_METERS, exclude = null } = {}) {
    if (heading === null || heading === undefined || !position) return null;
    const local = localFrom(position);
    let best = null;
    for (const building of list) {
        if (building.id === exclude) continue;
        const ring = building.ring.map(local);
        if (insideRing([0, 0], ring)) continue;
        const distance = distanceToRing(ring);
        if (distance > maxMeters) continue;
        const middle = Math.abs(turnDelta(heading, bearingOf(local(building.center))));
        const hit = middle <= cone ? distance : rayHit(ring, heading);
        if (hit === null || hit > maxMeters) continue;
        if (!best || distance < best.distance) best = { ...building, distance };
    }
    return best;
}

// The building a tap at `coord` picked ("I'm facing…"): the one under the finger, else the nearest within
// `toleranceMeters`, or null.
export function buildingAt(list, coord, { toleranceMeters = TAP_BUILDING_METERS } = {}) {
    const local = localFrom(coord);
    let best = null;
    for (const building of list) {
        const ring = building.ring.map(local);
        const distance = insideRing([0, 0], ring) ? 0 : distanceToRing(ring);
        if (distance <= toleranceMeters && (!best || distance < best.distance)) best = { ...building, distance };
    }
    return best;
}

// Bearing (0..360) from `from` to `to`, both [lng, lat].
export const bearingBetween = (from, to) => bearingOf(localFrom(from)(to));

// Where something at compass bearing `bearing` is for someone facing `heading`: 'ahead' | 'right' | 'left' | 'behind'.
export function sideFor(heading, bearing) {
    const delta = turnDelta(heading, bearing);
    if (Math.abs(delta) < AHEAD_DEG) return 'ahead';
    if (Math.abs(delta) > 180 - AHEAD_DEG) return 'behind';
    return delta > 0 ? 'right' : 'left';
}

// "Your destination is on your left" (`stairs`: the leg ends at the stairs, "The stairs are on your left").
export function directionText(side, { stairs = false } = {}) {
    const subject = stairs ? 'The stairs are' : 'Your destination is';
    return { ahead: `${subject} ahead`, left: `${subject} on your left`, right: `${subject} on your right`, behind: `${subject} behind you` }[side];
}

/*
 * Facing the wrong way: update(delta) with the angle between the heading and the way the route goes (null when the
 * heading is unknown). Returns { turnAround, started }: started is true on the update that raises the warning.
 */
export function createFacingCheck({ turnAroundDeg = TURN_AROUND_DEG, clearDeg = TURNED_BACK_DEG } = {}) {
    let turnAround = false;
    return {
        update(delta) {
            if (delta === null || delta === undefined) {
                turnAround = false;
                return { turnAround, started: false };
            }
            const angle = Math.abs(delta);
            if (!turnAround && angle > turnAroundDeg) {
                turnAround = true;
                return { turnAround, started: true };
            }
            if (turnAround && angle < clearDeg) turnAround = false;
            return { turnAround, started: false };
        },
        get turnAround() {
            return turnAround;
        },
        reset() {
            turnAround = false;
        },
    };
}

// Spoken distances: "4 meters", "40 meters" (to the nearest 5 from 10 m).
export function roundMeters(m) {
    const value = m < 10 ? Math.max(1, Math.round(m)) : Math.round(m / 5) * 5;
    return `${value} ${value === 1 ? 'meter' : 'meters'}`;
}

export const faceText = (name, meters) => `Face ${name}, then walk straight ${roundMeters(meters)}`;

/*
 * The "Face …" line of the stretch the person is on: the last start or turn passed that names a building ahead, while
 * they are within FACE_SHOW_METERS of its start (and before the next step). Null otherwise.
 */
export function stretchFace(maneuvers, progress) {
    for (let i = maneuvers.length - 1; i >= 0; i--) {
        const m = maneuvers[i];
        if (m.along > progress + 0.5) continue;
        if (m.type !== 'depart' && m.type !== 'turn') return null;
        if (!m.face) return null;
        const start = m.face.from ?? m.along;
        return progress - start <= FACE_SHOW_METERS ? m.face.text : null;
    }
    return null;
}
