// The rules of the walk behind sign in and registration, without the drawing (index.js): where the student goes, stops and what the
// message says. Lengths are in meters.
import { distanceText } from '../landing/campus-data.js';

// The walk stops once on the way, about halfway.
const STOP_AT = 0.5;
// Shorter walks are over too soon to stop on.
export const MIN_WALK = 45;

// How far along the walk each point is.
export function measure(points) {
    let total = 0;
    return points.map((p, i) => (total += i ? Math.hypot(p[0] - points[i - 1][0], p[1] - points[i - 1][1]) : 0));
}

export function pointAt(points, along, distance) {
    if (distance <= 0) return points[0];
    const i = along.findIndex((d) => d >= distance);
    if (i < 1) return points.at(-1);
    const [a, b] = [points[i - 1], points[i]];
    const t = (distance - along[i - 1]) / (along[i] - along[i - 1] || 1);
    return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
}

// What happens on one trip, in order: { say: [title, detail], ms } while standing, { to: meters } while walking.
export function tripStages(roomName, meters) {
    const stop = meters * STOP_AT;
    return [
        { say: ['Going to', roomName], ms: 1900 },
        { to: stop },
        { say: ['Continue walking', `${distanceText(meters - stop)} to ${roomName}`], ms: 2600 },
        { to: meters },
        { say: ['You have arrived', roomName], ms: 2600 },
    ];
}

// Any room far enough from `from`, but not the last few visited; null when there is none.
export function nextRoom(rooms, from, visited, walkBetween, random = Math.random) {
    const far = rooms
        .filter((room) => room !== from)
        .map((room) => ({ room, points: walkBetween(from, room) }))
        .filter(({ points }) => points && measure(points).at(-1) >= MIN_WALK);
    const fresh = far.filter(({ room }) => !visited.includes(room));
    const choices = fresh.length ? fresh : far;
    return choices[Math.floor(random() * choices.length)] ?? null;
}
