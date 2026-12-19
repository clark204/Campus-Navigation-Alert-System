// The moving background of sign in and registration (partials/campus-walk): a student walks on the campus map from room to room,
// stops halfway, reads "Continue walking" and goes on. The campus, rooms and paths come from GET /api/map, as on
// /navigate. If the map can't load, the plain maroon background stays.
import { loadMapData } from '../map-data.js';
import { campusFrom } from '../landing/campus-data.js';
import { createStudent } from './student.js';
import { measure, nextRoom, pointAt, tripStages } from './walk.js';

const WIDE = matchMedia('(min-width: 64rem)'); // Tailwind's lg: the sign in card moves to the right
const ROTATION = (130 * Math.PI) / 180; // the campus lies wide, with the gates in front
const TILT = 0.72;
const SPEED = 0.82; // student heights per second
const STRIDE = 0.8; // student heights per full step
const BRAKE = 0.35; // seconds to speed up or slow down
const CAMERA_SECONDS = 0.6;
const MIN_MAP_HEIGHT = 240;
const FIRST_ROOM = 'ComLab 4';

const SVG = 'http://www.w3.org/2000/svg';
const shape = (tag, attributes, text = '') => {
    const el = document.createElementNS(SVG, tag);
    for (const [name, value] of Object.entries(attributes)) el.setAttribute(name, value);
    el.textContent = text;
    return el;
};

const [cos, sin] = [Math.cos(ROTATION), Math.sin(ROTATION)];
const lay = ([x, y]) => [x * cos - y * sin, -(x * sin + y * cos) * TILT];
const path = (points) => points.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(2)} ${y.toFixed(2)}`).join('');
const clamp = (value, low, high) => Math.max(low, Math.min(high, value));

export function initCampusWalk(root) {
    return loadMapData(root.dataset.mapUrl)
        .then((data) => start(root, campusFrom(data)))
        .catch((error) => console.error('Campus map failed to load', error));
}

function drawMap(svg, campus) {
    const ground = campus.ground.map(lay);
    const [xs, ys] = [0, 1].map((axis) => ground.map((p) => p[axis]));
    const box = { x: Math.min(...xs) - 4, y: Math.min(...ys) - 4 };
    Object.assign(box, { w: Math.max(...xs) + 4 - box.x, h: Math.max(...ys) + 6 - box.y });
    svg.setAttribute('viewBox', `${box.x} ${box.y} ${box.w} ${box.h}`);

    const area = (kind, ring) => shape('path', { class: `walk-${kind}`, d: `${path(ring)}Z` });
    const layers = [
        area('ground', ground),
        ...campus.areas.map((a) => area(a.type === 'evacuation' ? 'lawn' : 'court', a.ring.map(lay))),
        ...campus.walkways.map((w) => shape('path', { class: 'walk-way', d: path(w.line.map(lay)) })),
        ...campus.blocks.flatMap((b) => {
            const ring = b.ring.map(lay);
            const up = 1.2 + b.floors * 0.9;
            return [area('wall', ring), area('roof', ring.map(([x, y]) => [x, y - up]))];
        }),
    ];
    const route = ['walk-route-done', 'walk-route'].map((name) => shape('path', { class: name, pathLength: 1 }));
    svg.replaceChildren(...layers, ...route);
    return { box, route };
}

function start(root, campus) {
    const $ = (name) => root.querySelector(`[data-walk-${name}]`);
    const section = root.parentElement;
    const [world, student, message, pin, pause] = ['world', 'student', 'message', 'pin', 'pause'].map($);
    const [words, card] = ['words', 'card'].map((name) => section.querySelector(`[data-walk-${name}]`));
    const { box, route } = drawMap($('map'), campus);
    const walker = createStudent(student.querySelector('svg'));
    const still = matchMedia('(prefers-reduced-motion: reduce)');

    const rooms = campus.places.filter((place) => place.floor === 1);
    const walkBetween = (from, to) => campus.walkBetween(from, to)?.map(lay) ?? null;
    let here = campus.gate;
    const visited = [];
    const first = rooms.find((room) => room.name === FIRST_ROOM);

    let trip = null;
    let view = null;
    let height = 0;
    let [strides, pace, facing] = [0, 0, 1];

    function newTrip() {
        const points = !trip && first ? walkBetween(here, first) : null;
        const next = points ? { room: first, points } : nextRoom(rooms, here, visited, walkBetween);
        if (!next) return false;
        const along = measure(next.points);
        trip = { ...next, along, total: along.at(-1), done: 0, stage: 0, waited: 0 };
        trip.stages = tripStages(next.room.name, trip.total);
        for (const line of route) line.setAttribute('d', path(next.points));
        say(trip.stages[0].say);
        return true;
    }

    function say(words) {
        message.classList.toggle('on', Boolean(words));
        if (words) message.replaceChildren(...words.map((text, i) => Object.assign(document.createElement(i ? 'span' : 'strong'), { textContent: text })));
    }

    // The free part of the background: left of the card and under the words, or above the card on phones.
    function measurePlace() {
        const s = section.getBoundingClientRect();
        const c = card.getBoundingClientRect();
        if (WIDE.matches) {
            const top = words.getBoundingClientRect().bottom - s.top + 16;
            // On a long page the map stays on the first screen.
            const bottom = Math.min(s.height, innerHeight - section.offsetTop);
            const place = { x: 28, y: top, w: c.left - s.left - 60, h: Math.max(bottom - top - 28, MIN_MAP_HEIGHT) };
            const k = Math.min(place.w / box.w, place.h / box.h);
            view = { k, follow: false, x: place.x + (place.w - box.w * k) / 2, y: place.y + (place.h - box.h * k) / 2, width: c.left - s.left };
        } else {
            view = { k: 3.4, follow: true, x: view?.x, y: view?.y, width: s.width, foot: c.top - s.top - 30 };
        }
        $('map').style.width = `${box.w * view.k}px`;
        // Beside a wide card the map is small, so the student is too.
        student.style.setProperty('--size', String(view.follow ? 1 : clamp(view.k / 3.2, 0.6, 1)));
        height = student.offsetHeight;
    }

    const spot = (p) => [(p[0] - box.x) * view.k, (p[1] - box.y) * view.k];

    function place(dt) {
        const [x, y] = spot(pointAt(trip.points, trip.along, trip.done));
        if (view.follow) {
            const goal = [view.width / 2 - x, view.foot - y];
            const part = view.x === undefined || still.matches ? 1 : 1 - Math.exp(-dt / CAMERA_SECONDS);
            view.x = (view.x ?? goal[0]) + (goal[0] - (view.x ?? goal[0])) * part;
            view.y = (view.y ?? goal[1]) + (goal[1] - (view.y ?? goal[1])) * part;
        }
        world.style.transform = `translate(${view.x}px, ${view.y}px)`;
        student.style.transform = `translate(${x}px, ${y}px)`;
        const half = message.offsetWidth / 2;
        const left = clamp(x + view.x, half + 12, view.width - half - 12) - view.x;
        message.style.transform = `translate(${left - half}px, ${y - height - message.offsetHeight - 12}px)`;
        message.style.setProperty('--point', `${clamp(x - left + half, 16, half * 2 - 16)}px`);
        pin.style.transform = `translate(${spot(trip.points.at(-1)).map((n) => `${n}px`).join(', ')})`;
        pin.classList.toggle('on', (trip.total - trip.done) * view.k > 20); // gone once the student stands on it
        const part = trip.done / trip.total;
        route[1].style.strokeDasharray = `0 ${part} ${Math.max(0, 1 - part)} 1`;
        walker.pose(strides, pace, facing);
    }

    function nextStage() {
        trip.stage++;
        trip.waited = 0;
        if (trip.stage < trip.stages.length) return say(trip.stages[trip.stage].say);
        here = trip.room;
        visited.push(here);
        if (visited.length > 6) visited.shift();
        newTrip();
    }

    function move(dt) {
        const stage = trip.stages[trip.stage];
        const meters = height / view.k; // the student's height on the map
        const goingOn = stage.to !== undefined && stage.to - trip.done > pace * BRAKE * SPEED * meters * 0.5;
        pace = clamp(pace + (goingOn ? dt : -dt) / BRAKE, 0, 1);
        if (stage.to === undefined) {
            trip.waited += dt * 1000;
            if (trip.waited >= stage.ms) nextStage();
            return;
        }
        const step = Math.min(stage.to - trip.done, Math.max(pace, 0.08) * SPEED * meters * dt);
        const before = pointAt(trip.points, trip.along, trip.done);
        trip.done += step;
        const after = pointAt(trip.points, trip.along, trip.done);
        strides += step / (STRIDE * meters);
        if (Math.abs(after[0] - before[0]) > step * 0.25) facing = Math.sign(after[0] - before[0]);
        if (stage.to - trip.done < 0.01) nextStage();
    }

    // With reduced motion: one still picture, halfway, with the message.
    function stand() {
        trip.done = trip.total / 2;
        trip.stage = 2;
        pace = 0;
        say(trip.stages[2].say);
        place(0);
    }

    if (!newTrip()) return;
    measurePlace();
    place(0);
    root.classList.add('on');

    let frame = 0;
    let last = 0;
    let visible = true;
    const tick = (now) => {
        const dt = Math.min(0.05, (now - last) / 1000);
        last = now;
        move(dt);
        place(dt);
        frame = requestAnimationFrame(tick);
    };
    const run = () => {
        cancelAnimationFrame(frame);
        if (still.matches) return stand();
        if (pause.checked || !visible) return;
        last = performance.now();
        frame = requestAnimationFrame(tick);
    };
    pause.addEventListener('change', run);
    still.addEventListener('change', run);
    new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; run(); }).observe(root);
    new ResizeObserver(() => { measurePlace(); place(0); }).observe(section);
}
